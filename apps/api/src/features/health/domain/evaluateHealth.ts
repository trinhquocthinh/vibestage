// Hàm thuần kiểm tra và chuẩn hóa thông số độ trễ D1 của hệ thống.
export function evaluateHealth(dbLatencyMs: number, environment: string) {
  const safeLatency =
    Number.isFinite(dbLatencyMs) && dbLatencyMs >= 0 ? Math.round(dbLatencyMs * 100) / 100 : 0;
  return {
    ok: true as const,
    dbLatencyMs: safeLatency,
    environment: environment.trim() || 'unknown',
  };
}
