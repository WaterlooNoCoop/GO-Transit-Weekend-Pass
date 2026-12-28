import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createAppServer } from './server.js';

async function startServer(options) {
  const server = createAppServer({ rateLimit: false, ...options });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  return {
    baseUrl,
    close: async () => {
      server.closeAllConnections?.();
      await new Promise(resolve => server.close(resolve));
    }
  };
}

test('serves the entry page and sends the ticket email', async () => {
  let sent;
  const { baseUrl, close } = await startServer({
    publicBaseUrl: 'https://example.test/GO-Transit-Weekend-Pass/',
    sendEmail: async payload => { sent = payload; }
  });
  try {
    const page = await fetch(`${baseUrl}/`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /id="email"/);

    const response = await fetch(`${baseUrl}/api/send-ticket`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'weekend',
        from: 'Union Station',
        to: 'Bramalea GO',
        email: 'rider@example.com'
      })
    });
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(data.ok, true);
    assert.match(data.ticketNumber, /^MZ\d{8}$/);
    assert.match(data.orderNumber, /^\d{8}-[A-Z2-9]{8}$/);
    assert.equal(sent.to, 'rider@example.com');
    assert.equal(sent.baseUrl, 'https://example.test/GO-Transit-Weekend-Pass/');
    assert.equal(sent.ticket.from, 'Union Station');
    assert.equal(sent.ticket.to, 'Bramalea GO');
    assert.equal(sent.ticket.type, 'weekend');
    assert.equal(typeof sent.ticket.startedAt, 'number');
    assert.equal(typeof sent.ticket.expiresAt, 'number');
  } finally {
    await close();
  }
});

test('rejects invalid ticket requests', async () => {
  let called = false;
  const { baseUrl, close } = await startServer({
    sendEmail: async () => { called = true; }
  });
  try {
    const badStations = await fetch(`${baseUrl}/api/send-ticket`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'weekend', from: 'Union Station', to: ' union station ', email: 'rider@example.com'
      })
    });
    assert.equal(badStations.status, 400);
    assert.equal((await badStations.json()).error, 'Enter two different stations.');

    const badEmail = await fetch(`${baseUrl}/api/send-ticket`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'weekend', from: 'Union Station', to: 'Bramalea GO', email: 'nope'
      })
    });
    assert.equal(badEmail.status, 400);
    assert.equal((await badEmail.json()).error, 'Enter a valid email address.');

    const badJson = await fetch(`${baseUrl}/api/send-ticket`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{'
    });
    assert.equal(badJson.status, 400);
    assert.equal(called, false);
  } finally {
    await close();
  }
});

test('reports missing email configuration clearly', async () => {
  const { baseUrl, close } = await startServer({
    sendEmail: async () => {
      const error = new Error('Email sending is not configured yet. Set GMAIL_APP_PASSWORD on the server.');
      error.code = 'EMAIL_NOT_CONFIGURED';
      throw error;
    }
  });
  try {
    const response = await fetch(`${baseUrl}/api/send-ticket`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'one-way',
        from: 'Union Station',
        to: 'Bramalea GO',
        email: 'rider@example.com'
      })
    });
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /GMAIL_APP_PASSWORD/);
  } finally {
    await close();
  }
});
