import type { Redis } from 'ioredis';

export const HOUR_MS = 3_600_000;

/** Clock-aligned hour window, e.g. 14:00:00.000–14:59:59.999 → floor(ts / 1h). */
export const windowOf = (ts: number) => Math.floor(ts / HOUR_MS);
export const windowStart = (win: number) => win * HOUR_MS;

/**
 * Atomic "check and reserve one slot" for a sender in the current hour window.
 * Runs as a Lua script, so it is race-free across any number of worker
 * processes / machines sharing the same Redis. Returns the new count, or -1 if
 * the limit is already reached (no slot reserved).
 */
const RESERVE_LUA = `
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
if current >= tonumber(ARGV[1]) then
  return -1
end
current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[2])
end
return current
`;

const RELEASE_LUA = `
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
if current > 0 then
  return redis.call('DECR', KEYS[1])
end
return 0
`;

export const counterKey = (senderId: string, win: number) => `rl:sender:${senderId}:${win}`;

export class HourlyRateLimiter {
  constructor(private readonly redis: Redis) {}

  /** Try to take a send slot for `senderId` in the hour containing `now`. */
  async reserve(senderId: string, limit: number, now = Date.now()): Promise<{ ok: boolean; count: number; window: number }> {
    const win = windowOf(now);
    // Expire a little after the window closes so the key cleans itself up.
    const ttl = windowStart(win + 1) - now + 60_000;
    const res = (await this.redis.eval(RESERVE_LUA, 1, counterKey(senderId, win), String(limit), String(ttl))) as number;
    return { ok: res !== -1, count: res === -1 ? limit : res, window: win };
  }

  /** Give a slot back (used when the SMTP send itself fails and will be retried). */
  async release(senderId: string, win: number): Promise<void> {
    await this.redis.eval(RELEASE_LUA, 1, counterKey(senderId, win));
  }

  async usage(senderId: string, now = Date.now()): Promise<number> {
    return Number((await this.redis.get(counterKey(senderId, windowOf(now)))) ?? 0);
  }

  /** Returns true exactly once per sender per window: used to fire one Slack alert per limit hit. */
  async markLimitNotified(senderId: string, win: number): Promise<boolean> {
    const res = await this.redis.set(`rl:notified:${senderId}:${win}`, '1', 'PX', HOUR_MS + 60_000, 'NX');
    return res === 'OK';
  }
}

/**
 * Where should a job that hit the hourly cap go? Into the next window, keeping
 * the original relative order: the offset inside the next window is derived
 * from the original scheduled time, squeezed into the first minute, so earlier
 * emails still come out first. The global send-gap limiter then spaces them out.
 */
export function nextWindowTimestamp(now: number, originalScheduledAt: number): number {
  const nextStart = windowStart(windowOf(now) + 1);
  const orderOffset = Math.floor(((originalScheduledAt % HOUR_MS) + HOUR_MS) % HOUR_MS / 60); // 0..59_999 ms
  return nextStart + orderOffset;
}

/**
 * Up-front planning of send times for a batch, so the UI can show realistic
 * scheduled times: email i goes at start + i*delay, but never more than
 * `hourlyLimit` emails are planned into the same hour from this batch.
 * (The Redis limiter is still the real enforcement at send time, across batches.)
 */
export function planSchedule(count: number, startAt: number, delayMs: number, hourlyLimit: number): number[] {
  const times: number[] = [];
  const perWindow = new Map<number, number>();
  let cursor = startAt;
  for (let i = 0; i < count; i++) {
    let t = i === 0 ? startAt : cursor + delayMs;
    let win = windowOf(t);
    while ((perWindow.get(win) ?? 0) >= hourlyLimit) {
      win += 1;
      t = Math.max(t, windowStart(win));
    }
    perWindow.set(win, (perWindow.get(win) ?? 0) + 1);
    times.push(t);
    cursor = t;
  }
  return times;
}
