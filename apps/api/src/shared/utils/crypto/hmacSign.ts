const UTF8_ENCODER = new TextEncoder();
const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false });
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;
const HMAC_SHA256_BYTES = 32;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/u, '');
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> | null {
  if (value.length === 0 || !BASE64URL_PATTERN.test(value)) {
    return null;
  }
  const padded = value.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  try {
    const binary = atob(`${padded}${'='.repeat(padLen)}`);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    if (toBase64Url(out) !== value) {
      return null;
    }
    return out;
  } catch {
    return null;
  }
}

async function importHmacKey(secret: string, usages: ('sign' | 'verify')[]): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    UTF8_ENCODER.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    usages,
  );
}

// Băm SHA-256 chuỗi đầu vào sang chuỗi hex 64 ký tự bằng Web Crypto (hỗ trợ cả Node và workerd).
export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', UTF8_ENCODER.encode(input));
  return bytesToHex(new Uint8Array(digest));
}

// Tính mã xác thực HMAC-SHA-256 dạng hex 64 ký tự cho khóa hạn mức ẩn danh (BR-026).
export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await importHmacKey(secret, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, UTF8_ENCODER.encode(message));
  return bytesToHex(new Uint8Array(signature));
}

// Ký token dạng <payloadB64Url>.<sigB64Url> có gắn nhãn miền tách biệt mục đích sử dụng.
export async function signSignedToken(
  secret: string,
  domainTag: string,
  payloadJson: string,
): Promise<string> {
  const payloadB64 = toBase64Url(UTF8_ENCODER.encode(payloadJson));
  const key = await importHmacKey(secret, ['sign']);
  const signingInput = UTF8_ENCODER.encode(`${domainTag}.${payloadB64}`);
  const signature = await crypto.subtle.sign('HMAC', key, signingInput);
  return `${payloadB64}.${toBase64Url(new Uint8Array(signature))}`;
}

// Xác minh chữ ký HMAC thời gian hằng số qua crypto.subtle.verify và giải mã chuỗi JSON gốc.
export async function verifySignedToken(
  secret: string,
  domainTag: string,
  token: string,
): Promise<string | null> {
  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) {
    return null;
  }
  const sigBytes = fromBase64Url(sigB64);
  if (!sigBytes || sigBytes.byteLength !== HMAC_SHA256_BYTES) {
    return null;
  }
  const key = await importHmacKey(secret, ['verify']);
  const signingInput = UTF8_ENCODER.encode(`${domainTag}.${payloadB64}`);
  const valid = await crypto.subtle.verify('HMAC', key, sigBytes, signingInput);
  if (!valid) {
    return null;
  }
  const payloadBytes = fromBase64Url(payloadB64);
  if (!payloadBytes) {
    return null;
  }
  try {
    return UTF8_DECODER.decode(payloadBytes);
  } catch {
    return null;
  }
}
