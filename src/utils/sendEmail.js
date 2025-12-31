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

  // Read SMTP config from environment variables
  const smtpHost = process.env.SMTP_HOST || 'mail.streamsofjoyumuahia.org';
  const smtpPort = parseInt(process.env.SMTP_PORT || '587', 10);
  const smtpSecure = process.env.SMTP_SECURE === 'true'; // true for 465, false for 587
  const smtpUser = process.env.SMTP_USER || 'noreply@streamsofjoyumuahia.org';
  const smtpPass = process.env.SMTP_PASS || '';

  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpSecure,
    auth: {
      user: smtpUser,
      pass: smtpPass
    },
    // Increase timeout for flaky connections
    connectionTimeout: 10 * 60 * 1000, // 10 minutes
    socketTimeout: 10 * 60 * 1000,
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