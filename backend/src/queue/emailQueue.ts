import { Queue } from 'bullmq';
import { createRedisConnection } from '../services/redis';
import { pool } from '../db/pool';

export const EMAIL_QUEUE_NAME = 'email-scheduler';

export interface EmailJobData {
  emailId: string;
  userId: string;
  senderEmail: string;
  recipientEmail: string;
  subject: string;
  body: string;
  delayBetweenMs: number;
  hourlyLimit: number;
}

export const emailQueue = new Queue<EmailJobData>(EMAIL_QUEUE_NAME, {
  connection: createRedisConnection(),
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 5000,
    },
    removeOnComplete: { count: 1000 },
    removeOnFail: { count: 1000 },
  },
});

export async function enqueueEmailJob(
  data: EmailJobData,
  delayMs: number
): Promise<void> {
  await emailQueue.add('send-email', data, {
    jobId: data.emailId,
    delay: Math.max(0, delayMs),
  });
}

export async function removeEmailJob(emailId: string): Promise<void> {
  const job = await emailQueue.getJob(emailId);
  if (job) {
    await job.remove();
  }
}

export async function recoverPendingEmails(): Promise<number> {
  await pool.query(
    `UPDATE emails
     SET status = 'scheduled', updated_at = NOW()
     WHERE status = 'sending' AND updated_at < NOW() - INTERVAL '2 minutes'`
  );

  const res = await pool.query(
    `SELECT id, user_id, sender_email, recipient_email, subject, body, scheduled_at, delay_between_ms, hourly_limit
     FROM emails
     WHERE status = 'scheduled'`
  );

  let recovered = 0;
  const now = Date.now();

  for (const row of res.rows) {
    const existingJob = await emailQueue.getJob(row.id);
    if (!existingJob) {
      const delayMs = Math.max(0, new Date(row.scheduled_at).getTime() - now);
      await enqueueEmailJob(
        {
          emailId: row.id,
          userId: row.user_id,
          senderEmail: row.sender_email,
          recipientEmail: row.recipient_email,
          subject: row.subject,
          body: row.body,
          delayBetweenMs: row.delay_between_ms,
          hourlyLimit: row.hourly_limit,
        },
        delayMs
      );
      recovered++;
    }
  }

  return recovered;
}
