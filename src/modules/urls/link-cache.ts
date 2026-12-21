import { CacheStore } from '../../cache/cache-store';

// What we remember about a short code. "missing" and "gone" are remembered too (negative caching),
// so repeated hits on unknown or dead codes do not reach the database.
export type CachedLink =
  | { s: 'ok'; id: string; url: string; exp: number | null }
  | { s: 'gone' }
  | { s: 'missing' };

export const CACHE_TTL_SECONDS = { okMax: 300, gone: 60, missing: 30 } as const;

const keyFor = (shortCode: string): string => `link:v1:${shortCode}`;

function isCachedLink(value: unknown): value is CachedLink {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  if (v['s'] === 'gone' || v['s'] === 'missing') return true;
  return (
    v['s'] === 'ok' &&
    typeof v['id'] === 'string' &&
    typeof v['url'] === 'string' &&
    (v['exp'] === null || typeof v['exp'] === 'number')
  );
}

export class LinkCache {
  constructor(private readonly store: CacheStore) {}

  async get(shortCode: string): Promise<CachedLink | null> {
    const raw = await this.store.get(keyFor(shortCode));
    if (raw === null) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      return isCachedLink(parsed) ? parsed : null; // anything unexpected counts as a miss
    } catch {
      return null;
    }
  }

  async set(shortCode: string, entry: CachedLink, ttlSeconds: number): Promise<void> {
    await this.store.set(keyFor(shortCode), JSON.stringify(entry), ttlSeconds);
  }

  // Best effort: if Redis is down this does nothing, and the TTL is the safety net.
  async invalidate(shortCode: string): Promise<void> {
    await this.store.del(keyFor(shortCode));
  }
}
