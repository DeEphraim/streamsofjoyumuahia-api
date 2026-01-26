const { Resend } = require('resend');

const resend = new Resend(process.env.RESEND_API_KEY);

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

  const fromEmail = process.env.EMAIL_FROM || 'support@streamsofjoyumuahia.org';
  const fromName = process.env.EMAIL_FROM_NAME || 'Streams of Joy Support';

  try {
    const { data, error } = await resend.emails.send({
      from: `"${fromName}" <${fromEmail}>`,
      to: [to],
      subject: subject || 'No Subject',
      html: html || '<p>No Content</p>',
    });

    if (error) {
      throw new EmailSendError('Email delivery failed (Resend).', 'RESEND_ERROR', error);
    }

    console.log('[email] Email sent via Resend', { to, id: data.id });
    return { provider: 'resend', id: data.id, from: `"${fromName}" <${fromEmail}>` };
  } catch (err) {
    if (err instanceof EmailSendError) throw err;
    console.error('[email] Resend send failed:', err.message, err);
    throw new EmailSendError('Email delivery failed (Resend).', 'RESEND_ERROR', err);
  }
};

module.exports = sendEmail;