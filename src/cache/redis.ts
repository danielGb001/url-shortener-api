import { createClient } from 'redis';
import { logger } from '../logger';
import { CacheStore } from './cache-store';

export function createRedisClient(url: string) {
  const client = createClient({
    url,
    // While disconnected, fail at once instead of queueing commands.
    // A cache that makes requests wait is worse than no cache.
    disableOfflineQueue: true,
    socket: {
      connectTimeout: 1000,
      reconnectStrategy: (retries: number) => Math.min(retries * 100, 3000),
    },
  });

  // The client emits 'error' on every failed reconnect attempt: log once per outage, not once per attempt.
  let down = false;
  client.on('error', (error: Error) => {
    if (down) return;
    down = true;
    logger.warn({ reason: error.message }, 'redis unavailable: serving redirects from the database');
  });
  client.on('ready', () => {
    logger.info(down ? 'redis is back' : 'redis connected');
    down = false;
  });

  return client;
}

// Derived from the factory, so the type always matches what createClient really returns.
export type RedisClient = ReturnType<typeof createRedisClient>;

// Every method swallows Redis failures: the cache may be down, the product must not be.
export class RedisCacheStore implements CacheStore {
  constructor(private readonly client: RedisClient) {}

  async get(key: string): Promise<string | null> {
    try {
      return (await this.client.get(key)) as string | null;
    } catch (error) {
      this.logFailure('get', error);
      return null;
    }
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    try {
      await this.client.setEx(key, ttlSeconds, value);
    } catch (error) {
      this.logFailure('set', error);
    }
  }

  async del(key: string): Promise<void> {
    try {
      await this.client.del(key);
    } catch (error) {
      this.logFailure('del', error);
    }
  }

  private logFailure(op: string, error: unknown): void {
    logger.debug({ op, reason: error instanceof Error ? error.message : 'unknown' }, 'cache operation failed');
  }
}
