// backend/src/services/mailer.js
// İşlemsel e-posta gönderimi (doğrulama / şifre sıfırlama kodları).
// Öncelik: SMTP (nodemailer) → Resend API → (yalnızca geliştirme) konsola yazdırma.
//
// Ortam değişkenleri:
//   MAIL_FROM            Gönderen, örn. "DietCo <no-reply@dietcoapp.com>" (alan adı doğrulanmış olmalı)
//   SMTP_HOST, SMTP_PORT (587), SMTP_SECURE (465 için true), SMTP_USER, SMTP_PASS
//   RESEND_API_KEY       SMTP yoksa kullanılır (destek formu da bunu kullanır)

const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.RENDER);

let smtpTransport = null;

function mailFrom() {
  return process.env.MAIL_FROM || process.env.SUPPORT_FROM_EMAIL || 'DietCo <no-reply@dietcoapp.com>';
}

function isMailConfigured() {
  return Boolean(process.env.SMTP_HOST || process.env.RESEND_API_KEY);
}

function getSmtpTransport() {
  if (smtpTransport) return smtpTransport;
  const nodemailer = require('nodemailer');
  const port = Number(process.env.SMTP_PORT) || 587;
  const secure = String(process.env.SMTP_SECURE || (port === 465 ? 'true' : 'false')).toLowerCase() === 'true';
  smtpTransport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || '' } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  return smtpTransport;
}

async function sendMail({ to, subject, html, text }) {
  if (process.env.SMTP_HOST) {
    await getSmtpTransport().sendMail({ from: mailFrom(), to, subject, html, text });
    return { provider: 'smtp' };
  }
  if (process.env.RESEND_API_KEY) {
    const { Resend } = require('resend');
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { error } = await resend.emails.send({ from: mailFrom(), to: [to], subject, html, text });
    if (error) throw new Error(`Resend: ${error.message || error.name || 'gönderilemedi'}`);
    return { provider: 'resend' };
  }
  if (!isProduction) {
    console.log(`\n📧 [DEV MAIL] → ${to}\n   ${subject}\n   ${text}\n`);
    return { provider: 'console' };
  }
  const err = new Error('MAIL_NOT_CONFIGURED');
  err.code = 'MAIL_NOT_CONFIGURED';
  throw err;
}

function escapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const COPY = {
  register: {
    tr: { subject: 'DietCo doğrulama kodun: {code}', title: 'E-posta adresini doğrula', body: 'DietCo hesabını oluşturmak için aşağıdaki kodu uygulamaya gir.' },
    en: { subject: 'Your DietCo verification code: {code}', title: 'Verify your e-mail', body: 'Enter the code below in the app to create your DietCo account.' },
  },
  login: {
    tr: { subject: 'DietCo doğrulama kodun: {code}', title: 'E-posta adresini doğrula', body: 'Hesabına giriş yapabilmek için e-posta adresini bir kez doğrulaman gerekiyor. Aşağıdaki kodu uygulamaya gir.' },
    en: { subject: 'Your DietCo verification code: {code}', title: 'Verify your e-mail', body: 'Please verify your e-mail once to sign in. Enter the code below in the app.' },
  },
  reset: {
    tr: { subject: 'DietCo şifre sıfırlama kodun: {code}', title: 'Şifreni sıfırla', body: 'Şifre sıfırlama isteği aldık. Yeni şifreni belirlemek için aşağıdaki kodu uygulamaya gir.' },
    en: { subject: 'Your DietCo password reset code: {code}', title: 'Reset your password', body: 'We received a password reset request. Enter the code below in the app to set a new password.' },
  },
};

function buildCodeEmail({ purpose, code, language, minutes }) {
  const lang = String(language || 'tr').startsWith('en') ? 'en' : 'tr';
  const c = (COPY[purpose] || COPY.register)[lang];
  const ignore =
    lang === 'en'
      ? `This code expires in ${minutes} minutes. If you didn't request it, you can safely ignore this e-mail — never share this code with anyone.`
      : `Bu kod ${minutes} dakika geçerlidir. Bu isteği sen yapmadıysan e-postayı yok sayabilirsin — kodu kimseyle paylaşma.`;
  const subject = c.subject.replace('{code}', code);
  const text = `${c.title}\n\n${c.body}\n\n${code}\n\n${ignore}\n\nDietCo`;
  const html = `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#F6FAF8;">
  <div style="max-width:480px;margin:0 auto;padding:32px 20px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#0B172A;">
    <div style="font-size:22px;font-weight:800;color:#047857;letter-spacing:-0.4px;margin-bottom:20px;">DietCo</div>
    <div style="background:#FFFFFF;border:1px solid #E5EAE8;border-radius:22px;padding:28px 24px;">
      <div style="font-size:19px;font-weight:800;margin-bottom:8px;">${escapeHtml(c.title)}</div>
      <div style="font-size:14px;line-height:21px;color:#475569;margin-bottom:22px;">${escapeHtml(c.body)}</div>
      <div style="font-size:34px;font-weight:800;letter-spacing:10px;text-align:center;color:#047857;background:#ECFDF5;border-radius:16px;padding:16px 0;">${escapeHtml(code)}</div>
      <div style="font-size:12.5px;line-height:19px;color:#64748B;margin-top:22px;">${escapeHtml(ignore)}</div>
    </div>
  </div></body></html>`;
  return { subject, html, text };
}

async function sendCodeEmail({ to, purpose, code, language, minutes }) {
  const mail = buildCodeEmail({ purpose, code, language, minutes });
  return sendMail({ to, ...mail });
}

module.exports = { sendMail, sendCodeEmail, buildCodeEmail, isMailConfigured };
