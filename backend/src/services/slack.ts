import { pool } from '../db/pool';
import { redis } from './redis';

export async function getSlackIntegration(userId: string) {
  const res = await pool.query(
    `SELECT team_id, team_name, channel_id, channel_name, webhook_url, access_token, updated_at
     FROM slack_integrations WHERE user_id = $1`,
    [userId]
  );
  return res.rows[0] || null;
}

export async function saveSlackIntegration(params: {
  userId: string;
  teamId: string;
  teamName: string;
  accessToken: string;
  channelId?: string;
  channelName?: string;
  webhookUrl?: string;
}) {
  await pool.query(
    `INSERT INTO slack_integrations (user_id, team_id, team_name, access_token, channel_id, channel_name, webhook_url, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
     ON CONFLICT (user_id) DO UPDATE SET
       team_id = EXCLUDED.team_id,
       team_name = EXCLUDED.team_name,
       access_token = EXCLUDED.access_token,
       channel_id = EXCLUDED.channel_id,
       channel_name = EXCLUDED.channel_name,
       webhook_url = EXCLUDED.webhook_url,
       updated_at = NOW()`,
    [
      params.userId,
      params.teamId,
      params.teamName,
      params.accessToken,
      params.channelId || null,
      params.channelName || null,
      params.webhookUrl || null,
    ]
  );
}

export async function removeSlackIntegration(userId: string) {
  await pool.query('DELETE FROM slack_integrations WHERE user_id = $1', [userId]);
}

export async function notifyRateLimitHit(params: {
  userId: string;
  senderEmail: string;
  hourlyLimit: number;
  hourWindow: string;
  nextWindowAt: Date;
}): Promise<void> {
  const dedupeKey = `slack:notified:${params.userId}:${params.senderEmail}:${params.hourWindow}`;
  const acquired = await redis.set(dedupeKey, '1', 'EX', 3600, 'NX');
  if (!acquired) return;

  const integration = await getSlackIntegration(params.userId);
  if (!integration) return;

  const text = `Rate limit reached for sender *${params.senderEmail}* (${params.hourlyLimit}/hour). Remaining emails have been rescheduled to ${params.nextWindowAt.toUTCString()}.`;

  try {
    if (integration.webhook_url) {
      await fetch(integration.webhook_url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      return;
    }

    if (integration.access_token && integration.channel_id) {
      await fetch('https://slack.com/api/chat.postMessage', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${integration.access_token}`,
        },
        body: JSON.stringify({
          channel: integration.channel_id,
          text,
        }),
      });
    }
  } catch {
    // non-fatal notification error
  }
}
