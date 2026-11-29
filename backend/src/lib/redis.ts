import { Redis } from 'ioredis';
import { env } from '../config/env.js';

/**
 * BullMQ requires `maxRetriesPerRequest: null` on its connections so blocking
 * commands are never aborted. We share one connection for queues/our own
 * commands; Workers duplicate it internally for their blocking connection.
 */
export function createRedis(): Redis {
  return new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
}

export const redis = createRedis();
