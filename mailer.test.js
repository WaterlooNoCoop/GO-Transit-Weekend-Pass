import test from 'node:test';
import assert from 'node:assert/strict';
import { generateTicket } from './email.js';
import { mailConfig, sendTicketEmail } from './mailer.js';

const ticket = {
  ...generateTicket({
    type: 'weekend',
    from: 'Union Station',
    to: 'Bramalea GO',
    email: 'rider@example.com',
    now: new Date('2026-08-29T12:00:00Z')
  }),
  ticketNumber: 'MZ12345678'
};

test('uses smtp.gmail.com and waterloonocoop@gmail.com by default', () => {
  const config = mailConfig({});
  assert.equal(config.user, 'waterloonocoop@gmail.com');
  assert.equal(config.host, 'smtp.gmail.com');
  assert.equal(config.port, 465);
  assert.equal(config.secure, true);
  assert.equal(config.from, 'GO Transit <waterloonocoop@gmail.com>');
});

test('sends through a Google Apps Script web app over HTTPS when configured', async () => {
  let request;
  const fetchImpl = async (url, options) => {
    request = { url, options, body: JSON.parse(options.body) };
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };

  const result = await sendTicketEmail({
    to: 'rider@example.com',
    ticket,
    baseUrl: 'https://waterloonocoop-go-pass.onrender.com/',
    env: {
      APPS_SCRIPT_URL: 'https://script.google.com/macros/s/example/exec',
      APPS_SCRIPT_SECRET: 's3cret'
    },
    fetchImpl
  });

  assert.deepEqual(result, { ok: true });
  assert.equal(request.url, 'https://script.google.com/macros/s/example/exec');
  assert.equal(request.options.method, 'POST');
  assert.equal(request.options.redirect, 'follow');
  assert.equal(request.body.secret, 's3cret');
  assert.equal(request.body.to, 'rider@example.com');
  assert.match(request.body.subject, /Confirmation \d{8}-/);
  assert.equal(request.body.replyTo, 'no-reply@email.gotransit.com');
  assert.match(request.body.html, /MZ12345678/);
  assert.match(request.body.html, /waterloonocoop-go-pass\.onrender\.com/);
  assert.match(request.body.text, /Ticket number: MZ12345678/);
});

test('surfaces Apps Script errors', async () => {
  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ ok: false, error: 'Daily email quota exceeded' })
  });

  await assert.rejects(
    () => sendTicketEmail({
      to: 'rider@example.com',
      ticket,
      baseUrl: 'http://localhost:3000/',
      env: { APPS_SCRIPT_URL: 'https://script.google.com/macros/s/example/exec' },
      fetchImpl
    }),
    error => error.code === 'EMAIL_PROVIDER_ERROR' && /Daily email quota/.test(error.message)
  );
});

test('falls back to SMTP transport when passed directly', async () => {
  let message;
  const transport = {
    sendMail: async payload => {
      message = payload;
      return { accepted: ['rider@example.com'] };
    }
  };
  await sendTicketEmail({
    to: 'rider@example.com',
    ticket,
    baseUrl: 'http://localhost:3000/',
    transport,
    env: { GMAIL_APP_PASSWORD: 'test-password' }
  });
  assert.equal(message.from, 'GO Transit <waterloonocoop@gmail.com>');
  assert.equal(message.to, 'rider@example.com');
  assert.match(message.subject, /Your GO Transit purchase, Confirmation/);
});
