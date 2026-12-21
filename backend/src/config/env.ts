import dotenv from 'dotenv';

dotenv.config();

export interface SenderConfig {
  email: string;
  pass: string;
  name?: string;
}

function parseSenders(raw?: string): SenderConfig[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export const env = {
  port: Number(process.env.PORT) || 4000,
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
  databaseUrl:
    process.env.DATABASE_URL ||
    'postgresql://reachinbox:reachinbox_password@localhost:5432/reachinbox',
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  elasticsearchUrl: process.env.ELASTICSEARCH_URL || 'http://localhost:9200',
  jwtSecret: process.env.JWT_SECRET || 'dev-reachinbox-secret-key',
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  googleCallbackUrl:
    process.env.GOOGLE_CALLBACK_URL || 'http://localhost:4000/api/auth/google/callback',
  slackClientId: process.env.SLACK_CLIENT_ID || '',
  slackClientSecret: process.env.SLACK_CLIENT_SECRET || '',
  slackRedirectUri:
    process.env.SLACK_REDIRECT_URI || 'http://localhost:4000/api/auth/slack/callback',
  workerConcurrency: Math.max(1, Number(process.env.WORKER_CONCURRENCY) || 5),
  minEmailDelayMs: Math.max(0, Number(process.env.MIN_EMAIL_DELAY_MS) || 2000),
  maxEmailsPerHourPerSender: Math.max(
    1,
    Number(process.env.MAX_EMAILS_PER_HOUR_PER_SENDER) || 200
  ),
  runWorkerInProcess: process.env.RUN_WORKER_IN_PROCESS !== 'false',
  etherealSenders: parseSenders(process.env.ETHEREAL_SENDERS),
};
