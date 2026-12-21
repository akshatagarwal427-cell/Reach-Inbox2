import crypto from 'crypto';
import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { env } from '../config/env';
import { pool } from '../db/pool';
import { requireAuth } from '../middleware/auth';
import { enqueueEmailJob, removeEmailJob } from '../queue/emailQueue';
import { deleteEmailDoc, indexEmailDoc, searchEmailIds } from '../services/elasticsearch';
import { listSenders } from '../services/mailer';

const router = Router();

const scheduleSchema = z.object({
  senderEmail: z.string().email(),
  recipients: z.array(z.string().email()).min(1).max(5000),
  subject: z.string().min(1),
  body: z.string().min(1),
  startTime: z.string().optional(),
  delayBetweenEmails: z.number().min(0).max(3600).default(2),
  hourlyLimit: z.number().int().min(1).max(10000).default(env.maxEmailsPerHourPerSender),
});

router.use(requireAuth);

router.get('/senders', async (_req: Request, res: Response) => {
  const senders = await listSenders();
  res.json({ senders });
});

router.post('/emails/schedule', async (req: Request, res: Response) => {
  const parsed = scheduleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid payload' });
    return;
  }

  const {
    senderEmail,
    recipients,
    subject,
    body,
    startTime,
    delayBetweenEmails,
    hourlyLimit,
  } = parsed.data;

  const uniqueRecipients = Array.from(new Set(recipients.map((r) => r.trim().toLowerCase())));
  const baseStartMs = startTime ? new Date(startTime).getTime() : Date.now();
  if (Number.isNaN(baseStartMs)) {
    res.status(400).json({ error: 'Invalid startTime' });
    return;
  }

  const delayMs = Math.round(delayBetweenEmails * 1000);
  const createdEmails = [];

  for (let i = 0; i < uniqueRecipients.length; i++) {
    const recipientEmail = uniqueRecipients[i];
    const recipientName = recipientEmail
      .split('@')[0]
      .replace(/[._-]/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());

    const scheduledMs = Math.max(Date.now(), baseStartMs) + i * delayMs;
    const scheduledAt = new Date(scheduledMs);
    const idempotencyKey = crypto
      .createHash('sha256')
      .update(`${req.user!.id}:${senderEmail}:${recipientEmail}:${subject}:${baseStartMs}:${i}`)
      .digest('hex');

    const insertRes = await pool.query(
      `INSERT INTO emails (
        user_id, sender_email, recipient_email, recipient_name,
        subject, body, status, scheduled_at, delay_between_ms, hourly_limit, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, $6, 'scheduled', $7, $8, $9, $10)
      ON CONFLICT (idempotency_key) DO NOTHING
      RETURNING *`,
      [
        req.user!.id,
        senderEmail,
        recipientEmail,
        recipientName,
        subject,
        body,
        scheduledAt,
        delayMs,
        hourlyLimit,
        idempotencyKey,
      ]
    );

    const row = insertRes.rows[0];
    if (!row) continue;

    await indexEmailDoc({
      id: row.id,
      userId: row.user_id,
      senderEmail: row.sender_email,
      recipientEmail: row.recipient_email,
      recipientName: row.recipient_name,
      subject: row.subject,
      body: row.body,
      status: row.status,
      scheduledAt: new Date(row.scheduled_at).toISOString(),
      sentAt: null,
      isStarred: row.is_starred,
    });

    await enqueueEmailJob(
      {
        emailId: row.id,
        userId: row.user_id,
        senderEmail: row.sender_email,
        recipientEmail: row.recipient_email,
        subject: row.subject,
        body: row.body,
        delayBetweenMs: delayMs,
        hourlyLimit,
      },
      Math.max(0, scheduledMs - Date.now())
    );

    createdEmails.push(row);
  }

  res.status(201).json({
    scheduledCount: createdEmails.length,
    emails: createdEmails,
  });
});

