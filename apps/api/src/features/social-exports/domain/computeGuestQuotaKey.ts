// Quy đổi mốc thời gian hiện tại sang chuỗi ngày UTC YYYY-MM-DD (đặt lại hạn mức lúc 00:00 UTC theo BR-026).
export function formatUtcQuotaDate(now: Date): string {
  const year = String(now.getUTCFullYear()).padStart(4, '0');
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const day = String(now.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Chuẩn hóa địa chỉ IP từ header CF-Connecting-IP (không tin X-Forwarded-For).
export function normalizeClientIp(cfConnectingIp: string | undefined, environment: string): string {
  const trimmed = cfConnectingIp?.trim() ?? '';
  if (trimmed.length > 0) {
    return trimmed;
  }
  return environment === 'local' ? '127.0.0.1' : 'unknown-client';
}

// Ghép đầu vào băm HMAC cho khách vãng lai theo cặp (IP, ngày UTC).
export function computeGuestQuotaKeyInput(ip: string, utcDate: string): string {
  return `${ip}:${utcDate}`;
}

export type SocialExportActorKeyInput =
  | { readonly kind: 'member'; readonly userId: string }
  | { readonly kind: 'guest'; readonly guestHmacHex: string };

// Tạo khóa định danh lưu bảng daily_export_quotas: u:<userId> cho thành viên, g:<hmac> cho khách (không lưu IP thô).
export function formatSocialExportActorKey(input: SocialExportActorKeyInput): string {
  return input.kind === 'member' ? `u:${input.userId}` : `g:${input.guestHmacHex}`;
}
