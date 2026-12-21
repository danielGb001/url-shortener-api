import { Repository } from 'typeorm';
import { UrlGoneError, UrlNotFoundError } from '../../exceptions/app-errors';
import { logger } from '../../logger';
import { CACHE_TTL_SECONDS, CachedLink, LinkCache } from './link-cache';
import { Url } from './url.entity';

export class RedirectService {
  constructor(
    private readonly repo: Repository<Url>,
    private readonly cache: LinkCache,
  ) {}

  // Cache-aside: look in the cache first; on a miss read the database and fill the cache.
  // Returns the destination, or throws 404 (unknown code) / 410 (known but unusable).
  async resolve(shortCode: string): Promise<string> {
    const cached = await this.cache.get(shortCode);
    if (cached) return this.answerFrom(cached);
    return this.loadFromDatabase(shortCode);
  }

  private answerFrom(entry: CachedLink): string {
    if (entry.s === 'missing') throw new UrlNotFoundError();
    if (entry.s === 'gone') throw new UrlGoneError();
    // The entry's TTL never outlives the expiry, but we check anyway: cheap and safe.
    if (entry.exp !== null && entry.exp <= Date.now()) throw new UrlGoneError();
    this.recordClick(entry.id);
    return entry.url;
  }

  private async loadFromDatabase(shortCode: string): Promise<string> {
    const url = await this.repo.findOne({
      where: { shortCode },
      select: { id: true, originalUrl: true, isActive: true, expiresAt: true },
    });

    if (!url) {
      await this.cache.set(shortCode, { s: 'missing' }, CACHE_TTL_SECONDS.missing);
      throw new UrlNotFoundError();
    }

    const exp = url.expiresAt ? url.expiresAt.getTime() : null;
    if (!url.isActive || (exp !== null && exp <= Date.now())) {
      await this.cache.set(shortCode, { s: 'gone' }, CACHE_TTL_SECONDS.gone);
      throw new UrlGoneError();
    }

    // Never cache a link past its own expiry time.
    const ttl =
      exp === null
        ? CACHE_TTL_SECONDS.okMax
        : Math.max(1, Math.min(CACHE_TTL_SECONDS.okMax, Math.floor((exp - Date.now()) / 1000)));
    await this.cache.set(shortCode, { s: 'ok', id: url.id, url: url.originalUrl, exp }, ttl);

    this.recordClick(url.id);
    return url.originalUrl;
  }

  // Fire and forget: the visitor never waits for, or fails because of, the counter.
  // One atomic UPDATE (click_count = click_count + 1), so parallel clicks do not lose counts.
  // Cache hits count too: the counter does not depend on where the destination came from.
  private recordClick(id: string): void {
    this.repo.increment({ id }, 'clickCount', 1).catch((error: unknown) => {
      logger.warn({ urlId: id, reason: error instanceof Error ? error.message : 'unknown' }, 'click count failed');
    });
  }
}
