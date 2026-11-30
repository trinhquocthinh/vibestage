import { describe, expect, it } from 'vitest';
import { signSignedToken } from '@api/shared/utils/crypto/hmacSign.js';
import { extractVerifiedGuestActorKey, resolveGuestActorKeys } from './resolveGuestActorKeys.js';

const SECRET = 'unit-test-guest-cookie-secret-key-at-least-32-chars';
const UTC_DATE = '2026-11-30';
const GUEST_QUOTA_COOKIE_NAME = 'vs_guest_q';
const GUEST_QUOTA_COOKIE_DOMAIN_TAG = 'vibestage:guest-quota:v1';
const GUEST_QUOTA_COOKIE_MAX_AGE_SEC = 31_536_000;

function extractCookiePair(setCookieHeader: string | null): string {
  expect(setCookieHeader).not.toBeNull();
  return (setCookieHeader ?? '').split(';')[0] ?? '';
}

describe('resolveGuestActorKeys & extractVerifiedGuestActorKey (BR-056, TC-061)', () => {
  it('sinh mới guest ID 32 ký tự hex, networkKey không chứa IP thô và Set-Cookie chuẩn bảo mật theo môi trường', async () => {
    const prodResult = await resolveGuestActorKeys({
      cookieHeader: undefined,
      cfConnectingIp: '203.0.113.77',
      environment: 'production',
      quotaSecret: SECRET,
      utcDate: UTC_DATE,
    });

    expect(prodResult.actorKey).toMatch(/^g:[0-9a-f]{32}$/u);
    expect(prodResult.networkKey).toMatch(/^n:[0-9a-f]{64}$/u);
    expect(prodResult.actorKey).not.toContain('203.0.113.77');
    expect(prodResult.networkKey).not.toContain('203.0.113.77');
    expect(prodResult.setCookieHeader).not.toBeNull();
    expect(prodResult.setCookieHeader).toContain(`${GUEST_QUOTA_COOKIE_NAME}=`);
    expect(prodResult.setCookieHeader).toContain(
      `; HttpOnly; Path=/; SameSite=Lax; Max-Age=${GUEST_QUOTA_COOKIE_MAX_AGE_SEC}; Secure`,
    );

    const localResult = await resolveGuestActorKeys({
      cookieHeader: undefined,
      cfConnectingIp: '127.0.0.1',
      environment: 'local',
      quotaSecret: SECRET,
      utcDate: UTC_DATE,
      generateGuestId: () => '0123456789abcdef0123456789abcdef',
    });

    expect(localResult.actorKey).toBe('g:0123456789abcdef0123456789abcdef');
    expect(localResult.setCookieHeader).toContain(
      `; HttpOnly; Path=/; SameSite=Lax; Max-Age=${GUEST_QUOTA_COOKIE_MAX_AGE_SEC}`,
    );
    expect(localResult.setCookieHeader).not.toContain('; Secure');
  });

  it('tái sử dụng nguyên actorKey và không cấp đè Set-Cookie khi cookie vs_guest_q hợp lệ', async () => {
    const first = await resolveGuestActorKeys({
      cookieHeader: undefined,
      cfConnectingIp: '203.0.113.77',
      environment: 'production',
      quotaSecret: SECRET,
      utcDate: UTC_DATE,
      generateGuestId: () => 'abcdef0123456789abcdef0123456789',
    });
    const cookiePair = extractCookiePair(first.setCookieHeader);

    const second = await resolveGuestActorKeys({
      cookieHeader: `theme=dark; ${cookiePair}; lang=vi`,
      cfConnectingIp: '203.0.113.77',
      environment: 'production',
      quotaSecret: SECRET,
      utcDate: UTC_DATE,
      generateGuestId: () => 'ffffffffffffffffffffffffffffffff',
    });

    expect(second.actorKey).toBe('g:abcdef0123456789abcdef0123456789');
    expect(second.networkKey).toBe(first.networkKey);
    expect(second.setCookieHeader).toBeNull();
  });

  it('bỏ qua cookie bị sửa chữ ký, sai domain tag hoặc sai định dạng gid và cấp mới actorKey + Set-Cookie', async () => {
    const validToken = await signSignedToken(
      SECRET,
      GUEST_QUOTA_COOKIE_DOMAIN_TAG,
      JSON.stringify({ v: 1, gid: '11111111111111111111111111111111' }),
    );
    const [payloadPart, sigPart] = validToken.split('.');
    const tamperedSig = `${payloadPart}.${sigPart?.slice(0, -2) ?? ''}AA`;
    const wrongDomainToken = await signSignedToken(
      SECRET,
      'vibestage:other-domain:v1',
      JSON.stringify({ v: 1, gid: '22222222222222222222222222222222' }),
    );
    const badGidToken = await signSignedToken(
      SECRET,
      GUEST_QUOTA_COOKIE_DOMAIN_TAG,
      JSON.stringify({ v: 1, gid: 'not-32-hex-chars' }),
    );
    const badVersionToken = await signSignedToken(
      SECRET,
      GUEST_QUOTA_COOKIE_DOMAIN_TAG,
      JSON.stringify({ v: 2, gid: '33333333333333333333333333333333' }),
    );

    for (const badToken of [tamperedSig, wrongDomainToken, badGidToken, badVersionToken]) {
      const resolved = await resolveGuestActorKeys({
        cookieHeader: `${GUEST_QUOTA_COOKIE_NAME}=${badToken}`,
        cfConnectingIp: '203.0.113.77',
        environment: 'sit',
        quotaSecret: SECRET,
        utcDate: UTC_DATE,
        generateGuestId: () => '99999999999999999999999999999999',
      });

      expect(resolved.actorKey).toBe('g:99999999999999999999999999999999');
      expect(resolved.setCookieHeader).not.toBeNull();
      expect(resolved.setCookieHeader).toContain('; Secure');
    }
  });

  it('extractVerifiedGuestActorKey trả null khi thiếu/sai và trả g:<id> khi cookie hợp lệ', async () => {
    const token = await signSignedToken(
      SECRET,
      GUEST_QUOTA_COOKIE_DOMAIN_TAG,
      JSON.stringify({ v: 1, gid: 'aabbccdd00112233445566778899aabb' }),
    );

    expect(await extractVerifiedGuestActorKey(undefined, SECRET)).toBeNull();
    expect(await extractVerifiedGuestActorKey('other=123', SECRET)).toBeNull();
    expect(await extractVerifiedGuestActorKey(`${GUEST_QUOTA_COOKIE_NAME}=invalid.token`, SECRET)).toBeNull();
    expect(
      await extractVerifiedGuestActorKey(`${GUEST_QUOTA_COOKIE_NAME}=${token}`, `${SECRET}-wrong`),
    ).toBeNull();
    expect(await extractVerifiedGuestActorKey(`foo=bar; ${GUEST_QUOTA_COOKIE_NAME}=${token}`, SECRET)).toBe(
      'g:aabbccdd00112233445566778899aabb',
    );
  });
});