router.get('/emails', async (req: Request, res: Response) => {
  const tab = req.query.status === 'sent' ? 'sent' : 'scheduled';
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const starredOnly = req.query.starred === 'true';
  const senderFilter = typeof req.query.sender === 'string' ? req.query.sender.trim() : '';

  const countsRes = await pool.query(
    `SELECT
       COUNT(*) FILTER (WHERE status = 'scheduled')::int AS scheduled,
       COUNT(*) FILTER (WHERE status IN ('sent', 'failed'))::int AS sent
     FROM emails
     WHERE user_id = $1`,
    [req.user!.id]
  );

  const statusFilter = tab === 'sent' ? ['sent', 'failed'] : ['scheduled'];

  let esMatchedIds: string[] | null = null;
  if (search) {
    esMatchedIds = await searchEmailIds(req.user!.id, search);
    if (esMatchedIds && esMatchedIds.length === 0) {
      res.json({
        emails: [],
        counts: countsRes.rows[0] || { scheduled: 0, sent: 0 },
      });
      return;
    }
  }

  const values: unknown[] = [req.user!.id, statusFilter];
  const conditions = ['user_id = $1', 'status = ANY($2)'];

  if (starredOnly) {
    conditions.push('is_starred = TRUE');
  }
  if (senderFilter) {
    values.push(senderFilter);
    conditions.push(`sender_email = $${values.length}`);
  }
  if (esMatchedIds) {
    values.push(esMatchedIds);
    conditions.push(`id = ANY($${values.length}::uuid[])`);
  } else if (search) {
    values.push(`%${search}%`);
    const idx = values.length;
    conditions.push(
      `(recipient_email ILIKE $${idx} OR recipient_name ILIKE $${idx} OR subject ILIKE $${idx} OR body ILIKE $${idx})`
    );
  }

  const orderBy = tab === 'sent' ? 'COALESCE(sent_at, updated_at) DESC' : 'scheduled_at ASC';
  const listRes = await pool.query(
    `SELECT * FROM emails WHERE ${conditions.join(' AND ')} ORDER BY ${orderBy} LIMIT 200`,
    values
  );

  res.json({
    emails: listRes.rows,
    counts: countsRes.rows[0] || { scheduled: 0, sent: 0 },
  });
});

router.get('/emails/:id', async (req: Request, res: Response) => {
  const result = await pool.query(
    'SELECT * FROM emails WHERE id = $1 AND user_id = $2',
    [req.params.id, req.user!.id]
  );
  if (result.rows.length === 0) {
    res.status(404).json({ error: 'Email not found' });
    return;
  }
  res.json({ email: result.rows[0] });
});

router.patch('/emails/:id/star', async (req: Request, res: Response) => {
  const result = await pool.query(
    `UPDATE emails
     SET is_starred = NOT is_starred, updated_at = NOW()
     WHERE id = $1 AND user_id = $2
     RETURNING *`,
    [req.params.id, req.user!.id]
  );
  if (result.rows.length === 0) {
    res.status(404).json({ error: 'Email not found' });
    return;
  }
  const row = result.rows[0];
  await indexEmailDoc({
    id: row.id,
    userId: row.user_id,
    senderEmail: row.sender_email,
    recipientEmail: row.recipient_email,
    recipientName: row.recipient_name,
    subject: row.subject,
    body: row.body,
    status: row.status,
    scheduledAt: new Date(row.scheduled_at).toISOString(),
    sentAt: row.sent_at ? new Date(row.sent_at).toISOString() : null,
    isStarred: row.is_starred,
  });
  res.json({ email: row });
});

router.delete('/emails/:id', async (req: Request, res: Response) => {
  const result = await pool.query(
    'DELETE FROM emails WHERE id = $1 AND user_id = $2 RETURNING id',
    [req.params.id, req.user!.id]
  );
  if (result.rows.length === 0) {
    res.status(404).json({ error: 'Email not found' });
    return;
  }
  await removeEmailJob(String(req.params.id));
  await deleteEmailDoc(String(req.params.id));
  res.json({ ok: true });
});

export default router;
