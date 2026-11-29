// Cổng kiểm tra kết nối DB D1 của tầng Application.
export interface HealthProbePort {
  pingMs(): Promise<number>;
}
