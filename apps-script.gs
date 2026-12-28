// Paste this into a new Google Apps Script project (https://script.google.com)
// while signed in as waterloonocoop@gmail.com, then deploy it as a Web app:
//   Execute as: Me
//   Who has access: Anyone
//
// Optional: replace the placeholder below with a secret string, and set the same
// value as APPS_SCRIPT_SECRET on the server. Leave it as-is to skip the check.
const SHARED_SECRET = 'REPLACE_WITH_YOUR_SECRET';

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (SHARED_SECRET !== 'REPLACE_WITH_YOUR_SECRET' && body.secret !== SHARED_SECRET) {
      return json({ ok: false, error: 'Unauthorized' });
    }

    const to = String(body.to || '').trim();
    const subject = String(body.subject || '').trim();
    const html = String(body.html || '');
    const text = String(body.text || '');
    if (!to || !subject || !html) {
      return json({ ok: false, error: 'Missing required email fields.' });
    }

    GmailApp.sendEmail(to, subject, text, {
      htmlBody: html,
      name: 'GO Transit',
      replyTo: body.replyTo || 'no-reply@email.gotransit.com'
    });
    return json({ ok: true });
  } catch (error) {
    return json({ ok: false, error: String(error && error.message ? error.message : error) });
  }
}

function json(value) {
  return ContentService
    .createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
