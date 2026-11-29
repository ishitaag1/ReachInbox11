import { Redis } from 'ioredis';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { HOUR_MS, HourlyRateLimiter, nextWindowTimestamp, planSchedule, windowOf, windowStart } from './rateLimiter.js';

describe('planSchedule', () => {
  const start = Date.UTC(2026, 0, 1, 10, 0, 0);

  it('spaces emails by the requested delay', () => {
    expect(planSchedule(3, start, 2000, 100)).toEqual([start, start + 2000, start + 4000]);
  });

  it('never plans more than hourlyLimit emails into one hour window', () => {
    const times = planSchedule(5, start, 1000, 2);
    const perWindow = new Map<number, number>();
    for (const t of times) perWindow.set(windowOf(t), (perWindow.get(windowOf(t)) ?? 0) + 1);
    expect([...perWindow.values()].every((n) => n <= 2)).toBe(true);
    expect(times[2]).toBe(start + HOUR_MS); // 3rd email rolls into the next hour
    expect(times).toEqual([...times].sort((a, b) => a - b)); // order preserved
  });

  it('handles 1000+ emails scheduled at the same time', () => {
    const times = planSchedule(1200, start, 0, 200);
    expect(times).toHaveLength(1200);
    expect(times.at(-1)).toBe(start + 5 * HOUR_MS);
  });
});

describe('nextWindowTimestamp', () => {
  it('lands in the next window and keeps relative order', () => {
    const now = Date.UTC(2026, 0, 1, 10, 30);
    const a = nextWindowTimestamp(now, now - 5000);
    const b = nextWindowTimestamp(now, now - 1000);
    expect(windowOf(a)).toBe(windowOf(now) + 1);
    expect(a).toBeLessThan(b);
    expect(a - windowStart(windowOf(now) + 1)).toBeLessThan(60_000);
  });
});

const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
const redis = new Redis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 1 });
const available = await redis
  .connect()
  .then(() => true)
  .catch(() => false);

describe.skipIf(!available)('HourlyRateLimiter (needs Redis)', () => {
  const limiter = new HourlyRateLimiter(redis);
  const sender = `test-${Math.random().toString(36).slice(2)}`;
  beforeEach(async () => {
    const keys = await redis.keys(`rl:*${sender}*`);
    if (keys.length) await redis.del(...keys);
  });
  afterAll(async () => {
    await redis.quit();
  });

  it('allows exactly `limit` concurrent reservations, even when raced', async () => {
    const results = await Promise.all(Array.from({ length: 50 }, () => limiter.reserve(sender, 10)));
    expect(results.filter((r) => r.ok)).toHaveLength(10);
    expect(await limiter.usage(sender)).toBe(10);
  });

  it('release frees a slot', async () => {
    const r = await limiter.reserve(sender, 1);
    expect(r.ok).toBe(true);
    expect((await limiter.reserve(sender, 1)).ok).toBe(false);
    await limiter.release(sender, r.window);
    expect((await limiter.reserve(sender, 1)).ok).toBe(true);
  });

  it('notifies only once per window', async () => {
    const w = windowOf(Date.now());
    const flags = await Promise.all(Array.from({ length: 5 }, () => limiter.markLimitNotified(sender, w)));
    expect(flags.filter(Boolean)).toHaveLength(1);
  });
});
