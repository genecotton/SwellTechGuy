const publicHost = 'swelltechguy.com';
const canonicalOrigin = 'https://' + publicHost;
const contactLimit = 16_384;
const home = '/';
const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};
const topics = {
  computer: 'Computer or laptop',
  phone: 'Phone or tablet',
  printer: 'Printer',
  wifi: 'Wi-Fi or internet',
  tv: 'Smart TV or streaming device',
  safety: 'Email, passwords, or online safety',
  learn: 'Learning something new',
  other: 'Something else',
};

function json(status, payload) {
  return Response.json(payload, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function readContact(request) {
  if (!request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let raw = '';

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > contactLimit) {
        await reader.cancel();
        return null;
      }
      raw += decoder.decode(value, { stream: true });
    }
    return JSON.parse(raw + decoder.decode());
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

async function submitContact(request, env, url) {
  if (request.method !== 'POST') {
    return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  }
  if (request.headers.get('Origin') !== url.origin) {
    return json(403, { error: 'Open the site directly and try again.' });
  }
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') || '')) {
    return json(415, { error: 'The request format was invalid.' });
  }

  const input = await readContact(request);
  if (!input || typeof input !== 'object') {
    return json(400, { error: 'The request is invalid or too long.' });
  }
  if (input.companyWebsite) return json(200, { received: true });

  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const email = typeof input.email === 'string' ? input.email.trim() : '';
  const message = typeof input.message === 'string' ? input.message.trim() : '';
  const requestId = typeof input.requestId === 'string' ? input.requestId : '';
  if (!name || name.length > 100 || email.length > 254 ||
      !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) ||
      !Object.hasOwn(topics, input.topic) || message.length > 3000 ||
      !/^[0-9a-f-]{36}$/i.test(requestId)) {
    return json(400, { error: 'Check your name, email address, and request details.' });
  }

  if (!env.RESEND_API_KEY || !env.CONTACT_FROM || !env.CONTACT_TO) {
    return json(503, { error: 'Online sending is temporarily unavailable. Please use the email link below.' });
  }

  try {
    const upstream = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: AbortSignal.timeout(8_000),
      headers: {
        Authorization: 'Bearer ' + env.RESEND_API_KEY,
        'Content-Type': 'application/json',
        'Idempotency-Key': 'contact/' + requestId,
      },
      body: JSON.stringify({
        from: env.CONTACT_FROM,
        to: [env.CONTACT_TO],
        reply_to: email,
        subject: 'Swell Tech Guy request — ' + topics[input.topic],
        text: 'Name: ' + name + '\nEmail: ' + email + '\nTopic: ' + topics[input.topic] +
          '\n\n' + (message || 'No additional details supplied.'),
      }),
    });
    if (upstream.ok) return json(200, { received: true });
    console.warn('Contact email request failed with status', upstream.status);
  } catch {
    console.warn('Contact email request could not reach Resend');
  }
  return json(502, { error: 'Your request could not be sent. Please try again or use the email link below.' });
}

const tagManagerId = 'GTM-N2WPWP7T';
const tagManagerHead = `<script>
(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','${tagManagerId}');
</script>`;
const tagManagerBody = `<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=${tagManagerId}"
height="0" width="0" style="display:none;visibility:hidden" title="Google Tag Manager"></iframe></noscript>`;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/contact') return submitContact(request, env, url);
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
    }

    const isCustomDomain = url.hostname === publicHost;
    const isPublic = isCustomDomain && env.PUBLIC_LAUNCH === 'true';
    const canIndex = path => isPublic || (isCustomDomain && path.startsWith('/service-areas/'));
    const headers = new Headers(isPublic ? {} : { 'X-Robots-Tag': 'noindex' });
    let body;
    if (url.pathname === '/robots.txt') {
      headers.set('Content-Type', 'text/plain; charset=utf-8');
      body = 'User-agent: *\nAllow: /\nDisallow: /api/\n' +
        (isCustomDomain ? 'Sitemap: ' + canonicalOrigin + '/sitemap.xml\n' : '');
    } else if (url.pathname === '/sitemap.xml' && isCustomDomain) {
      headers.delete('X-Robots-Tag');
      headers.set('Content-Type', 'application/xml; charset=utf-8');
      const entries = Object.keys(pages).filter(path => path.endsWith('/') && canIndex(path))
        .map(path => '<url><loc>' + canonicalOrigin + path + '</loc></url>').join('');
      body = '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
        entries + '</urlset>';
    } else {
      const path = url.pathname.endsWith('/index.html') ?
        url.pathname.slice(0, -'index.html'.length) : url.pathname;
      const canonicalPath = Object.hasOwn(pages, path) ? path : path + '/';
      if (!Object.hasOwn(pages, canonicalPath)) {
        return new Response(request.method === 'HEAD' ? null : 'Page not found', { status: 404, headers });
      }
      if (url.pathname !== canonicalPath) {
        url.pathname = canonicalPath;
        return Response.redirect(url, 308);
      }

      body = pages[canonicalPath];
      const html = canonicalPath.endsWith('/');
      const kind = html ? '.html' : canonicalPath.slice(canonicalPath.lastIndexOf('.'));
      headers.set('Content-Type', contentTypes[kind] || 'text/plain; charset=utf-8');
      if (/^\.(ico|png|webp)$/.test(kind) && request.method === 'GET') {
        body = Uint8Array.from(atob(body), character => character.charCodeAt(0));
      }
      if (html && canIndex(canonicalPath)) {
        headers.delete('X-Robots-Tag');
        body = body.replace('<meta name="robots" content="noindex">',
          '<link rel="canonical" href="' + canonicalOrigin + canonicalPath + '">');
      }
      if (html && isPublic) {
        body = body.replace('<head>', '<head>' + tagManagerHead)
          .replace('<body>', '<body>' + tagManagerBody);
      }
      if (html && canonicalPath === home && url.searchParams.has('topic')) {
        headers.set('X-Robots-Tag', 'noindex');
      }
    }

    headers.set('X-Content-Type-Options', 'nosniff');
    return new Response(request.method === 'HEAD' ? null : body, { headers });
  },
};
