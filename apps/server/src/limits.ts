/** Fixed windows, counted per key. */
export class RateLimit {
  private readonly seen = new Map<string, { until: number; count: number }>();
  constructor(private readonly max: number, private readonly windowMs: number) {}

  allow(key: string, now = Date.now()): boolean {
    const entry = this.seen.get(key);
    if (!entry || entry.until <= now) {
      if (this.seen.size >= 10_000) this.sweep(now);
      this.seen.set(key, { until: now + this.windowMs, count: 1 });
      return true;
    }
    entry.count += 1;
    return entry.count <= this.max;
  }

  private sweep(now: number): void {
    for (const [key, entry] of this.seen) if (entry.until <= now) this.seen.delete(key);
  }
}

/** At most `max` in any stretch of `windowMs`, so a burst across a window edge gains nothing. */
export class SlidingLimit {
  private times: number[] = [];
  constructor(private readonly max: number, private readonly windowMs: number) {}

  allow(now: number): boolean {
    this.times = this.times.filter((t) => t > now - this.windowMs);
    if (this.times.length >= this.max) return false;
    this.times.push(now);
    return true;
  }
}
