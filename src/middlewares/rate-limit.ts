import { createHash } from 'node:crypto';
import { RequestHandler } from 'express';
import { RedisClient } from '../cache/redis';
import { RateLimitedError } from '../exceptions/app-errors';

export type RateLimiter = (name: string, max: number, windowSeconds: number) => RequestHandler;

// Fixed window: one counter per (route, client) that expires with the window.
export function createRateLimiter(redis: RedisClient): RateLimiter {
  return (name, max, windowSeconds) => async (req, res, next) => {
    // Hashed so no readable IP address sits in Redis; the key expires with the window.
    const client = createHash('sha256').update(req.ip ?? 'unknown').digest('hex').slice(0, 32);
    const key = `rl:v1:${name}:${client}`;
    let count: number;
    let ttl: number;
    try {
      const reply = await redis.multi().incr(key).expire(key, windowSeconds, 'NX').ttl(key).exec();
      count = Number(reply[0]);
      ttl = Number(reply[2]);
    } catch {
      next(); // Redis is down: let the request through ("fail open")
      return;
    }
    if (count > max) {
      res.set('Retry-After', String(Math.max(ttl, 1)));
      throw new RateLimitedError();
    }
    next();
  };
}
