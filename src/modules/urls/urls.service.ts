import { Repository } from 'typeorm';
import { AliasTakenError, UrlNotFoundError } from '../../exceptions/app-errors';
import { isUniqueViolationOn } from '../../utils/pg-error';
import { createUrl } from './create-url';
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

export interface LinkPage {
  items: LinkDto[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

// Only these columns can be sorted on. Never put user input into ORDER BY.
const SORT_COLUMNS = {
  createdAt: 'url.createdAt',
  clickCount: 'url.clickCount',
  expiresAt: 'url.expiresAt',
} as const;

const escapeLike = (value: string): string => value.replace(/[\\%_]/g, '\\$&');

export class UrlsService {
  constructor(
    private readonly repo: Repository<Url>,
    private readonly generateCode: () => string,
    private readonly publicBaseUrl: string,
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
    const url = await createUrl(
      this.repo,
      {
        userId,
        originalUrl: input.originalUrl,
        customAlias: input.customAlias,
        expiresAt: input.expiresAt,
      },
      this.generateCode,
    );
    return this.toDto(url);
  }

  async list(userId: string, query: ListLinksQuery): Promise<LinkPage> {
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

    const [rows, total] = await qb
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

  async get(userId: string, id: string): Promise<LinkDto> {
    return this.toDto(await this.findOwned(userId, id));
  }

  async update(userId: string, id: string, input: UpdateLinkBody): Promise<LinkDto> {
    const url = await this.findOwned(userId, id);

    if (input.originalUrl !== undefined) url.originalUrl = input.originalUrl;
    if (input.customAlias !== undefined) {
      url.shortCode = input.customAlias;
      url.isCustom = true;
    }
    if (input.expiresAt !== undefined) url.expiresAt = input.expiresAt;
    if (input.isActive !== undefined) url.isActive = input.isActive;

    try {
      return this.toDto(await this.repo.save(url));
    } catch (error) {
      if (isUniqueViolationOn(error, 'short_code')) {
        throw new AliasTakenError(input.customAlias ?? url.shortCode);
      }
      throw error;
    }
  }

  async remove(userId: string, id: string): Promise<void> {
    const result = await this.repo.delete({ id, userId });
    if (!result.affected) throw new UrlNotFoundError();
  }
}
