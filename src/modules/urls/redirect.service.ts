import { Repository } from 'typeorm';
import { UrlGoneError, UrlNotFoundError } from '../../exceptions/app-errors';
import { logger } from '../../logger';
import { VisitInfo, toClickEvent } from '../analytics/click-event';
import { ClickSink } from '../analytics/click-stream';
import { CACHE_TTL_SECONDS, CachedLink, LinkCache } from './link-cache';
import { Url } from './url.entity';

export class RedirectService {
  constructor(
    private readonly repo: Repository<Url>,
    private readonly cache: LinkCache,
    private readonly clicks: ClickSink,
  ) {}

  // Cache-aside: look in the cache first; on a miss read the database and fill the cache.
  // Returns the destination, or throws 404 (unknown code) / 410 (known but unusable).
  async resolve(shortCode: string, visit: VisitInfo): Promise<string> {
    const cached = await this.cache.get(shortCode);
    if (cached) return this.answerFrom(cached, visit);
    return this.loadFromDatabase(shortCode, visit);
  }

  private answerFrom(entry: CachedLink, visit: VisitInfo): string {
    if (entry.s === 'missing') throw new UrlNotFoundError();
    if (entry.s === 'gone') throw new UrlGoneError();
    // The entry's TTL never outlives the expiry, but we check anyway: cheap and safe.
    if (entry.exp !== null && entry.exp <= Date.now()) throw new UrlGoneError();
    this.recordClick(entry.id, visit);
    return entry.url;
  }

  private async loadFromDatabase(shortCode: string, visit: VisitInfo): Promise<string> {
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

    this.recordClick(url.id, visit);
    return url.originalUrl;
  }

  // Fire and forget. Normal path: queue an event (one fast Redis write); a worker batches it into Postgres later.
  // If the queue is unreachable, fall back to the old direct counter so clicks are still counted
  // (the per-browser breakdown is lost for those clicks, the total is not).
  private recordClick(id: string, visit: VisitInfo): void {
    this.clicks
      .publish(toClickEvent(id, visit))
      .then((queued) => (queued ? undefined : this.repo.increment({ id }, 'clickCount', 1)))
      .catch((error: unknown) => {
        logger.warn({ urlId: id, reason: error instanceof Error ? error.message : 'unknown' }, 'click count failed');
      });
  }
}
