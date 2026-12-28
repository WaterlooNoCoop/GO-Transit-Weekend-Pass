import nodemailer from 'nodemailer';
import { emailSubject, renderEmail, renderTextEmail } from './email.js';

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
    auth: { user: config.user, pass: config.pass }
  });
}

export async function sendTicketEmail({ to, ticket, baseUrl, transport, env = process.env }) {
  const config = mailConfig(env);
  const mailer = transport || createTransport(env);
  const [html, text] = await Promise.all([
    renderEmail(ticket, { baseUrl }),
    Promise.resolve(renderTextEmail(ticket, { baseUrl }))
  ]);

  return mailer.sendMail({
    from: config.from,
    to,
    replyTo: config.replyTo,
    subject: emailSubject(ticket),
    html,
    text
  });
}
