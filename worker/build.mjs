import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';

const publicDirectory = new URL('../public/', import.meta.url);
const outputDirectory = new URL('../dist/server/', import.meta.url);
const files = {};

async function collect(directory, prefix = '/') {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const route = prefix + entry.name;
    if (entry.isDirectory()) {
      await collect(new URL(entry.name + '/', directory), route + '/');
    } else {
      const path = entry.name === 'index.html' ? prefix : route;
      const file = new URL(entry.name, directory);
      files[path] = /\.(ico|png|webp)$/.test(entry.name)
        ? (await readFile(file)).toString('base64')
        : await readFile(file, 'utf8');
    }
  }
}

await collect(publicDirectory);
await mkdir(outputDirectory, { recursive: true });
const handler = await readFile(new URL('index.js', import.meta.url), 'utf8');
await writeFile(new URL('index.js', outputDirectory), 'const pages = ' + JSON.stringify(files) + ';\n' + handler);
