export type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN";

export interface CircuitBreakerOptions {
  failureThreshold?: number;
  failureWindowMs?: number;
  openDurationMs?: number;
}

export class CircuitOpenError extends Error {
  constructor(providerName: string) {
    super(`Circuit breaker terbuka sementara untuk ${providerName}.`);
    this.name = "CircuitOpenError";
  }
}

export class CircuitBreaker {
  private readonly name: string;
  private readonly failureThreshold: number;
  private readonly failureWindowMs: number;
  private readonly openDurationMs: number;

  private state: CircuitState = "CLOSED";
  private failureTimestamps: number[] = [];
  private openedAt = 0;
  private halfOpenProbeInFlight = false;

  constructor(name: string, options: CircuitBreakerOptions = {}) {
    this.name = name;
    this.failureThreshold = options.failureThreshold ?? 5;
    this.failureWindowMs = options.failureWindowMs ?? 60_000;
    this.openDurationMs = options.openDurationMs ?? 30_000;
  }

  getState(): CircuitState {
    if (this.state === "OPEN" && Date.now() - this.openedAt >= this.openDurationMs) {
      this.state = "HALF_OPEN";
      this.halfOpenProbeInFlight = false;
    }
    return this.state;
  }

  canExecute(): boolean {
    const current = this.getState();
    if (current === "CLOSED") return true;
    if (current === "OPEN") return false;
    if (!this.halfOpenProbeInFlight) {
      this.halfOpenProbeInFlight = true;
      return true;
    }
    return false;
  }

  recordSuccess(): void {
    this.state = "CLOSED";
    this.failureTimestamps = [];
    this.halfOpenProbeInFlight = false;
  }

  recordFailure(): void {
    const now = Date.now();
    this.halfOpenProbeInFlight = false;

    if (this.state === "HALF_OPEN") {
      this.state = "OPEN";
      this.openedAt = now;
      return;
    }

    this.failureTimestamps = this.failureTimestamps.filter(
      (ts) => now - ts <= this.failureWindowMs
    );
    this.failureTimestamps.push(now);

    if (this.failureTimestamps.length >= this.failureThreshold) {
      this.state = "OPEN";
      this.openedAt = now;
    }
  }

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    if (!this.canExecute()) {
      throw new CircuitOpenError(this.name);
    }

    try {
      const result = await fn();
      this.recordSuccess();
      return result;
    } catch (error) {
      this.recordFailure();
      throw error;
    }
  }

  getSnapshot() {
    return {
      name: this.name,
      state: this.getState(),
      recentFailures: this.failureTimestamps.length,
    };
  }
}
