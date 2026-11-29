// Hàm thuần diễn giải độ trễ D1 sang nhãn trạng thái hiển thị (tầng domain không import React).

export interface SystemHealthSummary {
  readonly healthy: boolean;
  readonly latencyLabel: string;
}

export function describeSystemHealth(ok: boolean, dbLatencyMs: number): SystemHealthSummary {
  const safeMs = Number.isFinite(dbLatencyMs) && dbLatencyMs >= 0 ? dbLatencyMs : 0;
  return {
    healthy: ok,
    latencyLabel: `${safeMs.toFixed(1)} ms`,
  };
}
