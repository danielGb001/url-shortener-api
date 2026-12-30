import { Repository, SelectQueryBuilder } from 'typeorm';
import { AliasTakenError, QuotaExceededError, UrlNotFoundError } from '../../exceptions/app-errors';
import { isUniqueViolationOn } from '../../utils/pg-error';
import { createUrl } from './create-url';
import { assertPublicDestination } from './destination-check';
import { LinkCache } from './link-cache';
import { Url } from './url.entity';
import { CreateLinkBody, ListLinksQuery, UpdateLinkBody } from './urls.schemas';

export interface LinkDto {
  id: string;
  originalUrl: string;
  shortCode: string;
  shortUrl: string;
  isCustom: boolean;
  isActive: boolean;
  expiresAt: Date | null;
  clickCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export type PageMeta =
  | { page: number; limit: number; total: number; totalPages: number }
  | { limit: number; hasMore: boolean; nextCursor: string | null };

export interface LinkPage {
  items: LinkDto[];
  meta: PageMeta;
}

// Only these columns can be sorted on in offset mode. Never put user input into ORDER BY.
const SORT_COLUMNS = {
  createdAt: 'url.createdAt',
  clickCount: 'url.clickCount',
  expiresAt: 'url.expiresAt',
} as const;

const escapeLike = (value: string): string => value.replace(/[\\%_]/g, '\\$&');

const encodeCursor = (timestampText: string, id: string): string =>
  Buffer.from(JSON.stringify({ t: timestampText, i: id })).toString('base64url');

export class UrlsService {
  constructor(
    private readonly repo: Repository<Url>,
    private readonly generateCode: () => string,
    private readonly publicBaseUrl: string,
    private readonly cache: LinkCache,
    private readonly linkQuota: number,
  ) {}

  private toDto(url: Url): LinkDto {
    return {
      id: url.id,
      originalUrl: url.originalUrl,
      shortCode: url.shortCode,
      shortUrl: `${this.publicBaseUrl}/${url.shortCode}`,
      isCustom: url.isCustom,
      isActive: url.isActive,
      expiresAt: url.expiresAt,
      clickCount: Number(url.clickCount ?? 0),
      createdAt: url.createdAt,
      updatedAt: url.updatedAt,
    };
  }

  // The ownership check lives in ONE place: the query itself includes the owner.
  // Someone else's link and a link that does not exist look the same: 404.
  private async findOwned(userId: string, id: string): Promise<Url> {
    const url = await this.repo.findOneBy({ id, userId });
    if (!url) throw new UrlNotFoundError();
    return url;
  }

  async create(userId: string, input: CreateLinkBody): Promise<LinkDto> {
    await assertPublicDestination(input.originalUrl); // network call: do it before taking any lock

    const url = await this.repo.manager.transaction(async (manager) => {
      // One create at a time PER USER, so "count, then insert" cannot be raced. Released at commit.
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [userId]);
      const repo = manager.getRepository(Url);
      if ((await repo.countBy({ userId })) >= this.linkQuota) throw new QuotaExceededError(this.linkQuota);

      // Each save gets a savepoint: a duplicate code undoes only that attempt, not the whole transaction.
      const withSavepoints = {
        create: (data: Partial<Url>) => repo.create(data),
        save: (link: Url) => manager.transaction((inner) => inner.save(link)),
      } as unknown as Repository<Url>;

      return createUrl(
        withSavepoints,
        {
          userId,
          originalUrl: input.originalUrl,
          customAlias: input.customAlias,
          expiresAt: input.expiresAt,
        },
        this.generateCode,
      );
    });
    // A "missing" answer may be cached for this code: forget it, the code exists now.
    await this.cache.invalidate(url.shortCode);
    return this.toDto(url);
  }

  // Owner scope + status filter + search: shared by both pagination modes.
  private filtered(userId: string, query: ListLinksQuery): SelectQueryBuilder<Url> {
    const now = new Date();
    const qb = this.repo.createQueryBuilder('url').where('url.userId = :userId', { userId });

    if (query.status === 'active') {
      qb.andWhere('url.isActive = true').andWhere(
        '(url.expiresAt IS NULL OR url.expiresAt > :now)',
        { now },
      );
    } else if (query.status === 'inactive') {
      qb.andWhere('url.isActive = false');
    } else if (query.status === 'expired') {
      qb.andWhere('url.expiresAt IS NOT NULL').andWhere('url.expiresAt <= :now', { now });
    }

    if (query.q) {
      qb.andWhere('(url.shortCode ILIKE :q OR url.originalUrl ILIKE :q)', {
        q: `%${escapeLike(query.q)}%`,
      });
    }
    return qb;
  }

