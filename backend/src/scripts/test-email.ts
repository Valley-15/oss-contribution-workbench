import { sendEmail, verifyEmailConnection } from '../services/email.service.js';

const recipient = process.argv[2];

if (!recipient) {
  throw new Error('Please provide a recipient email address.');
}

try {
  console.log('Checking SMTP connection...');

  await verifyEmailConnection();

  console.log('SMTP connection successful!');

  await sendEmail({
    to: recipient,
    subject: 'OSS Contribution Workbench - Email Test',
    text: 'Your email service is working successfully. We can now proceed with password recovery.',
    html: `
      <div style="font-family: Arial, sans-serif;">
        <h2>OSS Contribution Workbench</h2>
        <p>Your email service is working successfully!</p>
        <p>We can now proceed with password recovery.</p>
      </div>
    `,
  });

  console.log('Test email sent successfully!');
} catch (error) {
  console.error('Email test failed:', error);
  process.exitCode = 1;
}
