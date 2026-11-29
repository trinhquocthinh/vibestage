// Tiện ích ký và kiểm chứng HMAC-SHA256 theo thời gian hằng dùng Web Crypto API.

const encoder = new TextEncoder();

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBuffer(hex: string): ArrayBuffer | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    return null;
  }
  const buf = new ArrayBuffer(hex.length / 2);
  const out = new Uint8Array(buf);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return buf;
}

export async function signWaitlistRemovalToken(secret: string, normalizedEmail: string): Promise<string> {
  const key = await importHmacKey(secret);
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(`waitlist:${normalizedEmail}`));
  return bytesToHex(new Uint8Array(signature));
}

export async function verifyWaitlistRemovalToken(
  secret: string,
  normalizedEmail: string,
  tokenHex: string,
): Promise<boolean> {
  const signatureBuffer = hexToBuffer(tokenHex);
  if (!signatureBuffer) return false;
  const key = await importHmacKey(secret);
  return crypto.subtle.verify('HMAC', key, signatureBuffer, encoder.encode(`waitlist:${normalizedEmail}`));
}

export async function hashRateLimitBucket(secret: string, scope: string, clientIp: string): Promise<string> {
  const key = await importHmacKey(secret);
  const digest = await crypto.subtle.sign('HMAC', key, encoder.encode(`rl:${scope}:${clientIp}`));
  return bytesToHex(new Uint8Array(digest)).slice(0, 32);
}
