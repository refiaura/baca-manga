export class RateLimitCooldownError extends Error {
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number, message?: string) {
    super(
      message ??
        `Upstream sedang cooldown. Coba lagi dalam ${retryAfterSeconds} detik.`
    );
    this.name = "RateLimitCooldownError";
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface TokenBucketOptions {
  capacity: number;
  refillTokens: number;
  refillIntervalMs: number;
  maxWaitMs?: number;
}

export class TokenBucketRateLimiter {
  private tokens: number;
  private lastRefillAt: number;
  private cooldownUntil = 0;
  private readonly capacity: number;
  private readonly refillTokens: number;
  private readonly refillIntervalMs: number;
  private readonly maxWaitMs: number;

  constructor(options: TokenBucketOptions) {
    this.capacity = options.capacity;
    this.refillTokens = options.refillTokens;
    this.refillIntervalMs = options.refillIntervalMs;
    this.maxWaitMs = options.maxWaitMs ?? 2500;
    this.tokens = options.capacity;
    this.lastRefillAt = Date.now();
  }

  private refill(now: number): void {
    const elapsed = now - this.lastRefillAt;
    if (elapsed <= 0) return;

    const added = (elapsed / this.refillIntervalMs) * this.refillTokens;
    if (added > 0) {
      this.tokens = Math.min(this.capacity, this.tokens + added);
      this.lastRefillAt = now;
    }
  }

  triggerCooldown(durationMs: number): void {
    const until = Date.now() + Math.max(1000, durationMs);
    if (until > this.cooldownUntil) {
      this.cooldownUntil = until;
    }
  }

  getCooldownRemainingSeconds(): number {
    const remaining = this.cooldownUntil - Date.now();
    return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
  }

  async acquire(): Promise<void> {
    const cooldownSec = this.getCooldownRemainingSeconds();
    if (cooldownSec > 0) {
      throw new RateLimitCooldownError(cooldownSec);
    }

    const now = Date.now();
    this.refill(now);

    if (this.tokens >= 1) {
      this.tokens -= 1;
      return;
    }

    const needed = 1 - this.tokens;
    const waitMs = Math.ceil((needed / this.refillTokens) * this.refillIntervalMs);

    if (waitMs > this.maxWaitMs) {
      throw new RateLimitCooldownError(Math.max(1, Math.ceil(waitMs / 1000)));
    }

    await new Promise((resolve) => setTimeout(resolve, waitMs));

    const afterWait = Date.now();
    if (this.cooldownUntil > afterWait) {
      throw new RateLimitCooldownError(
        Math.ceil((this.cooldownUntil - afterWait) / 1000)
      );
    }

    this.refill(afterWait);
    this.tokens = Math.max(0, this.tokens - 1);
  }

  getSnapshot() {
    this.refill(Date.now());
    return {
      availableTokens: Number(this.tokens.toFixed(2)),
      capacity: this.capacity,
      cooldownRemainingSeconds: this.getCooldownRemainingSeconds(),
    };
  }
}

export class SingleflightCoalescer {
  private readonly inFlight = new Map<string, Promise<unknown>>();

  async run<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const existing = this.inFlight.get(key) as Promise<T> | undefined;
    if (existing) {
      return existing;
    }

    const promise = fn().finally(() => {
      this.inFlight.delete(key);
    });

    this.inFlight.set(key, promise);
    return promise;
  }
}
