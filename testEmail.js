const sendEmail = require('./src/utils/sendEmail');

async function test() {
  try {
    console.log('Sending test email...');
    await sendEmail('deephraim5@gmail.com', 'Test Email from Gemini', '<h1>This is a test email to confirm the SMTP configuration is working.</h1>');
    console.log('Test email sent successfully!');
  } catch (error) {
    console.error('Failed to send test email:', error);
  }
}

test();
