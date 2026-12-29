import { DataSource, Repository } from 'typeorm';
import { UrlNotFoundError } from '../../exceptions/app-errors';
import { Url } from '../urls/url.entity';

export interface Bucket {
  key: string;
  clicks: number;
}

export interface LinkStats {
  totalClicks: number;
  days: number;
  byDay: { day: string; clicks: number }[];
  browsers: Bucket[];
  os: Bucket[];
  devices: Bucket[];
  referrers: Bucket[];
}

type Dimension = 'browser' | 'os' | 'device' | 'referrer_host';

// "the last N days, including today (UTC)"
const WINDOW = "day > (now() AT TIME ZONE 'UTC')::date - $2::int";

export class AnalyticsService {
  constructor(
    private readonly urls: Repository<Url>,
    private readonly dataSource: DataSource,
  ) {}

  async forLink(userId: string, id: string, days: number): Promise<LinkStats> {
    // Same rule as everywhere: the owner is part of the query, so someone else's link is a plain 404.
    const url = await this.urls.findOne({ where: { id, userId }, select: { id: true, clickCount: true } });
    if (!url) throw new UrlNotFoundError();

    const byDay = await this.dataSource.query(
      `SELECT day::text AS key, SUM(clicks)::text AS clicks FROM click_stats WHERE url_id = $1 AND ${WINDOW} GROUP BY day ORDER BY day`,
      [id, days],
    );
    const [browsers, os, devices, referrers] = await Promise.all([
      this.breakdown('browser', id, days),
      this.breakdown('os', id, days),
      this.breakdown('device', id, days),
      this.breakdown('referrer_host', id, days),
    ]);

    return {
      totalClicks: Number(url.clickCount ?? 0),
      days,
      byDay: (byDay as { key: string; clicks: string }[]).map((r) => ({ day: r.key, clicks: Number(r.clicks) })),
      browsers,
      os,
      devices,
      referrers: referrers.map((b) => (b.key === '' ? { ...b, key: '(direct)' } : b)),
    };
  }

  // `dimension` comes from a closed list in this file, never from the request: safe to put in the SQL text.
  private async breakdown(dimension: Dimension, id: string, days: number): Promise<Bucket[]> {
    const rows = (await this.dataSource.query(
      `SELECT ${dimension} AS key, SUM(clicks)::text AS clicks FROM click_stats ` +
        `WHERE url_id = $1 AND ${WINDOW} GROUP BY ${dimension} ORDER BY SUM(clicks) DESC, ${dimension} LIMIT 10`,
      [id, days],
    )) as { key: string; clicks: string }[];
    return rows.map((r) => ({ key: r.key, clicks: Number(r.clicks) }));
  }
}
