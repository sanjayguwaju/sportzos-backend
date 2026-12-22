import Redis from "ioredis";
import { env } from "./env";
import logger from "./logger";

export const redis = env.REDIS_URL
  ? new Redis(env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 2 })
  : new Redis({
      host: env.REDIS_HOST,
      port: env.REDIS_PORT,
      lazyConnect: true,
      maxRetriesPerRequest: 2,
      retryStrategy: (times) => (times > 5 ? null : Math.min(times * 200, 2000)),
    });

redis.on("connect", () => logger.info("Connected to Redis"));
redis.on("error", (err) => logger.warn(`Redis error (non-fatal): ${err.message}`));

export async function getCache<T>(key: string): Promise<T | null> {
  if (redis.status !== "ready") return null;
  try {
    const val = await redis.get(key);
    return val ? (JSON.parse(val) as T) : null;
  } catch {
    return null;
  }
}

export async function setCache(key: string, value: unknown, ttlSeconds = 60): Promise<void> {
  if (redis.status !== "ready") return;
  try {
    await redis.set(key, JSON.stringify(value), "EX", ttlSeconds);
  } catch {
    // Non-blocking cache failure
  }
}

export async function delCacheByPrefix(prefix: string): Promise<void> {
  if (redis.status !== "ready") return;
  try {
    const keys = await redis.keys(`${prefix}*`);
    if (keys.length) await redis.del(...keys);
  } catch {
    // Non-blocking cache failure
  }
}

export async function acquireSlotLock(lockKey: string, ttlSeconds = 10): Promise<boolean> {
  if (redis.status !== "ready") return true; // Graceful fallback if Redis is down
  try {
    const result = await redis.set(lockKey, "1", "EX", ttlSeconds, "NX");
    return result === "OK";
  } catch {
    return true;
  }
}

export async function releaseSlotLock(lockKey: string): Promise<void> {
  if (redis.status !== "ready") return;
  try {
    await redis.del(lockKey);
  } catch {
    // Non-blocking
  }
}
