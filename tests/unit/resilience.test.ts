import { describe, expect, it, vi } from "vitest";
import { SwrCache } from "@/lib/resilience/cache";
import {
  CircuitBreaker,
  CircuitOpenError,
} from "@/lib/resilience/circuit-breaker";
import {
  RateLimitCooldownError,
  SingleflightCoalescer,
  TokenBucketRateLimiter,
} from "@/lib/resilience/rate-limiter";

describe("SwrCache", () => {
  it("returns fresh, then stale, then null after expiry", () => {
    vi.useFakeTimers();
    const cache = new SwrCache(10);
    cache.set("k1", { ok: true }, 1000, 5000);

    expect(cache.get("k1")?.isStale).toBe(false);

    vi.advanceTimersByTime(1500);
    const stale = cache.get<{ ok: boolean }>("k1");
    expect(stale?.isStale).toBe(true);
    expect(stale?.value).toEqual({ ok: true });

    vi.advanceTimersByTime(4000);
    expect(cache.get("k1")).toBeNull();
    vi.useRealTimers();
  });

  it("evicts least recently used entry when full", () => {
    const cache = new SwrCache(2);
    cache.set("a", 1, 10_000, 10_000);
    cache.set("b", 2, 10_000, 10_000);
    // Access "a" so "b" becomes oldest
    cache.get("a");
    cache.set("c", 3, 10_000, 10_000);

    expect(cache.get("b")).toBeNull();
    expect(cache.get("a")?.value).toBe(1);
    expect(cache.get("c")?.value).toBe(3);
  });
});

describe("CircuitBreaker", () => {
  it("opens after threshold failures and transitions to HALF_OPEN then CLOSED", async () => {
    vi.useFakeTimers();
    const cb = new CircuitBreaker("mangadex", {
      failureThreshold: 3,
      openDurationMs: 5000,
    });

    for (let i = 0; i < 3; i++) {
      await expect(
        cb.execute(async () => {
          throw new Error("boom");
        })
      ).rejects.toThrow("boom");
    }

    expect(cb.getState()).toBe("OPEN");
    await expect(cb.execute(async () => "ok")).rejects.toBeInstanceOf(
      CircuitOpenError
    );

    vi.advanceTimersByTime(5100);
    expect(cb.getState()).toBe("HALF_OPEN");

    const res = await cb.execute(async () => "recovered");
    expect(res).toBe("recovered");
    expect(cb.getState()).toBe("CLOSED");
    vi.useRealTimers();
  });
});

describe("TokenBucketRateLimiter & SingleflightCoalescer", () => {
  it("blocks requests immediately while in 429 cooldown", async () => {
    const limiter = new TokenBucketRateLimiter({
      capacity: 4,
      refillTokens: 4,
      refillIntervalMs: 1000,
    });

    await limiter.acquire();
    limiter.triggerCooldown(10_000);
    await expect(limiter.acquire()).rejects.toBeInstanceOf(
      RateLimitCooldownError
    );
  });

  it("coalesces concurrent identical in-flight calls into a single upstream invocation", async () => {
    const coalescer = new SingleflightCoalescer();
    let executions = 0;

    const task = async () => {
      executions += 1;
      await new Promise((r) => setTimeout(r, 25));
      return "shared-result";
    };

    const results = await Promise.all([
      coalescer.run("same-key", task),
      coalescer.run("same-key", task),
      coalescer.run("same-key", task),
    ]);

    expect(executions).toBe(1);
    expect(results).toEqual(["shared-result", "shared-result", "shared-result"]);
  });
});
