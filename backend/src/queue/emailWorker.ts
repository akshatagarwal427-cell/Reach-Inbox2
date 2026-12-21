import { DelayedError, Job, Worker } from 'bullmq';
import { env } from '../config/env';
import { pool } from '../db/pool';
import { indexEmailDoc } from '../services/elasticsearch';
import { sendViaEthereal } from '../services/mailer';
import { createRedisConnection, redis } from '../services/redis';
import { notifyRateLimitHit } from '../services/slack';
import { EMAIL_QUEUE_NAME, EmailJobData } from './emailQueue';

const RESERVE_SLOT_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local spacing = tonumber(ARGV[2])
local current = tonumber(redis.call('GET', key) or '0')
local scheduled = now
if current > now then
  scheduled = current
end
local nextSlot = scheduled + spacing
redis.call('SET', key, tostring(nextSlot), 'PX', math.max(spacing * 2, 60000))
return scheduled
`;

function getHourWindowKey(date: Date): string {
  return date.toISOString().slice(0, 13);
}

function getNextHourStartMs(now: number): number {
  return (Math.floor(now / 3600000) + 1) * 3600000;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function syncElasticsearch(emailId: string): Promise<void> {
  const res = await pool.query('SELECT * FROM emails WHERE id = $1', [emailId]);
  const row = res.rows[0];
  if (!row) return;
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
}

async function processEmailJob(job: Job<EmailJobData>, token?: string): Promise<void> {
  const { emailId, userId, senderEmail, recipientEmail, subject, body } = job.data;

  const existing = await pool.query('SELECT status FROM emails WHERE id = $1', [emailId]);
  if (existing.rows.length === 0) return;
  const currentStatus = existing.rows[0].status;
  if (currentStatus === 'sent' || currentStatus === 'cancelled') return;

  const now = Date.now();
  const effectiveDelayMs = Math.max(env.minEmailDelayMs, job.data.delayBetweenMs || 0);
  const effectiveHourlyLimit = Math.max(
    1,
    job.data.hourlyLimit || env.maxEmailsPerHourPerSender
  );

  const hourWindow = getHourWindowKey(new Date(now));
  const rateKey = `ratelimit:sender:${senderEmail}:${hourWindow}`;
  const currentCount = await redis.incr(rateKey);
  if (currentCount === 1) {
    await redis.expire(rateKey, 3700);
  }

  if (currentCount > effectiveHourlyLimit) {
    await redis.decr(rateKey);
    const nextHourStart = getNextHourStartMs(now);
    const nextWindowKey = getHourWindowKey(new Date(nextHourStart));
    const slotKey = `ratelimit:reschedule:${senderEmail}:${nextWindowKey}`;
    const slotIndex = await redis.incr(slotKey);
    if (slotIndex === 1) {
      await redis.expire(slotKey, 7200);
    }

    const nextRunAt = nextHourStart + (slotIndex - 1) * Math.max(500, effectiveDelayMs);

    await notifyRateLimitHit({
      userId,
      senderEmail,
      hourlyLimit: effectiveHourlyLimit,
      hourWindow,
      nextWindowAt: new Date(nextHourStart),
    });

    await pool.query(
      `UPDATE emails SET scheduled_at = $2, updated_at = NOW() WHERE id = $1 AND status = 'scheduled'`,
      [emailId, new Date(nextRunAt)]
    );
    await syncElasticsearch(emailId);

    if (token) {
      await job.moveToDelayed(nextRunAt, token);
      throw new DelayedError();
    }
    return;
  }

  if (effectiveDelayMs > 0) {
    const slotKey = `sender:next_slot:${senderEmail}`;
    const scheduledTime = Number(
      await redis.eval(RESERVE_SLOT_LUA, 1, slotKey, String(now), String(effectiveDelayMs))
    );
    const waitMs = scheduledTime - now;
    if (waitMs > 3000 && token) {
      await redis.decr(rateKey);
      await pool.query(
        `UPDATE emails SET scheduled_at = $2, updated_at = NOW() WHERE id = $1 AND status = 'scheduled'`,
        [emailId, new Date(scheduledTime)]
      );
      await job.moveToDelayed(scheduledTime, token);
      throw new DelayedError();
    }
    if (waitMs > 0) {
      await sleep(waitMs);
    }
  }

  const claimed = await pool.query(
    `UPDATE emails
     SET status = 'sending', updated_at = NOW()
     WHERE id = $1 AND status = 'scheduled'
     RETURNING id`,
    [emailId]
  );

  if (claimed.rows.length === 0) return;

  try {
    const result = await sendViaEthereal({
      senderEmail,
      recipientEmail,
      subject,
      htmlBody: body,
    });

    await pool.query(
      `UPDATE emails
       SET status = 'sent', sent_at = NOW(), message_id = $2, preview_url = $3, updated_at = NOW()
       WHERE id = $1`,
      [emailId, result.messageId, result.previewUrl]
    );
    await syncElasticsearch(emailId);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'SMTP delivery failed';
    const isFinalAttempt = (job.attemptsMade + 1) >= (job.opts.attempts || 3);

    await pool.query(
      `UPDATE emails
       SET status = $2, error_message = $3, updated_at = NOW()
       WHERE id = $1`,
      [emailId, isFinalAttempt ? 'failed' : 'scheduled', message]
    );
    await syncElasticsearch(emailId);
    throw err;
  }
}

export function startEmailWorker(): Worker<EmailJobData> {
  const worker = new Worker<EmailJobData>(EMAIL_QUEUE_NAME, processEmailJob, {
    connection: createRedisConnection(),
    concurrency: env.workerConcurrency,
  });

  worker.on('failed', (job, err) => {
    if (err instanceof DelayedError) return;
    console.error(`Job ${job?.id} failed:`, err.message);
  });

  return worker;
}