  async list(userId: string, query: ListLinksQuery): Promise<LinkPage> {
    return query.cursor || query.paginate === 'cursor'
      ? this.listByCursor(userId, query)
      : this.listByOffset(userId, query);
  }

  private async listByOffset(userId: string, query: ListLinksQuery): Promise<LinkPage> {
    const [rows, total] = await this.filtered(userId, query)
      .orderBy(SORT_COLUMNS[query.sortBy], query.order === 'asc' ? 'ASC' : 'DESC', 'NULLS LAST')
      .addOrderBy('url.id', 'ASC')
      .skip((query.page - 1) * query.limit)
      .take(query.limit)
      .getManyAndCount();

    return {
      items: rows.map((row) => this.toDto(row)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  // Keyset pagination: "the rows after this one", found through the index, never by skipping rows.
  private async listByCursor(userId: string, query: ListLinksQuery): Promise<LinkPage> {
    const direction = query.order === 'asc' ? 'ASC' : 'DESC';
    const comparison = query.order === 'asc' ? '>' : '<';
    const qb = this.filtered(userId, query);

    if (query.cursor) {
      // Row comparison (created_at, id): the id breaks ties between equal timestamps.
      // The timestamp comes back as text with full microsecond precision, in UTC.
      qb.andWhere(
        `(url.createdAt, url.id) ${comparison} (CAST(:cursorTs AS timestamptz), CAST(:cursorId AS uuid))`,
        { cursorTs: `${query.cursor.t}+00`, cursorId: query.cursor.i },
      );
    }

    const { entities, raw } = await qb
      // A JS Date keeps only milliseconds, so also ask Postgres for the exact timestamp as text.
      .addSelect(`(url.createdAt AT TIME ZONE 'UTC')::text`, 'created_at_us')
      .orderBy('url.createdAt', direction)
      .addOrderBy('url.id', direction)
      .limit(query.limit + 1) // one extra row tells us whether another page exists
      .getRawAndEntities();

    const hasMore = entities.length > query.limit;
    const items = entities.slice(0, query.limit);
    const last = items[items.length - 1];

    let nextCursor: string | null = null;
    if (hasMore && last) {
      const exact = (raw[items.length - 1] as { created_at_us: string }).created_at_us;
      nextCursor = encodeCursor(exact, last.id);
    }

    return {
      items: items.map((row) => this.toDto(row)),
      meta: { limit: query.limit, hasMore, nextCursor },
    };
  }

  async get(userId: string, id: string): Promise<LinkDto> {
    return this.toDto(await this.findOwned(userId, id));
  }

  async update(userId: string, id: string, input: UpdateLinkBody): Promise<LinkDto> {
    const url = await this.findOwned(userId, id);
    const previousCode = url.shortCode;

    if (input.originalUrl !== undefined) await assertPublicDestination(input.originalUrl);
    if (input.originalUrl !== undefined) url.originalUrl = input.originalUrl;
    if (input.customAlias !== undefined) {
      url.shortCode = input.customAlias;
      url.isCustom = true;
    }
    if (input.expiresAt !== undefined) url.expiresAt = input.expiresAt;
    if (input.isActive !== undefined) url.isActive = input.isActive;

    let saved: Url;
    try {
      saved = await this.repo.save(url);
    } catch (error) {
      if (isUniqueViolationOn(error, 'short_code')) {
        throw new AliasTakenError(input.customAlias ?? url.shortCode);
      }
      throw error;
    }

    // Invalidate AFTER the database change is saved, for the old code and, if renamed, the new one.
    await this.cache.invalidate(previousCode);
    if (saved.shortCode !== previousCode) await this.cache.invalidate(saved.shortCode);
    return this.toDto(saved);
  }

  async remove(userId: string, id: string): Promise<void> {
    const url = await this.findOwned(userId, id);
    const result = await this.repo.delete({ id, userId });
    if (!result.affected) throw new UrlNotFoundError();
    await this.cache.invalidate(url.shortCode);
  }
}
