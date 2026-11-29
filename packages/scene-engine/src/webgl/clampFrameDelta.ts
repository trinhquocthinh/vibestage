// Giới hạn bước thời gian khung hình nhằm tránh nhảy giật cảnh 3D khi tab trình duyệt ngủ dậy.
export function clampFrameDelta(deltaSec: number, maxDeltaSec = 0.05): number {
  if (!Number.isFinite(deltaSec) || deltaSec <= 0) {
    return 0;
  }
  return Math.min(deltaSec, maxDeltaSec);
}
