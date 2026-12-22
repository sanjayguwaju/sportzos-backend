import Redis from "ioredis";
import { env } from "./env";
import logger from "./logger";

function createRedisClient(name: string) {
  const client = env.REDIS_URL
    ? new Redis(env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 2 })
    : new Redis({
        host: env.REDIS_HOST,
        port: env.REDIS_PORT,
        lazyConnect: true,
        maxRetriesPerRequest: 2,
        retryStrategy: (times) => (times > 5 ? null : Math.min(times * 200, 2000)),
      });

  client.on("connect", () => logger.info(`Connected to Redis (${name})`));
  client.on("error", (err) => logger.warn(`Redis (${name}) error (non-fatal): ${err.message}`));
  return client;
}

export const redis = createRedisClient("main");
export const redisPub = createRedisClient("pub");
export const redisSub = createRedisClient("sub");

export const REDIS_CHANNELS = {
  NOTIFICATIONS: "sportzos:notifications",
  SLOTS: "sportzos:slots",
} as const;

export async function connectRedisClients(): Promise<void> {
  await Promise.all([
    redis.connect().catch(() => {}),
    redisPub.connect().catch(() => {}),
    redisSub.connect().catch(() => {}),
  ]);
}

export async function quitRedisClients(): Promise<void> {
  await Promise.all([
    redis.quit().catch(() => {}),
    redisPub.quit().catch(() => {}),
    redisSub.quit().catch(() => {}),
  ]);
}

export async function publishEvent(channel: string, payload: unknown): Promise<boolean> {
  if (redisPub.status !== "ready") return false;
  try {
    await redisPub.publish(channel, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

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

// ─── Slot Hold & Distributed Lock Helpers ─────────────────────────────────────
export function buildSlotHoldKey(venueId: string, resourceName: string, date: string, startTime: string) {
  return `hold:slot:${venueId}:${resourceName}:${date}:${startTime}`;
}

export async function setSlotHold(
  venueId: string,
  resourceName: string,
  date: string,
  startTime: string,
  bookingId: string,
  ttlSeconds = 600
): Promise<void> {
  if (redis.status !== "ready") return;
  try {
    await redis.set(buildSlotHoldKey(venueId, resourceName, date, startTime), bookingId, "EX", ttlSeconds);
  } catch {
    // Non-blocking
  }
}

export async function hasActiveSlotHold(
  venueId: string,
  resourceName: string,
  date: string,
  startTime: string
): Promise<boolean> {
  if (redis.status !== "ready") return false;
  try {
    const val = await redis.get(buildSlotHoldKey(venueId, resourceName, date, startTime));
    return Boolean(val);
  } catch {
    return false;
  }
}

export async function clearSlotHold(
  venueId: string,
  resourceName: string,
  date: string,
  startTime: string
): Promise<void> {
  if (redis.status !== "ready") return;
  try {
    await redis.del(buildSlotHoldKey(venueId, resourceName, date, startTime));
  } catch {
    // Non-blocking
  }
}

export async function acquireSlotLock(lockKey: string, ttlSeconds = 10): Promise<boolean> {
  if (redis.status !== "ready") return true;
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
