interface CacheEntry<T> {
  value: T;
  freshUntil: number;
  staleUntil: number;
  storedAt: number;
}

export interface CacheLookup<T> {
  value: T;
  isStale: boolean;
  storedAt: number;
}

export class SwrCache {
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private readonly maxEntries: number;

  constructor(maxEntries = 500) {
    this.maxEntries = maxEntries;
  }

  get<T>(key: string): CacheLookup<T> | null {
    const entry = this.store.get(key) as CacheEntry<T> | undefined;
    if (!entry) return null;

    const now = Date.now();
    if (now > entry.staleUntil) {
      this.store.delete(key);
      return null;
    }

    // Refresh insertion order for LRU eviction
    this.store.delete(key);
    this.store.set(key, entry);

    return {
      value: entry.value,
      isStale: now > entry.freshUntil,
      storedAt: entry.storedAt,
    };
  }

  set<T>(key: string, value: T, freshTtlMs: number, staleTtlMs: number): void {
    const now = Date.now();
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }

    this.store.set(key, {
      value,
      freshUntil: now + freshTtlMs,
      staleUntil: now + Math.max(freshTtlMs, staleTtlMs),
      storedAt: now,
    });
  }

  delete(key: string): void {
    this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
  }

  size(): number {
    return this.store.size;
  }
}
