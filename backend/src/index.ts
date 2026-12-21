import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ExpressAdapter } from '@bull-board/express';
import { env } from './config/env';
import { runMigrations } from './db/migrate';
import { emailQueue, recoverPendingEmails } from './queue/emailQueue';
import { startEmailWorker } from './queue/emailWorker';
import authRoutes from './routes/auth';
import emailRoutes from './routes/emails';
import { initElasticsearch } from './services/elasticsearch';
import { ensureSendersInitialized } from './services/mailer';

const app = express();

app.use(
  cors({
    origin: env.frontendUrl,
    credentials: true,
  })
);
app.use(express.json({ limit: '5mb' }));
app.use(cookieParser());

const serverAdapter = new ExpressAdapter();
serverAdapter.setBasePath('/admin/queues');
createBullBoard({
  queues: [new BullMQAdapter(emailQueue)],
  serverAdapter,
});
app.use('/admin/queues', serverAdapter.getRouter());

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

app.use('/api/auth', authRoutes);
app.use('/api', emailRoutes);

async function bootstrap(): Promise<void> {
  await runMigrations();
  await ensureSendersInitialized();
  await initElasticsearch();
  const recovered = await recoverPendingEmails();
  if (recovered > 0) {
    console.log(`Recovered ${recovered} pending scheduled emails`);
  }

  if (env.runWorkerInProcess) {
    startEmailWorker();
  }

  app.listen(env.port, () => {
    console.log(`Backend listening on http://localhost:${env.port}`);
    console.log(`BullMQ Board available at http://localhost:${env.port}/admin/queues`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start backend:', err);
  process.exit(1);
});
