import type { HealthSnapshot } from './types';

/**
 * F0.6 — records latency + error telemetry for CMA requests the data client
 * makes, and derives a health snapshot (p95, error rate).
 *
 * Note: CMA rate-limit headers aren't exposed through the app-identity plain
 * client, so rate-limit % isn't measurable here yet — health is latency +
 * error-rate based. Rate-limit awareness lands with the backend credential.
 */
export class Telemetry {
  private latencies: number[] = [];
  requestCount = 0;
  errorCount = 0;
  lastError: string | null = null;

  record(latencyMs: number): void {
    this.latencies.push(latencyMs);
    this.requestCount += 1;
  }

  recordError(message: string): void {
    this.errorCount += 1;
    this.lastError = message;
    this.requestCount += 1;
  }

  p95(): number | null {
    if (this.latencies.length === 0) return null;
    const sorted = [...this.latencies].sort((a, b) => a - b);
    const index = Math.min(sorted.length - 1, Math.floor(0.95 * sorted.length));
    return Math.round(sorted[index]);
  }

  snapshot(): HealthSnapshot {
    return {
      cmaP95Ms: this.p95(),
      requestCount: this.requestCount,
      errorRate: this.requestCount === 0 ? 0 : this.errorCount / this.requestCount,
      lastError: this.lastError,
    };
  }
}
