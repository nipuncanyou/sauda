/**
 * A game's own time: wall time, minus every stretch the room spent paused. The engine, the
 * views and the record all use it, so a pause never touches a deadline inside the state.
 * It never runs backwards, even if the machine's clock does.
 */
export class GameClock {
  private lost = 0;
  private frozenAt: number | null = null;
  private latest = -Infinity;

  now(): number {
    this.latest = Math.max(this.latest, this.frozenAt ?? Date.now() - this.lost);
    return this.latest;
  }

  /** Records that something was dated `at`, which may be a moment ahead of the wall. */
  reached(at: number): void {
    this.latest = Math.max(this.latest, at);
  }

  get paused(): boolean {
    return this.frozenAt !== null;
  }

  pause(): void {
    this.frozenAt ??= this.now();
  }

  resume(): void {
    if (this.frozenAt === null) return;
    this.lost = Date.now() - this.frozenAt;
    this.frozenAt = null;
  }
}
