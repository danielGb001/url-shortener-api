import { DataSource } from 'typeorm';
import { RedisClient } from '../../cache/redis';
import { logger } from '../../logger';
import { CLICK_GROUP, CLICK_STREAM_KEY } from './click-stream';

const FLUSH_INTERVAL_MS = 1000;
const BATCH_SIZE = 500;
const CONSUMER = 'worker-1'; // fixed name: after a restart we re-read our own unacknowledged messages

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

interface StreamMessage {
  id: string;
  message: Record<string, string>;
}

interface Stat {
  urlId: string;
  day: string;
  browser: string;
  os: string;
  device: string;
  referrerHost: string;
  clicks: number;
}

// Every second: read up to 500 queued clicks, fold them into counts, write ONE batch to Postgres, acknowledge.
// Delivery is "at least once": if we crash after the database commit but before the acknowledgement,
// those clicks are counted twice. Fine for analytics, not for billing.
export class ClickWorker {
  private timer: NodeJS.Timeout | undefined;
  private stopped = false;
  private groupReady = false;
  private failing = false;

  constructor(
    private readonly redis: RedisClient,
    private readonly dataSource: DataSource,
  ) {}

  start(): void {
    this.schedule();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
  }

  private schedule(): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => void this.tick(), FLUSH_INTERVAL_MS);
  }

  private async tick(): Promise<void> {
    try {
      await this.ensureGroup();
      await this.drain();
      if (this.failing) logger.info('click worker recovered');
      this.failing = false;
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown';
      if (reason.includes('NOGROUP')) this.groupReady = false; // Redis lost its data: recreate the group
      if (!this.failing) logger.warn({ reason }, 'click worker cannot flush; clicks stay queued');
      this.failing = true;
    } finally {
      this.schedule();
    }
  }

  private async ensureGroup(): Promise<void> {
    if (this.groupReady) return;
    try {
      await this.redis.xGroupCreate(CLICK_STREAM_KEY, CLICK_GROUP, '0', { MKSTREAM: true });
    } catch (error) {
      if (!(error instanceof Error && error.message.includes('BUSYGROUP'))) throw error;
    }
    this.groupReady = true;
  }

  private async drain(): Promise<void> {
    for (;;) {
      // First anything we were given earlier but never acknowledged ("0"), then new messages (">").
      let batch = await this.read('0');
      if (batch.length === 0) batch = await this.read('>');
      if (batch.length === 0) return;
      await this.flush(batch);
      if (batch.length < BATCH_SIZE) return;
    }
  }

  private async read(id: string): Promise<StreamMessage[]> {
    const result = await this.redis.xReadGroup(
      CLICK_GROUP,
      CONSUMER,
      { key: CLICK_STREAM_KEY, id },
      { COUNT: BATCH_SIZE },
    );
    if (!result) return [];
    return result.flatMap((stream: { messages: StreamMessage[] }) => stream.messages);
  }

  private async flush(batch: StreamMessage[]): Promise<void> {
    const perLink = new Map<string, number>();
    const perKey = new Map<string, Stat>();
    let dropped = 0;

    for (const { message: m } of batch) {
      const urlId = m['u'] ?? '';
      const day = m['d'] ?? '';
      if (!UUID.test(urlId) || !DAY.test(day)) {
        dropped += 1; // malformed message: acknowledge and drop it so it can never block the queue
        continue;
      }
      const browser = (m['b'] ?? 'Other').slice(0, 20);
      const os = (m['o'] ?? 'Other').slice(0, 20);
      const device = (m['v'] ?? 'unknown').slice(0, 10);
      const referrerHost = (m['r'] ?? '').slice(0, 255);

      perLink.set(urlId, (perLink.get(urlId) ?? 0) + 1);
      const key = [urlId, day, browser, os, device, referrerHost].join('|');
      const existing = perKey.get(key);
      if (existing) existing.clicks += 1;
      else perKey.set(key, { urlId, day, browser, os, device, referrerHost, clicks: 1 });
    }

    if (perKey.size > 0) {
      const stats = [...perKey.values()];
      const links = [...perLink.entries()];
      await this.dataSource.transaction(async (manager) => {
        // One UPDATE for every link in the batch, no matter how many clicks each had.
        await manager.query(
          'UPDATE urls SET click_count = urls.click_count + c.n ' +
            'FROM unnest($1::uuid[], $2::int[]) AS c(id, n) WHERE urls.id = c.id',
          [links.map(([id]) => id), links.map(([, n]) => n)],
        );
        // One upsert for all breakdown rows. The JOIN skips links deleted since the click happened.
        await manager.query(
          'INSERT INTO click_stats (url_id, day, browser, os, device, referrer_host, clicks) ' +
            'SELECT c.url_id, c.day, c.browser, c.os, c.device, c.referrer_host, c.clicks ' +
            'FROM unnest($1::uuid[], $2::date[], $3::text[], $4::text[], $5::text[], $6::text[], $7::int[]) ' +
            'AS c(url_id, day, browser, os, device, referrer_host, clicks) ' +
            'JOIN urls ON urls.id = c.url_id ' +
            'ON CONFLICT (url_id, day, browser, os, device, referrer_host) ' +
            'DO UPDATE SET clicks = click_stats.clicks + EXCLUDED.clicks',
          [
            stats.map((s) => s.urlId),
            stats.map((s) => s.day),
            stats.map((s) => s.browser),
            stats.map((s) => s.os),
            stats.map((s) => s.device),
            stats.map((s) => s.referrerHost),
            stats.map((s) => s.clicks),
          ],
        );
      });
    }

    // Only after the database commit: acknowledge, then delete so the stream stays small.
    const ids = batch.map((entry) => entry.id);
    await this.redis.xAck(CLICK_STREAM_KEY, CLICK_GROUP, ids);
    await this.redis.xDel(CLICK_STREAM_KEY, ids);
    logger.info({ events: batch.length - dropped, links: perLink.size, rows: perKey.size, dropped }, 'click batch flushed');
  }
}
