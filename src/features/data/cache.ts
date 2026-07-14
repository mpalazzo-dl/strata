interface CacheEntry<V> {
  value: V;
  expires: number;
}

/** Tiny in-memory TTL cache. `now` is injectable for deterministic tests. */
export class TtlCache {
  private store = new Map<string, CacheEntry<unknown>>();

  constructor(
    private readonly ttlMs: number,
    private readonly now: () => number = () => Date.now(),
  ) {}

  get<V>(key: string): V | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (this.now() > entry.expires) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value as V;
  }

  set<V>(key: string, value: V): void {
    this.store.set(key, { value, expires: this.now() + this.ttlMs });
  }

  clear(): void {
    this.store.clear();
  }
}
