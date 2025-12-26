const nodemailer = require("nodemailer");

class EmailSendError extends Error {
  constructor(message, errorCode, original) {
    super(message);
    this.name = 'EmailSendError';
    this.errorCode = errorCode || 'EMAIL_UNKNOWN';
    this.original = original?.message || String(original || '');
  }
}

const sendEmail = async (to, subject, html) => {
  if (!to) throw new EmailSendError('Missing recipient address.', 'EMAIL_MISSING_TO');

  const fromEmail = process.env.EMAIL_FROM || 'noreply@streamsofjoyumuahia.org';
  const fromName = process.env.EMAIL_FROM_NAME || 'Streams of Joy';

  const transporter = nodemailer.createTransport({
    host: "server319.web-hosting.com", // use mail.privateemail.com if using Namecheap Private Email
    port: 465, // 465 for SSL, 587 for TLS
    secure: true, // true for 465, false for 587
    auth: {
      user: "noreply@streamsofjoyumuahia.org", // your email
      pass: "EL-ROI2025"// your email password
    },
  });

  const mailOptions = {
    from: `"${fromName}" <${fromEmail}>`,
    to: to || "ahitubephriam5@gmail.com",
    subject: subject || 'No Subject',
    html: html || '<p>No Content</p>',
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    console.log('[email] OTP sent via Nodemailer', { to, messageId: info.messageId });
    return { provider: 'nodemailer', id: info.messageId, from: mailOptions.from };
  } catch (err) {
    console.error('[email] Nodemailer send failed:', err.message, err);
    throw new EmailSendError('Email delivery failed (Nodemailer).', 'NODEMAILER_ERROR', err);
  }
};

// sendEmail("ahitubephriam5@gmail.com", "Test Email", "<h1>This is a test email</h1>");
module.exports = sendEmail;