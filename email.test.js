import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildViewUrl,
  displayNameFromEmail,
  emailSubject,
  generateTicket,
  renderEmail,
  renderTextEmail,
  validityLine
} from './email.js';

const NOW = new Date('2026-08-29T12:00:00Z');

function makeTicket(overrides = {}) {
  return {
    ...generateTicket({
      type: 'weekend',
      from: 'Wilfrid Laurier University',
      to: 'Bramalea GO',
      email: 'rider@example.com',
      now: NOW
    }),
    ...overrides
  };
}

test('generates GO-formatted ticket and order numbers', () => {
  const ticket = makeTicket();
  assert.match(ticket.ticketNumber, /^MZ\d{8}$/);
  assert.match(ticket.orderNumber, /^20260829-[A-Z2-9]{8}$/);
  assert.match(ticket.ticketId, /^[0-9a-f]{32}$/);
  assert.equal(ticket.type, 'weekend');
});

test('formats the reference weekend validity line', () => {
  assert.equal(validityLine(NOW.getTime(), 'weekend'), 'Valid from Aug 29 to Sep 05, 2026');
  assert.equal(validityLine(NOW.getTime(), 'one-way'), 'Valid for 24 hours from activation');
});

test('derives a display name from the recipient email', () => {
  assert.equal(displayNameFromEmail('andi.xie24@gmail.com'), 'Andi Xie24');
  assert.equal(displayNameFromEmail('rider+go@example.com'), 'Rider Go');
});

test('builds a view link that deep-links to the existing ticket preview', () => {
  const ticket = makeTicket({ ticketNumber: 'MZ12345678' });
  const url = buildViewUrl('https://waterloonocoop.github.io/GO-Transit-Weekend-Pass/', ticket);
  const parsed = new URL(url);
  assert.equal(parsed.origin + parsed.pathname, 'https://waterloonocoop.github.io/GO-Transit-Weekend-Pass/');
  assert.equal(parsed.searchParams.get('type'), 'weekend');
  assert.equal(parsed.searchParams.get('from'), 'Wilfrid Laurier University');
  assert.equal(parsed.searchParams.get('to'), 'Bramalea GO');
  assert.equal(parsed.searchParams.get('ticket'), 'MZ12345678');
  assert.equal(parsed.searchParams.get('started'), String(ticket.startedAt));
  assert.equal(parsed.searchParams.get('expires'), String(ticket.expiresAt));
});

test('renders the reference email template with recipient and view link', async () => {
  const ticket = makeTicket({
    ticketNumber: 'MZ12345678',
    email: "o'brien@example.com"
  });
  const baseUrl = 'https://waterloonocoop.github.io/GO-Transit-Weekend-Pass/';
  const html = await renderEmail(ticket, { baseUrl });
  const viewUrl = buildViewUrl(baseUrl, ticket);

  assert.match(html, /Order #: 20260829-/);
  assert.match(html, /Hi O&#39;Brien,/);
  assert.match(html, /o&#39;brien@example\.com/);
  assert.match(html, /MZ12345678/);
  assert.match(html, /Weekend Pass/);
  assert.match(html, /Valid from Aug 29 to Sep 05, 2026/);
  assert.ok(html.includes(`href="${viewUrl.replaceAll('&', '&amp;')}"`));
  assert.match(html, /background-color: rgb\(92, 129, 24\)/);
  assert.ok(!html.includes('MZ67806896'));
  assert.ok(!html.includes('Andi Tse'));
  assert.ok(!html.includes('andi.xie24@gmail.com'));
  assert.ok(!html.includes('eticket.mozio.com'));
  assert.ok(!html.includes('mandrillapp.com'));
  assert.ok(!html.includes('{{'));
  assert.equal(emailSubject(ticket), `Your GO Transit purchase, Confirmation ${ticket.orderNumber}`);
});

test('renders a matching plain-text alternative', () => {
  const ticket = makeTicket({ ticketNumber: 'MZ12345678' });
  const text = renderTextEmail(ticket, { baseUrl: 'http://localhost:3000/' });
  assert.match(text, /Purchase Confirmation/);
  assert.match(text, /Ticket number: MZ12345678/);
  assert.match(text, /View: http:\/\/localhost:3000\/\?type=weekend/);
  assert.match(text, /Total: CAD \$10\.00/);
});
