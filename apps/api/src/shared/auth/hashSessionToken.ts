export const SESSION_COOKIE_NAME = 'vs_session';

// Sinh chuỗi hex ngẫu nhiên 32 bytes (64 ký tự hex) bằng Web Crypto cho token phiên người dùng.
export function generateRandomHexToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// Băm token phiên ngẫu nhiên sang chuỗi hex SHA-256 bằng Web Crypto (05-tech-spec §5.1).
export async function hashSessionToken(rawToken: string): Promise<string> {
  const bytes = new TextEncoder().encode(rawToken);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// Đọc giá trị một cookie cụ thể từ header Cookie mà không tin dữ liệu sai định dạng.
export function parseCookieValue(cookieHeader: string | undefined, cookieName: string): string | null {
  if (!cookieHeader) {
    return null;
  }

  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const trimmed = part.trim();
    const separatorIndex = trimmed.indexOf('=');
    if (separatorIndex <= 0) {
      continue;
    }
    const name = trimmed.slice(0, separatorIndex).trim();
    if (name !== cookieName) {
      continue;
    }
    const rawValue = trimmed.slice(separatorIndex + 1).trim();
    if (rawValue.length === 0) {
      return null;
    }
    try {
      return decodeURIComponent(rawValue);
    } catch {
      return rawValue;
    }
  }

  return null;
}
