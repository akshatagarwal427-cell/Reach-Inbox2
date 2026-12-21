import { runMigrations } from './db/migrate';
import { startEmailWorker } from './queue/emailWorker';
import { initElasticsearch } from './services/elasticsearch';
import { ensureSendersInitialized } from './services/mailer';

async function runWorker(): Promise<void> {
  await runMigrations();
  await ensureSendersInitialized();
  await initElasticsearch();
  startEmailWorker();
  console.log('BullMQ email worker started');
}

runWorker().catch((err) => {
  console.error('Worker startup failed:', err);
  process.exit(1);
});
