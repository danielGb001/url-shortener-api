import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Request, Response } from 'express';
import { RedisClient } from '../src/cache/redis';
import { createRateLimiter } from '../src/middlewares/rate-limit';

// A fake Redis: counts in a Map, and only has the calls the limiter uses.
function fakeRedis(broken = false) {
  const counts = new Map<string, number>();
  return {
    multi() {
      let key = '';
      const chain = {
        incr: (k: string) => ((key = k), chain),
        expire: () => chain,
        ttl: () => chain,
        exec: async () => {
          if (broken) throw new Error('Redis is down');
          counts.set(key, (counts.get(key) ?? 0) + 1);
          return [counts.get(key), 1, 60];
        },
      };
      return chain;
    },
  } as unknown as RedisClient;
}

// Sends one pretend request through the limiter and reports what happened.
async function hit(limiter: ReturnType<ReturnType<typeof createRateLimiter>>, ip: string) {
  const headers: Record<string, string> = {};
  const res = { set: (name: string, value: string) => void (headers[name] = value) };
  let passed = false;
  try {
    await limiter({ ip } as Request, res as unknown as Response, () => void (passed = true));
  } catch (error) {
    return { passed, headers, code: (error as { code: string }).code };
  }
  return { passed, headers, code: undefined };
}

test('allows up to the limit, then blocks with Retry-After', async () => {
  const limiter = createRateLimiter(fakeRedis())('t', 2, 60);
  assert.equal((await hit(limiter, '1.1.1.1')).passed, true);
  assert.equal((await hit(limiter, '1.1.1.1')).passed, true);
  const third = await hit(limiter, '1.1.1.1');
  assert.equal(third.passed, false);
  assert.equal(third.code, 'RATE_LIMITED');
  assert.equal(third.headers['Retry-After'], '60');
});

test('counts each client separately', async () => {
  const limiter = createRateLimiter(fakeRedis())('t', 1, 60);
  await hit(limiter, '1.1.1.1');
  assert.equal((await hit(limiter, '2.2.2.2')).passed, true);
});

test('lets requests through when Redis is down (fail open)', async () => {
  const limiter = createRateLimiter(fakeRedis(true))('t', 1, 60);
  assert.equal((await hit(limiter, '1.1.1.1')).passed, true);
  assert.equal((await hit(limiter, '1.1.1.1')).passed, true);
});
