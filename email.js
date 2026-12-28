import { randomBytes, randomInt } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { PREVIEW_DURATION, mondayCutoff } from './time.js';

const ONE_DAY = 24 * 60 * 60 * 1000;
const PRICES = { weekend: 10, 'one-way': 10 };

const templateUrl = new URL('./email-template.html', import.meta.url);
let templatePromise;

function loadTemplate() {
  templatePromise ||= readFile(templateUrl, 'utf8');
  return templatePromise;
}

export function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function ticketTypeLabel(type) {
  return type === 'one-way' ? 'One Way Ticket' : 'Weekend Pass';
}

export function displayNameFromEmail(email) {
  const local = String(email).split('@')[0] || '';
  const words = local
    .split(/[._+\-]+/)
    .filter(Boolean)
    .map(word => word.charAt(0).toUpperCase() + word.slice(1)
      .replace(/(['’])(\p{L})/gu, (match, quote, letter) => quote + letter.toUpperCase()));
  return words.join(' ') || 'GO Transit Customer';
}

function torontoDateParts(date, monthStyle = 'short') {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Toronto', year: 'numeric', month: monthStyle, day: '2-digit'
  });
  const parts = formatter.formatToParts(date);
  const get = type => parts.find(part => part.type === type).value;
  return { year: get('year'), month: get('month'), day: get('day') };
}

export function validityLine(purchasedAt, type) {
  if (type === 'one-way') return 'Valid for 24 hours from activation';
  const start = new Date(purchasedAt);
  const end = new Date(purchasedAt + 7 * ONE_DAY);
  const from = torontoDateParts(start);
  const to = torontoDateParts(end);
  return `Valid from ${from.month} ${from.day} to ${to.month} ${to.day}, ${to.year}`;
}

function activationNote(type) {
  return type === 'one-way'
    ? 'Tickets can be used until 4 AM after you activate'
    : 'Passes can be used until 4 AM after you activate';
}

export function generateTicket({ type = 'weekend', from, to, email, now = new Date(), random = Math.random }) {
  const normalizedType = type === 'one-way' ? 'one-way' : 'weekend';
  const date = torontoDateParts(now, '2-digit');
  const orderNumber = `${date.year}${date.month}${date.day}-${randomCode(8)}`;
  const ticketNumber = `MZ${String(randomInt(0, 100000000)).padStart(8, '0')}`;
  const elapsedSeconds = Math.floor(random() * (PREVIEW_DURATION / 1000));
  const startedAt = now.getTime() - elapsedSeconds * 1000;
  const expiresAt = Math.min(startedAt + PREVIEW_DURATION, mondayCutoff(now));

  return {
    type: normalizedType,
    from,
    to,
    email,
    ticketNumber,
    ticketId: randomBytes(16).toString('hex'),
    orderNumber,
    purchasedAt: now.getTime(),
    startedAt,
    expiresAt
  };
}

function randomCode(length) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(length);
  return Array.from(bytes, byte => alphabet[byte % alphabet.length]).join('');
}

export function buildViewUrl(baseUrl, ticket) {
  const url = new URL(baseUrl || 'http://localhost:3000/');
  url.searchParams.set('type', ticket.type);
  url.searchParams.set('from', ticket.from);
  url.searchParams.set('to', ticket.to);
  url.searchParams.set('ticket', ticket.ticketNumber);
  url.searchParams.set('started', String(ticket.startedAt));
  url.searchParams.set('expires', String(ticket.expiresAt));
  return url.toString();
}

export function emailSubject(ticket) {
  return `Your GO Transit purchase, Confirmation ${ticket.orderNumber}`;
}

export function renderTextEmail(ticket, { baseUrl }) {
  const name = displayNameFromEmail(ticket.email);
  const price = PRICES[ticket.type] ?? PRICES.weekend;
  const viewUrl = buildViewUrl(baseUrl, ticket);
  return [
    'GoTransit purchase confirmation',
    '',
    `Order #: ${ticket.orderNumber}`,
    'Purchase Confirmation',
    '',
    `Hi ${name},`,
    '',
    'Your journey has now been confirmed.',
    'Make sure to VIEW and ACTIVATE your ticket in the browser using your smartphone, 5 minutes prior to boarding.',
    '',
    'Your tickets',
    ticketTypeLabel(ticket.type),
    validityLine(ticket.purchasedAt, ticket.type),
    activationNote(ticket.type),
    `Quantity: x1`,
    `Ticket number: ${ticket.ticketNumber}`,
    `View: ${viewUrl}`,
    '',
    'Receipt',
    `Name: ${name}`,
    `Contact: ${ticket.email}`,
    `${ticketTypeLabel(ticket.type)} x1 $${price}`,
    `Total: CAD $${price.toFixed(2)}`,
    '',
    'No refunds, exchanges or cancellations on E-TIckets and Passes.'
  ].join('\n');
}

export async function renderEmail(ticket, { baseUrl }) {
  const template = await loadTemplate();
  const price = PRICES[ticket.type] ?? PRICES.weekend;
  const values = {
    orderNumber: escapeHtml(ticket.orderNumber),
    customerName: escapeHtml(displayNameFromEmail(ticket.email)),
    email: escapeHtml(ticket.email),
    ticketType: escapeHtml(ticketTypeLabel(ticket.type)),
    validityLine: escapeHtml(validityLine(ticket.purchasedAt, ticket.type)),
    activationNote: escapeHtml(activationNote(ticket.type)),
    ticketNumber: escapeHtml(ticket.ticketNumber),
    viewUrl: escapeHtml(buildViewUrl(baseUrl, ticket)),
    price: `$${price}`,
    total: `$${price.toFixed(2)}`
  };
  return template.replace(/\{\{(\w+)\}\}/g, (match, key) => (
    Object.hasOwn(values, key) ? values[key] : match
  ));
}
