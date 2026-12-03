import { describe, expect, it } from 'vitest';
import { ERROR_CODE } from '../enums/errorCode.js';
import { BLOCKED_TARGET_URL_DOMAINS, MAX_SAFE_URL_LENGTH, validateSafeUrl } from './safeUrl.js';

describe('validateSafeUrl (SPEC-007, BR-045, TC-020, TC-023)', () => {
  it('trả về url = null khi đầu vào là null, undefined hoặc chuỗi rỗng/khoảng trắng', () => {
    expect(validateSafeUrl(null)).toEqual({ ok: true, url: null });
    expect(validateSafeUrl(undefined)).toEqual({ ok: true, url: null });
    expect(validateSafeUrl('')).toEqual({ ok: true, url: null });
    expect(validateSafeUrl('   ')).toEqual({ ok: true, url: null });
  });

  it('chấp nhận liên kết https hợp lệ, tên miền rút gọn thông thường và mailto hợp lệ (TC-020)', () => {
    expect(validateSafeUrl('https://github.com/minh')).toEqual({
      ok: true,
      url: 'https://github.com/minh',
    });
    expect(validateSafeUrl('https://not-evil.com/portfolio')).toEqual({
      ok: true,
      url: 'https://not-evil.com/portfolio',
    });
    expect(validateSafeUrl('  HTTPS://GitHub.com/minh?tab=projects#top  ')).toEqual({
      ok: true,
      url: 'https://github.com/minh?tab=projects#top',
    });
    // Không chặn dịch vụ rút gọn URL thông thường theo quyết định Owner.
    expect(validateSafeUrl('https://bit.ly/minh-stage').ok).toBe(true);
    expect(validateSafeUrl('https://t.co/abc123').ok).toBe(true);
    expect(validateSafeUrl('https://tinyurl.com/vibestage').ok).toBe(true);
    expect(BLOCKED_TARGET_URL_DOMAINS.has('bit.ly')).toBe(false);

    expect(validateSafeUrl('mailto:minh@example.com')).toEqual({
      ok: true,
      url: 'mailto:minh@example.com',
    });
    expect(validateSafeUrl('MAILTO:hello.world+stage@studio.co.uk?subject=Hello')).toEqual({
      ok: true,
      url: 'mailto:hello.world+stage@studio.co.uk?subject=Hello',
    });
    expect(validateSafeUrl('mailto:minh@example.com?subject=Collab&body=Xin%20chao')).toEqual({
      ok: true,
      url: 'mailto:minh@example.com?subject=Collab&body=Xin%20chao',
    });
    // Cho phép địa chỉ IPv6 Global Unicast công khai hợp lệ (2000::/3 ngoại trừ dải đặc biệt).
    expect(validateSafeUrl('https://[2606:4700:4700::1111]/').ok).toBe(true);
  });

  it('chặn tuyệt đối giao thức thực thi mã và giao thức không an toàn (TC-023)', () => {
    const unsafeSchemeUrls = [
      'javascript:alert(1)',
      'JAVASCRIPT:void(0)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      'http://github.com/minh',
      'file:///etc/passwd',
      'ftp://files.example.com/demo.zip',
      '//evil.com/phish',
      '//github.com/minh',
      'github.com/minh',
      'https:github.com/minh',
    ];

    for (const url of unsafeSchemeUrls) {
      const result = validateSafeUrl(url);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errorCode).toBe(ERROR_CODE.ERR_UNSAFE_TARGET_URL);
      }
    }
  });

  it('chặn thông tin xác thực nhúng, host nội bộ, loopback và IPv4/IPv6 riêng tư', () => {
    const internalOrAuthUrls = [
      'https://user:pass@github.com/minh',
      'https://user@github.com/minh',
      'https://localhost/admin',
      'https://app.localhost/admin',
      'https://printer.local/',
      'https://db.internal/status',
      'https://intranet/dashboard',
      'https://127.0.0.1/secret',
      'https://127.0.1.1:8080/',
      'https://10.0.0.1/',
      'https://172.16.0.1/',
      'https://172.31.255.255/',
      'https://192.168.1.1/',
      'https://169.254.169.254/latest/meta-data/',
      'https://0.0.0.0/',
      'https://100.64.0.1/',
      'https://[::1]/',
      'https://[::]/',
      'https://[fc00::1]/',
      'https://[fd12:3456::1]/',
      'https://[fe80::1]/',
      'https://[::ffff:127.0.0.1]/',
      'https://2130706433/',
      'https://0x7f000001/',
      'https://0177.0.0.1/',
      'https://127.1/',
      'https://16843009/',
      'https://evil.com:443/login',
    ];

    for (const url of internalOrAuthUrls) {
      const result = validateSafeUrl(url);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errorCode).toBe(ERROR_CODE.ERR_UNSAFE_TARGET_URL);
      }
    }
  });

  it('chặn tên miền lừa đảo/độc hại, subdomain của nó, ký tự ẩn Unicode, khoảng trắng và URL quá dài (TC-023)', () => {
    const blockedUrls = [
      'https://evil.com/login',
      'https://sub.evil.com/path',
      'https://phishing.com.',
      'https://a.b.malware.com/dropper',
      'https://scam.example/offer',
      'mailto:victim@evil.com',
      'mailto:victim@sub.phishing.example',
      'mailto:bad-email-without-at',
      'mailto:user@localhost',
      'mailto:user@127.0.0.1',
      'mailto:user@singlelabel',
      'https://github.com/minh design',
      'https://github.com/minh\u200b',
      'https://github.com/minh\u034f',
      'https://github.com/minh\nfoo',
      'https://github.com/minh\u2028foo',
      'https://github.com/minh\u2029foo',
      `https://github.com/${'a'.repeat(MAX_SAFE_URL_LENGTH)}`,
    ];

    for (const url of blockedUrls) {
      const result = validateSafeUrl(url);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errorCode).toBe(ERROR_CODE.ERR_UNSAFE_TARGET_URL);
      }
    }
  });

  it('chặn lệch bộ phân tích authority (\\ và @), trailing dot và ký tự điều khiển mã hóa phần trăm', () => {
    const parserDiffUrls = [
      'https://attacker.com\\@github.com',
      'https://0x08080808\\@github.com',
      'https://134744072\\@github.com',
      'https://@github.com/minh',
      'https://:@github.com/minh',
      'https://github.com:443\\path',
      'https://github.com./minh',
      'https://github.com/minh%00',
      'https://github.com/minh%0d%0aSet-Cookie:a=1',
      'https://github.com/minh%7f',
      'https://example.123/path',
    ];

    for (const url of parserDiffUrls) {
      const result = validateSafeUrl(url);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errorCode).toBe(ERROR_CODE.ERR_UNSAFE_TARGET_URL);
      }
    }
  });

  it('chặn mailto chèn header query, fragment #, CRLF %0D%0A, chuỗi % lỗi và TLD toàn số', () => {
    const unsafeMailtoUrls = [
      'mailto:hi@github.com?bcc=drop@evil.com&to=victim@phishing.com',
      'mailto:hi@github.com?to=admin@localhost',
      'mailto:hi@github.com?cc=someone@example.com',
      'mailto:hi@github.com?reply-to=phish@example.com',
      'mailto:hi@github.com?from=spoof@example.com',
      'mailto:hi@github.com?subject=Hi%0D%0ABcc:attacker@evil.com',
      'mailto:hi@github.com?body=Hello%00World',
      'mailto:hi@github.com?subject=%E0%A4%A',
      'mailto:hi@github.com#fragment',
      'mailto:user@8.8.8.8',
    ];

    for (const url of unsafeMailtoUrls) {
      const result = validateSafeUrl(url);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errorCode).toBe(ERROR_CODE.ERR_UNSAFE_TARGET_URL);
      }
    }
  });

  it('chặn IPv6 không phải Global Unicast công khai, IPv4 không chuẩn/RFC 6890 và tên miền homoglyph IDN', () => {
    const advancedHostBypassUrls = [
      'https://[::127.0.0.1]/',
      'https://[::169.254.169.254]/',
      'https://[fec0::1]/',
      'https://[64:ff9b::127.0.0.1]/',
      'https://[2002:7f00:1::1]/',
      'https://[ff02::1]/',
      'https://[2001::1]/',
      'https://[2001:0:4136:e378:8000:63bf:3fff:fdd2]/',
      'https://[2001:db8::1]/',
      'https://[2001:2::1]/',
      'https://[100::1]/',
      'https://010.010.010.010/',
      'https://0x08.0x08.0x08.0x08/',
      'https://8.8/',
      'https://255.255.255.255/',
      'https://224.0.0.1/',
      'https://198.18.0.1/',
      'https://192.0.0.1/',
      'https://192.0.2.1/',
      'https://198.51.100.1/',
      'https://203.0.113.1/',
      'https://\u0435vil.com/login',
      'https://sub.ph\u0456shing.com/login',
      'https://app.l\u043ecalhost/admin',
    ];

    for (const url of advancedHostBypassUrls) {
      const result = validateSafeUrl(url);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.errorCode).toBe(ERROR_CODE.ERR_UNSAFE_TARGET_URL);
      }
    }
  });
});
