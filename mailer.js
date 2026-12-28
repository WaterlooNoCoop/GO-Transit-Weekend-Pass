import dns from 'node:dns';
import nodemailer from 'nodemailer';
import { emailSubject, renderEmail, renderTextEmail } from './email.js';

dns.setDefaultResultOrder('ipv4first');

const DEFAULT_USER = 'waterloonocoop@gmail.com';

export function mailConfig(env = process.env) {
  const user = env.GMAIL_USER || DEFAULT_USER;
  return {
    user,
    pass: env.GMAIL_APP_PASSWORD || '',
    host: env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(env.SMTP_PORT || 465),
    secure: env.SMTP_SECURE !== 'false',
    from: env.MAIL_FROM || `GO Transit <${user}>`,
    replyTo: env.MAIL_REPLY_TO || 'no-reply@email.gotransit.com'
  };
}

export function createTransport(env = process.env) {
  const config = mailConfig(env);
  if (!config.pass) {
    const error = new Error('Email sending is not configured yet. Set GMAIL_APP_PASSWORD on the server.');
    error.code = 'EMAIL_NOT_CONFIGURED';
    throw error;
  }
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: { user: config.user, pass: config.pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000
  });
}

async function sendViaAppsScript({ url, secret, to, subject, html, text, replyTo, fetchImpl }) {
  const response = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ secret: secret || '', to, subject, html, text, replyTo }),
    redirect: 'follow'
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.ok === false) {
    const error = new Error(result.error || `Could not send the email (HTTP ${response.status}).`);
    error.code = 'EMAIL_PROVIDER_ERROR';
    throw error;
  }
  return result;
}

export async function sendTicketEmail({
  to,
  ticket,
  baseUrl,
  transport,
  env = process.env,
  fetchImpl = fetch
}) {
  const config = mailConfig(env);
  const [html, text] = await Promise.all([
    renderEmail(ticket, { baseUrl }),
    Promise.resolve(renderTextEmail(ticket, { baseUrl }))
  ]);
  const subject = emailSubject(ticket);
  const appsScriptUrl = env.APPS_SCRIPT_URL || env.GMAIL_APPS_SCRIPT_URL || '';

  if (!transport && appsScriptUrl) {
    return sendViaAppsScript({
      url: appsScriptUrl,
      secret: env.APPS_SCRIPT_SECRET || '',
      to,
      subject,
      html,
      text,
      replyTo: config.replyTo,
      fetchImpl
    });
  }

  const mailer = transport || createTransport(env);
  return mailer.sendMail({
    from: config.from,
    to,
    replyTo: config.replyTo,
    subject,
    html,
    text
  });
}
