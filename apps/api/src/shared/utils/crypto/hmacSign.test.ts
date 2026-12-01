import { describe, expect, it } from 'vitest';
import { AppError, ERROR_CODE } from '../../errors/AppError.js';
import { resolveQuotaSecret } from '../../env/resolveQuotaSecret.js';
import { hmacSha256Hex, sha256Hex, signSignedToken, verifySignedToken } from './hmacSign.js';

describe('Tiện ích mật mã Web Crypto HMAC & Signed Token (E2-S3-T1)', () => {
  const SECRET = 'test-secret-key-for-hmac-signing-at-least-32-bytes';
  const DOMAIN = 'vibestage:social-export:v1';

  it('băm SHA-256 ra chuỗi hex 64 ký tự chuẩn xác', async () => {
    const digest = await sha256Hex('abc');
    expect(digest).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('tính HMAC-SHA-256 nhất quán và thay đổi khi đổi khóa hoặc thông điệp', async () => {
    const macA = await hmacSha256Hex(SECRET, '203.0.113.10:2026-11-30');
    const macB = await hmacSha256Hex(SECRET, '203.0.113.10:2026-11-30');
    const macOtherDay = await hmacSha256Hex(SECRET, '203.0.113.10:2026-12-01');
    const macOtherKey = await hmacSha256Hex(`${SECRET}-alt`, '203.0.113.10:2026-11-30');

    expect(macA).toHaveLength(64);
    expect(macA).toBe(macB);
    expect(macA).not.toBe(macOtherDay);
    expect(macA).not.toBe(macOtherKey);
  });

  it('ký và xác minh thành công token hợp lệ chứa payload JSON có ký tự Unicode', async () => {
    const payloadJson = JSON.stringify({ actorKey: 'g:abc', note: 'VibeStage Việt Nam' });
    const token = await signSignedToken(SECRET, DOMAIN, payloadJson);

    const verified = await verifySignedToken(SECRET, DOMAIN, token);
    expect(verified).toBe(payloadJson);
  });

  it('từ chối token bị sửa payload, sửa chữ ký, sai secret, sai domain tag hoặc sai cú pháp', async () => {
    const token = await signSignedToken(SECRET, DOMAIN, JSON.stringify({ v: 1, nonce: 'n1' }));
    const [payloadPart, sigPart] = token.split('.');
    const flippedSig = `${sigPart?.slice(0, -1) ?? ''}${sigPart?.endsWith('A') ? 'B' : 'A'}`;
    const tamperedPayload = `${payloadPart}x.${sigPart}`;

    expect(await verifySignedToken(SECRET, DOMAIN, `${payloadPart}.${flippedSig}`)).toBeNull();
    expect(await verifySignedToken(SECRET, DOMAIN, tamperedPayload)).toBeNull();
    expect(await verifySignedToken(`${SECRET}-wrong`, DOMAIN, token)).toBeNull();
    expect(await verifySignedToken(SECRET, 'other:domain', token)).toBeNull();
    expect(await verifySignedToken(SECRET, DOMAIN, 'not-a-valid-token')).toBeNull();
    expect(await verifySignedToken(SECRET, DOMAIN, 'a.b.c')).toBeNull();
    expect(await verifySignedToken(SECRET, DOMAIN, '.abc')).toBeNull();
  });

  it('từ chối chữ ký Base64Url không chuẩn ở bit đệm cuối dù atob thô giải ra 32 byte giống nhau', async () => {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    const token = await signSignedToken(SECRET, DOMAIN, JSON.stringify({ v: 1, nonce: 'canonical-check' }));
    const [payloadPart, sigPart] = token.split('.');
    expect(sigPart).toHaveLength(43);

    const lastChar = sigPart!.at(-1)!;
    const lastIdx = alphabet.indexOf(lastChar);
    const nonCanonicalChar = alphabet[lastIdx ^ 1]!;
    const nonCanonicalToken = `${payloadPart}.${sigPart!.slice(0, -1)}${nonCanonicalChar}`;

    expect(nonCanonicalToken).not.toBe(token);
    expect(await verifySignedToken(SECRET, DOMAIN, nonCanonicalToken)).toBeNull();
  });

  it('resolveQuotaSecret đòi tối thiểu 32 ký tự trên sit/prod, cho fallback ở local và ném 500 khi thiếu/ngắn', () => {
    expect(resolveQuotaSecret({ ENVIRONMENT: 'production', SERVER_QUOTA_SALT: `  ${SECRET}  ` })).toBe(
      SECRET,
    );
    expect(resolveQuotaSecret({ ENVIRONMENT: 'local' }).length).toBeGreaterThanOrEqual(32);

    for (const envName of ['sit', 'production'] as const) {
      expect(() => resolveQuotaSecret({ ENVIRONMENT: envName })).toThrow(AppError);
      try {
        resolveQuotaSecret({ ENVIRONMENT: envName, SERVER_QUOTA_SALT: 'a'.repeat(31) });
        expect.fail('Kỳ vọng từ chối secret ngắn hơn 32 ký tự.');
      } catch (err) {
        expect((err as AppError).httpStatus).toBe(500);
        expect((err as AppError).code).toBe(ERROR_CODE.ERR_INTERNAL);
      }
    }
  });
});
