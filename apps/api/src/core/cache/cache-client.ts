import { Redis } from 'ioredis';
import { env } from '../env.js';
import { logger } from '../logger.js';

export interface WindowIncrementResult {
  count: number;
  ttlSeconds: number;
}

export interface CacheClient {
  readonly driver: 'redis' | 'memory';
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<void>;
  ttl(key: string): Promise<number>;
  incr(key: string): Promise<number>;
  incrWithTtl(key: string, ttlSeconds: number): Promise<number>;
  incrWithWindow(key: string, windowSeconds: number): Promise<WindowIncrementResult>;
  ping(): Promise<boolean>;
  close(): Promise<void>;
}

const MAX_MEMORY_CACHE_KEYS = 50_000;
const SWEEP_INTERVAL_MS = 60_000;

class MemoryCacheClient implements CacheClient {
  public readonly driver = 'memory' as const;
  private readonly store = new Map<string, { value: string; expiresAt: number | null }>();
  private lastSweepAt = Date.now();

  private sweepExpired(now: number): void {
    for (const [k, entry] of this.store.entries()) {
      if (entry.expiresAt !== null && now > entry.expiresAt) {
        this.store.delete(k);
      }
    }
    this.lastSweepAt = now;
  }

  private ensureCapacity(now: number): void {
    if (now - this.lastSweepAt >= SWEEP_INTERVAL_MS || this.store.size >= MAX_MEMORY_CACHE_KEYS) {
      this.sweepExpired(now);
    }
    if (this.store.size >= MAX_MEMORY_CACHE_KEYS) {
      // Evict oldest ~10% of keys to defend against memory exhaustion DDoS
      const toEvict = Math.max(1, Math.floor(MAX_MEMORY_CACHE_KEYS * 0.1));
      let evicted = 0;
      for (const k of this.store.keys()) {
        this.store.delete(k);
        evicted += 1;
        if (evicted >= toEvict) break;
      }
    }
  }

  async get(key: string): Promise<string | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    const now = Date.now();
    this.ensureCapacity(now);
    const expiresAt = ttlSeconds && ttlSeconds > 0 ? now + ttlSeconds * 1000 : null;
    this.store.set(key, { value, expiresAt });
  }

  async del(key: string): Promise<void> {
    this.store.delete(key);
  }

  async ttl(key: string): Promise<number> {
    const entry = this.store.get(key);
    if (!entry) return -2;
    if (entry.expiresAt === null) return -1;
    const remainingMs = entry.expiresAt - Date.now();
    if (remainingMs <= 0) {
      this.store.delete(key);
      return -2;
    }
    return Math.ceil(remainingMs / 1000);
  }

  async incr(key: string): Promise<number> {
    const current = Number((await this.get(key)) ?? '0');
    const next = Number.isFinite(current) ? current + 1 : 1;
    await this.set(key, String(next));
    return next;
  }

  async incrWithTtl(key: string, ttlSeconds: number): Promise<number> {
    const res = await this.incrWithWindow(key, ttlSeconds);
    return res.count;
  }

  async incrWithWindow(key: string, windowSeconds: number): Promise<WindowIncrementResult> {
    const now = Date.now();
    const existing = this.store.get(key);
    if (!existing || (existing.expiresAt !== null && now > existing.expiresAt)) {
      this.ensureCapacity(now);
      const expiresAt = now + windowSeconds * 1000;
      this.store.set(key, { value: '1', expiresAt });
      return { count: 1, ttlSeconds: windowSeconds };
    }

    const next = (Number(existing.value) || 0) + 1;
    this.store.set(key, { value: String(next), expiresAt: existing.expiresAt });
    const remainingSeconds =
      existing.expiresAt === null
        ? windowSeconds
        : Math.max(1, Math.ceil((existing.expiresAt - now) / 1000));
    return { count: next, ttlSeconds: remainingSeconds };
  }

  async ping(): Promise<boolean> {
    return true;
  }

  async close(): Promise<void> {
    this.store.clear();
  }
}

class RedisCacheClient implements CacheClient {
  public readonly driver = 'redis' as const;
  private readonly client: Redis;
  private readonly fallback = new MemoryCacheClient();

  constructor(url: string) {
    this.client = new Redis(url, {
      maxRetriesPerRequest: 2,
      enableReadyCheck: true,
    });
    this.client.on('error', (err) => {
      logger.error({ err }, 'Redis/Valkey cache connection error');
    });
  }

  async get(key: string): Promise<string | null> {
    try {
      return await this.client.get(key);
    } catch {
      return this.fallback.get(key);
    }
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    try {
      if (ttlSeconds && ttlSeconds > 0) {
        await this.client.set(key, value, 'EX', ttlSeconds);
      } else {
        await this.client.set(key, value);
      }
    } catch {
      await this.fallback.set(key, value, ttlSeconds);
    }
  }

  async del(key: string): Promise<void> {
    try {
      await this.client.del(key);
    } catch {
      await this.fallback.del(key);
    }
  }

  async ttl(key: string): Promise<number> {
    try {
      return await this.client.ttl(key);
    } catch {
      return this.fallback.ttl(key);
    }
  }

  async incr(key: string): Promise<number> {
    try {
      return await this.client.incr(key);
    } catch {
      return this.fallback.incr(key);
    }
  }

  async incrWithTtl(key: string, ttlSeconds: number): Promise<number> {
    const res = await this.incrWithWindow(key, ttlSeconds);
    return res.count;
  }

  async incrWithWindow(key: string, windowSeconds: number): Promise<WindowIncrementResult> {
    try {
      const count = await this.client.incr(key);
      if (count === 1) {
        await this.client.expire(key, windowSeconds);
        return { count, ttlSeconds: windowSeconds };
      }
      const remaining = await this.client.ttl(key);
      if (remaining < 0) {
        await this.client.expire(key, windowSeconds);
        return { count, ttlSeconds: windowSeconds };
      }
      return { count, ttlSeconds: Math.max(1, remaining) };
    } catch {
      return this.fallback.incrWithWindow(key, windowSeconds);
    }
  }

  async ping(): Promise<boolean> {
    try {
      const pong = await this.client.ping();
      return pong === 'PONG';
    } catch {
      return false;
    }
  }

  async close(): Promise<void> {
    await this.fallback.close();
    await this.client.quit();
  }
}

export const cacheClient: CacheClient = env.VALKEY_URL
  ? new RedisCacheClient(env.VALKEY_URL)
  : new MemoryCacheClient();
