// The cache is a plain key-value store with expiry. Services depend on this interface, not on Redis.
export interface CacheStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  del(key: string): Promise<void>;
}

// A store that never remembers anything: useful in tests, and the same as "Redis is down".
export class NullCacheStore implements CacheStore {
  async get(): Promise<string | null> {
    return null;
  }
  async set(): Promise<void> {}
  async del(): Promise<void> {}
}
