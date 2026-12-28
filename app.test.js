import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { duration, torontoTime, PREVIEW_DURATION, mondayCutoff, isWeekend } from './time.js';

const NOW = '2026-08-29T12:00:00Z';

async function setup({ search = '', fetchImpl } = {}) {
  const elements = new Map();
  const getElement = id => {
    if (!elements.has(id)) elements.set(id, {
      value: '', textContent: '', hidden: false, events: {},
      addEventListener(type, handler) { this.events[type] = handler; },
      setAttribute(name, value) { this[name] = value; },
      focus() { this.focused = true; }
    });
    return elements.get(id);
  };
  const fetchCalls = [];
  const fetch = fetchImpl || (async (url, options) => {
    fetchCalls.push({ url, options, body: JSON.parse(options.body) });
    return { ok: true, json: async () => ({ ok: true, ticketNumber: 'MZ12345678' }) };
  });
  let tick;
  const source = await readFile(new URL('./app.js', import.meta.url), 'utf8');
  runInNewContext(source.replace(/^import[^\n]+\n/, ''), {
    duration, torontoTime, PREVIEW_DURATION, mondayCutoff, isWeekend,
    Date: class extends Date { constructor(...args) { super(...(args.length ? args : [NOW])); } },
    Math: { random: () => 0.25, floor: Math.floor, min: Math.min },
    URLSearchParams,
    document: { getElementById: getElement, addEventListener() {} },
    window: { scrollTo() {}, location: { search } },
    setInterval(handler) { tick = handler; },
    fetch
  });
  return {
    getElement,
    tick,
    fetchCalls,
    submit: () => getElement('route-form').events.submit({ preventDefault() {} })
  };
}

test('station flow swaps, validates, emails and renders names safely', async () => {
  const { getElement: get, submit, tick, fetchCalls } = await setup();
  get('origin').value = 'Union Station';
  get('destination').value = 'Bramalea GO';
  get('swap').events.click();
  assert.equal(get('origin').value, 'Bramalea GO');
  assert.equal(get('destination').value, 'Union Station');
  get('email').value = ' rider@example.com ';
  get('destination').value = ' bramalea go ';
  await submit();
  assert.equal(get('form-error').textContent, 'Enter two different stations.');
  assert.equal(fetchCalls.length, 0);
  get('destination').value = ' <b>Custom station</b> ';
  await submit();
  assert.equal(get('route-title').textContent, 'Bramalea GO to <b>Custom station</b> · Weekend Pass');
  assert.equal(get('setup').hidden, true);
  assert.equal(get('preview').hidden, false);
  assert.equal(get('ticket-number').textContent, 'MZ12345678');
  assert.equal(get('sent-status').textContent, 'Ticket sent to rider@example.com');
  assert.equal(get('elapsed').textContent, '06:00:00');
  assert.match(get('remaining').textContent, /^(18:00:00)$/);
  assert.match(get('current-time').dateTime, /^\d{4}-\d{2}-\d{2}T/);
  assert.deepEqual(fetchCalls[0].body, {
    type: 'weekend',
    from: 'Bramalea GO',
    to: '<b>Custom station</b>',
    email: 'rider@example.com'
  });
  tick();
});

test('ticket selections share the activation and expiry rule', async () => {
  const { getElement: get, submit, fetchCalls } = await setup();
  get('origin').value = 'Bronte GO';
  get('destination').value = 'Rouge Hill GO';
  get('email').value = 'rider@example.com';
  get('one-way-option').checked = true;
  await submit();
  assert.equal(get('preview').className, 'preview one-way');
  assert.equal(get('route-title').textContent, 'Bronte GO to Rouge Hill GO');
  assert.equal(get('fare-label').textContent, '1x Adult');
  assert.equal(get('usage-label').textContent, 'One-Way');
  assert.equal(get('ticket-status').textContent, 'VALID FOR TRAVEL');
  assert.equal(get('one-way-brand').hidden, false);
  assert.equal(get('one-way-arrow').hidden, false);
  assert.equal(get('elapsed').textContent, '06:00:00');
  assert.match(get('remaining').textContent, /^(18:00:00)$/);
  assert.equal(fetchCalls[0].body.type, 'one-way');
  get('one-way-option').checked = false;
  await submit();
  assert.equal(get('preview').className, 'preview');
  assert.equal(get('fare-label').textContent, '1x Weekend Pass');
  assert.equal(get('ticket-status').textContent, 'ACTIVE');
  assert.equal(get('one-way-brand').hidden, false);
  assert.equal(get('elapsed').textContent, '06:00:00');
  assert.match(get('remaining').textContent, /^(18:00:00)$/);
  assert.equal(fetchCalls[1].body.type, 'weekend');
});

test('requires a valid email address before sending', async () => {
  const { getElement: get, submit, fetchCalls } = await setup();
  get('origin').value = 'Union Station';
  get('destination').value = 'Bramalea GO';
  get('email').value = 'not-an-email';
  await submit();
  assert.equal(get('form-error').textContent, 'Enter a valid email address.');
  assert.equal(fetchCalls.length, 0);
  assert.equal(get('setup').hidden, false);
});

test('email view link opens the ticket page directly without the entry form', async () => {
  const nowMs = Date.parse(NOW);
  const started = nowMs - 6 * 60 * 60 * 1000;
  const expires = nowMs + 18 * 60 * 60 * 1000;
  const search = `?type=weekend&from=Union%20Station&to=Bramalea%20GO&ticket=MZ87654321&started=${started}&expires=${expires}`;
  const { getElement: get, fetchCalls } = await setup({ search });
  assert.equal(get('setup').hidden, true);
  assert.equal(get('preview').hidden, false);
  assert.equal(get('route-title').textContent, 'Union Station to Bramalea GO · Weekend Pass');
  assert.equal(get('ticket-number').textContent, 'MZ87654321');
  assert.equal(get('elapsed').textContent, '06:00:00');
  assert.equal(get('remaining').textContent, '18:00:00');
  assert.equal(fetchCalls.length, 0);
});

test('shows a server error and keeps the form when email cannot be sent', async () => {
  const { getElement: get, submit } = await setup({
    fetchImpl: async () => ({
      ok: false,
      json: async () => ({ ok: false, error: 'Email sending is not configured yet.' })
    })
  });
  get('origin').value = 'Union Station';
  get('destination').value = 'Bramalea GO';
  get('email').value = 'rider@example.com';
  await submit();
  assert.equal(get('form-error').textContent, 'Email sending is not configured yet.');
  assert.equal(get('setup').hidden, false);
  assert.equal(get('submit-label').textContent, 'Send ticket');
  assert.equal(get('submit-ticket').disabled, false);
});
