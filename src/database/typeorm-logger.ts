import { Logger } from 'typeorm';
import { logger } from '../logger';

// Never log query parameters: they can contain password hashes and other secrets.
export class SafeTypeOrmLogger implements Logger {
  logQuery(): void {}

  logQueryError(error: string | Error, query: string): void {
    const message = error instanceof Error ? error.message : error;
    logger.debug({ query, error: message }, 'database query failed');
  }

  logQuerySlow(time: number, query: string): void {
    logger.warn({ query, timeMs: time }, 'slow database query');
  }

  logSchemaBuild(message: string): void {
    logger.info(message);
  }

  logMigration(message: string): void {
    logger.info(message);
  }

  log(_level: 'log' | 'info' | 'warn', message: unknown): void {
    logger.debug({ message }, 'typeorm');
  }
}
