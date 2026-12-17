import { Repository } from 'typeorm';
import { UrlGoneError, UrlNotFoundError } from '../../exceptions/app-errors';
import { logger } from '../../logger';
import { Url } from './url.entity';

export class RedirectService {
  constructor(private readonly repo: Repository<Url>) {}

  // Returns the destination, or throws 404 (unknown code) / 410 (known but unusable).
  async resolve(shortCode: string): Promise<string> {
    const url = await this.repo.findOne({
      where: { shortCode },
      select: { id: true, originalUrl: true, isActive: true, expiresAt: true },
    });
    if (!url) throw new UrlNotFoundError();

    const expired = url.expiresAt !== null && url.expiresAt.getTime() <= Date.now();
    if (!url.isActive || expired) throw new UrlGoneError();

    this.recordClick(url.id);
    return url.originalUrl;
  }

  // Fire and forget: the visitor is never made to wait for, or fail because of, the counter.
  // The increment is one atomic UPDATE (click_count = click_count + 1), so parallel clicks do not lose counts.
  private recordClick(id: string): void {
    this.repo.increment({ id }, 'clickCount', 1).catch((error: unknown) => {
      logger.warn({ urlId: id, reason: error instanceof Error ? error.message : 'unknown' }, 'click count failed');
    });
  }
}