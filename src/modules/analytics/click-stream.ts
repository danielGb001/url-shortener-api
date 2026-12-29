import { RedisClient } from '../../cache/redis';
import { logger } from '../../logger';
import { ClickEvent } from './click-event';

export const CLICK_STREAM_KEY = 'clicks:v1';
export const CLICK_GROUP = 'click-workers';
const MAX_STREAM_LENGTH = 100_000; // memory cap: if the worker is down for very long, the oldest events are dropped

export interface ClickSink {
  // Returns true if the event was queued. Never throws.
  publish(event: ClickEvent): Promise<boolean>;
}

export class RedisClickStream implements ClickSink {
  constructor(private readonly client: RedisClient) {}

  async publish(event: ClickEvent): Promise<boolean> {
    try {
      await this.client.xAdd(
        CLICK_STREAM_KEY,
        '*',
        { u: event.urlId, d: event.day, b: event.browser, o: event.os, v: event.device, r: event.referrerHost },
        { TRIM: { strategy: 'MAXLEN', strategyModifier: '~', threshold: MAX_STREAM_LENGTH } },
      );
      return true;
    } catch (error) {
      logger.debug({ reason: error instanceof Error ? error.message : 'unknown' }, 'click publish failed');
      return false;
    }
  }
}
