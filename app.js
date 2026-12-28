import { duration, torontoTime, PREVIEW_DURATION, mondayCutoff, isWeekend } from './time.js';

const byId = id => document.getElementById(id);

function apiEndpoint() {
  const meta = document.querySelector && document.querySelector('meta[name="ticket-api"]');
  const configured = meta && meta.content && meta.content.trim();
  return configured || '/api/send-ticket';
}
const form = byId('route-form');
const origin = byId('origin');
const destination = byId('destination');
let startedAt = null;
let expiresAt = null;

function updateClocks() {
  byId('weekend-warning').hidden = isWeekend(new Date());
  if (startedAt === null) return;
  const now = new Date();
  const elapsed = now.getTime() - startedAt;
  byId('current-time').textContent = torontoTime(now);
  byId('current-time').dateTime = now.toISOString();
  byId('elapsed').textContent = duration(elapsed);
  byId('remaining').textContent = duration(expiresAt - now.getTime());
}

function applyPreview(ticket) {
  const oneWay = ticket.type === 'one-way';
  const { from, to } = ticket;
  byId('preview').className = oneWay ? 'preview one-way' : 'preview';
  byId('preview').setAttribute('aria-label', oneWay ? 'One way ticket demo' : 'Weekend pass demo');
  byId('route-title').textContent = oneWay ? `${from} to ${to}` : `${from} to ${to} · Weekend Pass`;
  byId('one-way-brand').hidden = false;
  byId('one-way-arrow').hidden = !oneWay;
  byId('fare-label').textContent = oneWay ? '1x Adult' : '1x Weekend Pass';
  byId('usage-label').textContent = oneWay ? 'One-Way' : 'Multi Use Pass';
  byId('ticket-status').textContent = oneWay ? 'VALID FOR TRAVEL' : 'ACTIVE';
  byId('current-time-label').textContent = oneWay ? 'CURRENT TIME:' : 'CURRENT DATE & TIME:';
  byId('ticket-instructions').innerHTML = oneWay
    ? 'Please show this screen to the proper<br>authority on board the train.'
    : 'Please show proof of your ticket to the<br>Customer Protective Officers when<br>asked';
  byId('ticket-number').textContent = ticket.ticketNumber || 'MZ67806986';

  const now = new Date();
  if (Number.isFinite(ticket.startedAt) && Number.isFinite(ticket.expiresAt)) {
    startedAt = ticket.startedAt;
    expiresAt = ticket.expiresAt;
  } else {
    const elapsedSeconds = Math.floor(Math.random() * (PREVIEW_DURATION / 1000));
    startedAt = now.getTime() - elapsedSeconds * 1000;
    expiresAt = Math.min(startedAt + PREVIEW_DURATION, mondayCutoff(now));
  }
  updateClocks();
  byId('setup').hidden = true;
  byId('preview').hidden = false;
  window.scrollTo({ top: 0 });
}

function loadPreviewFromUrl() {
  const search = window.location && window.location.search ? window.location.search : '';
  if (!search) return false;
  const params = new URLSearchParams(search);
  const ticketNumber = params.get('ticket');
  const from = params.get('from');
  const to = params.get('to');
  if (!ticketNumber || !from || !to) return false;
  const started = Number(params.get('started'));
  const expires = Number(params.get('expires'));
  byId('sent-status').hidden = true;
  applyPreview({
    type: params.get('type') === 'one-way' ? 'one-way' : 'weekend',
    from,
    to,
    ticketNumber,
    startedAt: Number.isFinite(started) && started > 0 ? started : null,
    expiresAt: Number.isFinite(expires) && expires > 0 ? expires : null
  });
  return true;
}

byId('swap').addEventListener('click', () => {
  [origin.value, destination.value] = [destination.value, origin.value];
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  const from = origin.value.trim();
  const to = destination.value.trim();
  const email = byId('email').value.trim();
  if (!from || !to || from.toLowerCase() === to.toLowerCase()) {
    byId('form-error').textContent = 'Enter two different stations.';
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    byId('form-error').textContent = 'Enter a valid email address.';
    return;
  }
  byId('form-error').textContent = '';
  const type = byId('one-way-option').checked ? 'one-way' : 'weekend';
  byId('submit-ticket').disabled = true;
  byId('submit-label').textContent = 'Sending…';

  try {
    const response = await fetch(apiEndpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type, from, to, email })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok) {
      throw new Error(data.error || 'Could not send the email. Please try again.');
    }
    byId('sent-status').textContent = `Ticket sent to ${email}`;
    byId('sent-status').hidden = false;
    applyPreview({
      type,
      from,
      to,
      ticketNumber: data.ticketNumber,
      startedAt: data.startedAt,
      expiresAt: data.expiresAt
    });
  } catch (error) {
    byId('form-error').textContent = error && error.message
      ? error.message
      : 'Could not send the email. Please try again.';
  } finally {
    byId('submit-ticket').disabled = false;
    byId('submit-label').textContent = 'Send ticket';
  }
});

// Tick every second so the clocks advance in real time.
updateClocks();
setInterval(updateClocks, 1000);
document.addEventListener('visibilitychange', updateClocks);
loadPreviewFromUrl();
