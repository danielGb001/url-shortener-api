import { createApp } from './app';
import { config } from './config';
import { buildContainer } from './container';
import { dataSource } from './database/data-source';
import { logger } from './logger';

async function main(): Promise<void> {
  await dataSource.initialize();
  const app = createApp(buildContainer(dataSource));
  app.listen(config.PORT, () => {
    logger.info({ port: config.PORT, env: config.NODE_ENV }, 'server listening');
  });
}

main().catch((error) => {
  const safe = error instanceof Error ? { name: error.name, message: error.message } : String(error);
  logger.fatal({ err: safe }, 'failed to start');
  process.exit(1);
});
