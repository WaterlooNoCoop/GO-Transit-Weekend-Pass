import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { generateTicket } from './email.js';
import { sendTicketEmail } from './mailer.js';

function loadEnvFile() {
  let contents;
  try {
    contents = readFileSync(new URL('.env', import.meta.url), 'utf8');
  } catch {
    return;
  }
  for (const line of contents.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const index = trimmed.indexOf('=');
    if (index < 1) continue;
    const key = trimmed.slice(0, index).trim();
    let value = trimmed.slice(index + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadEnvFile();

const routes = new Map([
  ['/', ['index.html', 'text/html']],
  ['/index.html', ['index.html', 'text/html']],
  ['/styles.css', ['styles.css', 'text/css']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/time.js', ['time.js', 'text/javascript']]
]);

const MAX_BODY_BYTES = 10_000;
const RATE_LIMIT_WINDOW = 10 * 60 * 1000;
const RATE_LIMIT_MAX = 20;

function sendJson(response, status, payload) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  response.end(JSON.stringify(payload));
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    request.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        const error = new Error('Request is too large.');
        error.status = 413;
        reject(error);
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        const error = new Error('Invalid JSON request.');
        error.status = 400;
        reject(error);
      }
    });
    request.on('error', reject);
  });
}

function validateTicketRequest(body) {
  const type = body?.type === 'one-way' ? 'one-way' : body?.type === 'weekend' ? 'weekend' : null;
  const from = typeof body?.from === 'string' ? body.from.trim() : '';
  const to = typeof body?.to === 'string' ? body.to.trim() : '';
  const email = typeof body?.email === 'string' ? body.email.trim() : '';

  if (!type) return { error: 'Choose a ticket type.' };
  if (!from || !to) return { error: 'Enter two different stations.' };
  if (from.length > 80 || to.length > 80) return { error: 'Station names are too long.' };
  if (from.toLowerCase() === to.toLowerCase()) return { error: 'Enter two different stations.' };
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: 'Enter a valid email address.' };
  }
  return { type, from, to, email };
}

function resolveBaseUrl(request, configuredBaseUrl) {
  if (configuredBaseUrl || process.env.PUBLIC_BASE_URL) {
    return configuredBaseUrl || process.env.PUBLIC_BASE_URL;
  }
  const forwardedProto = request.headers['x-forwarded-proto'];
  const forwardedHost = request.headers['x-forwarded-host'];
  const protocol = (Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto)?.split(',')[0].trim() || 'http';
  const host = (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost)?.split(',')[0].trim()
    || request.headers.host
    || 'localhost:3000';
  return `${protocol}://${host}/`;
}

export function createAppServer({
  sendEmail = sendTicketEmail,
  publicBaseUrl = '',
  rateLimit = true,
  corsOrigin = process.env.CORS_ORIGIN || ''
} = {}) {
  const attempts = new Map();

  function applyCors(request, response) {
    if (!corsOrigin) return;
    const origin = request.headers.origin;
    const allowed = corsOrigin === '*'
      ? '*'
      : origin && corsOrigin.split(',').map(value => value.trim()).includes(origin)
        ? origin
        : '';
    if (!allowed) return;
    response.setHeader('Access-Control-Allow-Origin', allowed);
    response.setHeader('Vary', 'Origin');
    response.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }

  function isRateLimited(ip) {
    if (!rateLimit) return false;
    const now = Date.now();
    const recent = (attempts.get(ip) || []).filter(time => now - time < RATE_LIMIT_WINDOW);
    if (recent.length >= RATE_LIMIT_MAX) {
      attempts.set(ip, recent);
      return true;
    }
    recent.push(now);
    attempts.set(ip, recent);
    return false;
  }

  return createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    const route = routes.get(url.pathname);

    if (url.pathname === '/api/send-ticket') {
      applyCors(request, response);
    }

    if (request.method === 'OPTIONS' && url.pathname === '/api/send-ticket') {
      response.writeHead(204);
      response.end();
      return;
    }

    if (request.method === 'POST' && url.pathname === '/api/send-ticket') {
      const forwardedFor = request.headers['x-forwarded-for'];
      const ip = (Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor)?.split(',')[0].trim()
        || request.socket.remoteAddress
        || 'unknown';
      if (isRateLimited(ip)) {
        sendJson(response, 429, { ok: false, error: 'Too many requests. Please wait a few minutes and try again.' });
        return;
      }

      let body;
      try {
        body = await readJson(request);
      } catch (error) {
        sendJson(response, error.status || 400, { ok: false, error: error.message });
        return;
      }

      const validated = validateTicketRequest(body);
      if (validated.error) {
        sendJson(response, 400, { ok: false, error: validated.error });
        return;
      }

      try {
        const ticket = generateTicket(validated);
        const baseUrl = resolveBaseUrl(request, publicBaseUrl);
        await sendEmail({ to: validated.email, ticket, baseUrl });
        sendJson(response, 200, {
          ok: true,
          ticketNumber: ticket.ticketNumber,
          orderNumber: ticket.orderNumber,
          startedAt: ticket.startedAt,
          expiresAt: ticket.expiresAt
        });
      } catch (error) {
        console.error('Could not send ticket email:', error);
        if (error.code === 'EMAIL_NOT_CONFIGURED') {
          sendJson(response, 503, { ok: false, error: error.message });
        } else if (error.code === 'EAUTH' || error.code === 'EENVELOPE' || error.responseCode === 535) {
          sendJson(response, 502, {
            ok: false,
            error: 'The email server rejected the login. Check GMAIL_APP_PASSWORD and try again.'
          });
        } else if (error.code === 'EMAIL_PROVIDER_ERROR') {
          sendJson(response, 502, { ok: false, error: error.message || 'Could not send the email.' });
        } else {
          sendJson(response, 502, { ok: false, error: 'Could not send the email. Please try again later.' });
        }
      }
      return;
    }

    if (!route || (request.method !== 'GET' && request.method !== 'HEAD')) {
      response.writeHead(404);
      response.end('Not found');
      return;
    }

    try {
      const content = await readFile(new URL(route[0], import.meta.url));
      response.writeHead(200, {
        'Content-Type': `${route[1]}; charset=utf-8`,
        'Cache-Control': 'no-store'
      });
      response.end(request.method === 'HEAD' ? undefined : content);
    } catch {
      response.writeHead(500);
      response.end('Could not load page');
    }
  });
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '0.0.0.0';
  createAppServer().listen(port, host, () => {
    console.log(`Weekend pass demo: http://localhost:${port}`);
  });
}
