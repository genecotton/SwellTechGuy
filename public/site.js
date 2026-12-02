const menu = document.querySelector('.menu');
const navigation = document.getElementById('navigation');

function setMenuOpen(open) {
  menu.setAttribute('aria-expanded', String(open));
  navigation.classList.toggle('open', open);
}

menu.addEventListener('click', () => setMenuOpen(menu.getAttribute('aria-expanded') !== 'true'));
navigation.querySelectorAll('a').forEach(link => link.addEventListener('click', () => setMenuOpen(false)));

const topic = document.getElementById('topic');
const contactForm = document.getElementById('contact-form');

if (topic && contactForm) {
  const requestedTopic = new URLSearchParams(location.search).get('topic');
  if (Array.from(topic.options).some(option => option.value === requestedTopic)) {
    topic.value = requestedTopic;
  }

  document.querySelectorAll('[data-topic]').forEach(link => {
    link.addEventListener('click', () => { topic.value = link.dataset.topic; });
  });

  const status = document.getElementById('status');
  const submitButton = contactForm.querySelector('button[type="submit"]');
  let requestId;
  contactForm.addEventListener('input', () => { requestId = undefined; });

  contactForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (submitButton.disabled) return;
    const payload = Object.fromEntries(new FormData(contactForm));
    payload.requestId = requestId ??= crypto.randomUUID();
    submitButton.disabled = true;
    status.textContent = 'Sending your request…';

    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok || !result.received) throw new Error(result.error || 'Unable to send.');
      contactForm.reset();
      requestId = undefined;
      status.textContent = 'Thanks for reaching out! We’ll reply by email.';
      if (!payload.companyWebsite) window.dataLayer?.push({ event: 'generate_lead' });
    } catch (error) {
      status.textContent = error instanceof SyntaxError
        ? 'Unable to send right now. Please use the email link below.'
        : error.message || 'Unable to send right now. Please use the email link below.';
    } finally {
      submitButton.disabled = false;
    }
  });
}
