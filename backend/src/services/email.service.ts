import 'dotenv/config';
import nodemailer from 'nodemailer';

const smtpHost = process.env.SMTP_HOST;
const smtpPort = Number(process.env.SMTP_PORT);
const smtpUser = process.env.SMTP_USER;
const smtpPassword = process.env.SMTP_PASSWORD;
const smtpFrom = process.env.SMTP_FROM;

if (!smtpHost) throw new Error('SMTP_HOST is not configured');
if (!smtpPort || !Number.isInteger(smtpPort)) {
  throw new Error('SMTP_PORT is invalid');
}
if (!smtpUser) throw new Error('SMTP_USER is not configured');
if (!smtpPassword) throw new Error('SMTP_PASSWORD is not configured');
if (!smtpFrom) throw new Error('SMTP_FROM is not configured');

const transporter = nodemailer.createTransport({
  host: smtpHost,
  port: smtpPort,
  secure: smtpPort === 465,
  auth: {
    user: smtpUser,
    pass: smtpPassword,
  },
});

interface SendEmailOptions {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export async function verifyEmailConnection(): Promise<void> {
  await transporter.verify();
}

export async function sendEmail({
  to,
  subject,
  text,
  html,
}: SendEmailOptions): Promise<void> {
  await transporter.sendMail({
    from: smtpFrom,
    to,
    subject,
    text,
    ...(html ? { html } : {}),
  });
}
