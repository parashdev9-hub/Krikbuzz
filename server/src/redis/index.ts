import { Redis } from 'ioredis';
import { config } from '../config.js';

export const redisPub = new Redis(config.REDIS_URL, {
  maxRetriesPerRequest: null,
});

export const redisSub = new Redis(config.REDIS_URL, {
  maxRetriesPerRequest: null,
});

export const redisClient = new Redis(config.REDIS_URL, {
  maxRetriesPerRequest: null,
});

export const matchChannel = (matchId: string) => `krikbuzz:match:${matchId}`;

export async function publishMatchEvent(matchId: string, payload: unknown): Promise<void> {
  await redisPub.publish(matchChannel(matchId), JSON.stringify(payload));
}

/**
 * Atomic Sliding-Window Rate Limiter via Redis Sorted Set
 * Enforces max 5 messages per 10 seconds per user.
 */
export async function checkChatRateLimit(
  userId: number,
  maxRequests = 5,
  windowMs = 10_000
): Promise<{ allowed: boolean; retryAfterMs: number }> {
  const key = `ratelimit:chat:${userId}`;
  const now = Date.now();
  const windowStart = now - windowMs;

  const luaScript = `
    redis.call('ZREMRANGEBYSCORE', KEYS[1], 0, ARGV[1])
    local count = redis.call('ZCARD', KEYS[1])
    if count < tonumber(ARGV[2]) then
      redis.call('ZADD', KEYS[1], ARGV[3], ARGV[3] .. '-' .. math.random(1000000))
      redis.call('PEXPIRE', KEYS[1], ARGV[4])
      return {1, 0}
    else
      local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
      local retryAfter = 0
      if oldest[2] then
        retryAfter = tonumber(oldest[2]) + tonumber(ARGV[4]) - tonumber(ARGV[3])
      end
      return {0, retryAfter}
    end
  `;

  const result = (await redisClient.eval(
    luaScript,
    1,
    key,
    windowStart.toString(),
    maxRequests.toString(),
    now.toString(),
    windowMs.toString()
  )) as [number, number];

  return {
    allowed: result[0] === 1,
    retryAfterMs: Math.max(0, result[1]),
  };
}