import { Redis } from "@upstash/redis";

export type SetOptions = { nx?: boolean; /** Expire after this many seconds. */ ex?: number };

/** The tiny key-value surface the app needs. Values are JSON. */
export interface Store {
  get<T>(key: string): Promise<T | null>;
  /** Returns false if `nx` is set and the key already exists. */
  set(key: string, value: unknown, opts?: SetOptions): Promise<boolean>;
  del(...keys: string[]): Promise<void>;
  /** Adds one to a counter and returns it. A new counter expires after `ttlSeconds`. */
  incr(key: string, ttlSeconds: number): Promise<number>;
}

class RedisStore implements Store {
  constructor(private redis: Redis) {}
  async get<T>(key: string) {
    return (await this.redis.get<T>(key)) ?? null;
  }
  async set(key: string, value: unknown, opts?: SetOptions) {
    const o: Record<string, unknown> = {};
    if (opts?.nx) o.nx = true;
    if (opts?.ex) o.ex = opts.ex;
    const res = await this.redis.set(key, value, o as Parameters<Redis["set"]>[2]);
    return res === "OK";
  }
  async del(...keys: string[]) {
    if (keys.length) await this.redis.del(...keys);
  }
  async incr(key: string, ttlSeconds: number) {
    const n = await this.redis.incr(key);
    if (n === 1) await this.redis.expire(key, ttlSeconds);
    return n;
  }
}

/** In-memory store for tests and for running locally without Redis. Ignores expiry. */
export class MemoryStore implements Store {
  data = new Map<string, string>();
  async get<T>(key: string) {
    const v = this.data.get(key);
    return v === undefined ? null : (JSON.parse(v) as T);
  }
  async set(key: string, value: unknown, opts?: SetOptions) {
    if (opts?.nx && this.data.has(key)) return false;
    this.data.set(key, JSON.stringify(value));
    return true;
  }
  async del(...keys: string[]) {
    for (const k of keys) this.data.delete(k);
  }
  async incr(key: string) {
    const n = Number(this.data.get(key) ?? "0") + 1;
    this.data.set(key, String(n));
    return n;
  }
}

const g = globalThis as unknown as { __cringleStore?: Store; __warnedMemory?: boolean };

export function hasRedisEnv(): boolean {
  return Boolean(
    (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) ||
      (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN),
  );
}

export function getStore(): Store {
  if (g.__cringleStore) return g.__cringleStore;
  if (hasRedisEnv()) {
    g.__cringleStore = new RedisStore(Redis.fromEnv());
  } else {
    if (process.env.VERCEL) {
      throw new Error("Redis is not configured. Connect Upstash Redis to this Vercel project.");
    }
    if (!g.__warnedMemory) {
      console.warn("[cringle] No Redis env vars found. Using an in-memory store; data is lost on restart.");
      g.__warnedMemory = true;
    }
    g.__cringleStore = new MemoryStore();
  }
  return g.__cringleStore;
}

/** Tests only. */
export function setStoreForTests(store: Store | undefined) {
  g.__cringleStore = store;
}
