import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ON_CLOUD = Boolean(process.env.K_SERVICE);
const OUTBOX = ON_CLOUD
  ? path.join(os.tmpdir(), 'mirage-outbox')
  : path.join(path.dirname(fileURLToPath(import.meta.url)), 'outbox');

function smtpConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function relayConfigured() {
  return Boolean(process.env.MAIL_RELAY_URL && process.env.MAIL_RELAY_SECRET);
}

/* HTTPS relay (Google Apps Script) — Render's firewall blocks every outbound
   SMTP port (25/465/587), so mail is handed to a private Apps Script web app
   that sends it as the account owner over HTTPS. */
async function sendViaRelay({ to, subject, html, text }) {
  const res = await fetch(process.env.MAIL_RELAY_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      secret: process.env.MAIL_RELAY_SECRET,
      to,
      subject,
      html,
      text,
    }),
    signal: AbortSignal.timeout(30000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `relay HTTP ${res.status}`);
  }
  return { mode: 'relay' };
}

async function sendMail({ to, subject, html, text }) {
  if (relayConfigured()) {
    try {
      return await sendViaRelay({ to, subject, html, text });
    } catch (err) {
      console.error(`[email] relay failed (${err.message}) — falling back`);
    }
  }

  if (smtpConfigured()) {
    try {
      const nodemailer = (await import('nodemailer')).default;
      const port = Number(process.env.SMTP_PORT || 587);
      const tx = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port,
        secure: port === 465,
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
        connectionTimeout: 15000,
        greetingTimeout: 10000,
      });
      await tx.sendMail({
        from: process.env.MAIL_FROM || process.env.SMTP_USER,
        to,
        subject,
        html,
        text,
      });
      return { mode: 'smtp' };
    } catch (err) {
      console.error(`[email] SMTP failed (${err.message}) — falling back to outbox`);
    }
  }

  await fs.mkdir(OUTBOX, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safe = to.replace(/[^a-z0-9]+/gi, '_');
  const file = path.join(OUTBOX, `${stamp}-${safe}.txt`);
  await fs.writeFile(
    file,
    `To: ${to}\nSubject: ${subject}\nSent: ${new Date().toISOString()}\n\n${text}\n\n--- HTML ---\n${html}`,
    'utf8'
  );
  console.log(`[email] SMTP not configured — saved to server/outbox/${path.basename(file)}`);
  return { mode: 'outbox', file };
}

export async function sendInviteEmail({ to, name, tempPassword, verifyUrl, appUrl }) {
  const subject = "You're invited to MIRAGE — your temporary password";
  const text = [
    `Hi ${name},`,
    '',
    'You have been added as faculty to the MIRAGE XR Build & Test Lab portal.',
    '',
    `Your temporary password: ${tempPassword}`,
    '',
    'Step 1 — verify your email (required before you can change your password):',
    `  ${verifyUrl}`,
    '',
    'Step 2 — sign in at the portal with your email + temporary password,',
    'then set your own permanent password.',
    `  ${appUrl}/login`,
    '',
    'This invitation expires in 72 hours.',
    '- MIRAGE',
  ].join('\n');

  const html = `<!doctype html>
<html><body style="margin:0;background:#06060a;font-family:ui-monospace,Menlo,Consolas,monospace;color:#edeae2;padding:24px">
  <div style="max-width:520px;margin:0 auto;border:2px solid #1c1d26;background:#0b0c12;padding:28px">
    <div style="font-size:11px;letter-spacing:.18em;color:#c8ff2e">// MIRAGE XR BUILD &amp; TEST LAB</div>
    <h1 style="font-size:18px;margin:14px 0 6px;color:#edeae2">FACULTY ACCESS GRANTED</h1>
    <p style="font-size:13px;color:#8b90a0;line-height:1.6">Hi ${escapeHtml(name)}, you've been added to the MIRAGE portal as faculty.</p>
    <div style="border:2px solid #c8ff2e;background:#0e1206;padding:16px;margin:18px 0;text-align:center">
      <div style="font-size:10px;letter-spacing:.16em;color:#8b90a0">TEMPORARY PASSWORD</div>
      <div style="font-size:22px;font-weight:700;color:#c8ff2e;letter-spacing:.08em;margin-top:6px">${escapeHtml(tempPassword)}</div>
    </div>
    <p style="font-size:13px;color:#edeae2;line-height:1.7;margin:0 0 14px">
      <strong style="color:#35e7ff">1.</strong> Verify your email — required before you can set your own password:<br>
      <a href="${escapeHtml(verifyUrl)}" style="color:#c8ff2e;word-break:break-all">${escapeHtml(verifyUrl)}</a>
    </p>
    <p style="font-size:13px;color:#edeae2;line-height:1.7;margin:0 0 18px">
      <strong style="color:#35e7ff">2.</strong> Sign in at <a href="${escapeHtml(appUrl)}/login" style="color:#c8ff2e">${escapeHtml(appUrl)}/login</a>
      with your email + temporary password, then choose your own password.
    </p>
    <div style="font-size:11px;color:#ff2d7a;border-top:1px solid #1c1d26;padding-top:12px">This invitation expires in 72 hours. If you were not expecting this, ignore this email.</div>
  </div>
</body></html>`;

  return sendMail({ to, subject, html, text });
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
