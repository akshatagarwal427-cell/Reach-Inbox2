import nodemailer, { Transporter } from 'nodemailer';
import { env } from '../config/env';
import { pool } from '../db/pool';

export interface SenderAccount {
  email: string;
  name: string;
  smtpUser: string;
  smtpPass: string;
}

const transporterCache = new Map<string, Transporter>();

export async function ensureSendersInitialized(): Promise<void> {
  if (env.etherealSenders.length > 0) {
    for (const s of env.etherealSenders) {
      await pool.query(
        `INSERT INTO senders (email, name, smtp_user, smtp_pass)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (email) DO NOTHING`,
        [s.email, s.name || s.email.split('@')[0], s.email, s.pass]
      );
    }
    return;
  }

  const existing = await pool.query('SELECT COUNT(*)::int AS count FROM senders');
  if (existing.rows[0].count > 0) return;

  const defaultProfiles = ['Oliver Brown', 'Sarah Jenkins'];
  for (const name of defaultProfiles) {
    try {
      const account = await nodemailer.createTestAccount();
      await pool.query(
        `INSERT INTO senders (email, name, smtp_user, smtp_pass)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (email) DO NOTHING`,
        [account.user, name, account.user, account.pass]
      );
    } catch {
      const fallbackEmail = `${name.toLowerCase().replace(/\s+/g, '.')}@ethereal.email`;
      await pool.query(
        `INSERT INTO senders (email, name, smtp_user, smtp_pass)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (email) DO NOTHING`,
        [fallbackEmail, name, fallbackEmail, 'ethereal_dev_pass']
      );
    }
  }
}

export async function listSenders(): Promise<Array<{ email: string; name: string }>> {
  const result = await pool.query('SELECT email, name FROM senders ORDER BY created_at ASC');
  return result.rows;
}

async function getTransporter(senderEmail: string): Promise<{
  transporter: Transporter;
  sender: SenderAccount;
}> {
  const res = await pool.query(
    'SELECT email, name, smtp_user, smtp_pass FROM senders WHERE email = $1 LIMIT 1',
    [senderEmail]
  );

  let sender: SenderAccount;
  if (res.rows.length > 0) {
    const row = res.rows[0];
    sender = {
      email: row.email,
      name: row.name,
      smtpUser: row.smtp_user,
      smtpPass: row.smtp_pass,
    };
  } else {
    const account = await nodemailer.createTestAccount();
    sender = {
      email: account.user,
      name: senderEmail.split('@')[0] || 'Sender',
      smtpUser: account.user,
      smtpPass: account.pass,
    };
    await pool.query(
      `INSERT INTO senders (email, name, smtp_user, smtp_pass)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (email) DO NOTHING`,
      [sender.email, sender.name, sender.smtpUser, sender.smtpPass]
    );
  }

  let transporter = transporterCache.get(sender.email);
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: 'smtp.ethereal.email',
      port: 587,
      secure: false,
      auth: {
        user: sender.smtpUser,
        pass: sender.smtpPass,
      },
    });
    transporterCache.set(sender.email, transporter);
  }

  return { transporter, sender };
}

export async function sendViaEthereal(params: {
  senderEmail: string;
  recipientEmail: string;
  subject: string;
  htmlBody: string;
}): Promise<{ messageId: string; previewUrl: string | null }> {
  const { transporter, sender } = await getTransporter(params.senderEmail);
  const info = await transporter.sendMail({
    from: `"${sender.name}" <${sender.email}>`,
    to: params.recipientEmail,
    subject: params.subject,
    html: params.htmlBody,
    text: params.htmlBody.replace(/<[^>]+>/g, ' ').trim(),
  });

  const previewUrl = nodemailer.getTestMessageUrl(info) || null;
  return {
    messageId: info.messageId,
    previewUrl,
  };
}
