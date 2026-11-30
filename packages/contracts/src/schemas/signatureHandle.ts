import { ERROR_CODE, type ErrorCode } from '../enums/errorCode.js';

export const MAX_CUSTOM_HANDLE_LENGTH = 32;

const FORBIDDEN_UNICODE_PATTERN = /[\p{Cc}\p{Cf}\p{Cs}]/u;
const FORBIDDEN_INVISIBLE_CODES = new Set([
  0x034f, 0x115f, 0x1160, 0x17b4, 0x17b5, 0x180e, 0x2800, 0x3164, 0xffa0,
]);
const PROTOCOL_PATTERN = /(?:[a-z][a-z0-9+.-]*:\/\/|\b(?:javascript|data):)/i;
const PROTOCOL_RELATIVE_PATTERN = /(?:^|[^a-z0-9:])\/\/[a-z0-9]/i;
const WWW_PREFIX_PATTERN = /(?:^|[^a-z0-9])www\./i;
const DOMAIN_WITH_PATH_PATTERN = /[a-z0-9-]+(?:\.[a-z0-9-]+)+\/\S*/i;
const PROHIBITED_DOMAINS =
  'bit.ly tinyurl.com t.co goo.gl ow.ly is.gd buff.ly cutt.ly rb.gy shorturl.at rebrand.ly tiny.cc evil.com phishing.com malware.com'.split(
    ' ',
  );
const CONFUSABLE_PAIRS = 'аaеeіiоoрpсcѕsуyхxνvαaεeοoρp。.｡.';
const CONFUSABLE_MAP = new Map<string, string>(
  Array.from({ length: CONFUSABLE_PAIRS.length / 2 }, (_, i) => [
    CONFUSABLE_PAIRS[i * 2]!,
    CONFUSABLE_PAIRS[i * 2 + 1]!,
  ]),
);

export type SignatureValidationResult =
  | { readonly ok: true; readonly handle: string }
  | { readonly ok: false; readonly errorCode: ErrorCode; readonly reason: string };

function normalizeForSecurityCheck(value: string): string {
  const folded = value
    .normalize('NFKD')
    .replace(/\p{Mn}/gu, '')
    .toLowerCase();
  let mapped = '';
  for (const ch of folded) {
    mapped += CONFUSABLE_MAP.get(ch) ?? ch;
  }
  return mapped;
}

function containsProhibitedDomain(normalized: string): boolean {
  if (
    PROTOCOL_PATTERN.test(normalized) ||
    PROTOCOL_RELATIVE_PATTERN.test(normalized) ||
    WWW_PREFIX_PATTERN.test(normalized) ||
    DOMAIN_WITH_PATH_PATTERN.test(normalized)
  ) {
    return true;
  }
  return PROHIBITED_DOMAINS.some((domain) => {
    const escaped = domain.replace(/\./g, '\\.');
    return new RegExp(`(?:^|[^a-z0-9-])${escaped}(?:$|[^a-z0-9-])`, 'i').test(normalized);
  });
}

function invalidHandle(reason: string): SignatureValidationResult {
  return { ok: false, errorCode: ERROR_CODE.ERR_INVALID_SIGNATURE_HANDLE, reason };
}

function hasForbiddenUnicode(value: string): boolean {
  if (FORBIDDEN_UNICODE_PATTERN.test(value)) return true;
  for (let i = 0; i < value.length; i += 1) {
    if (FORBIDDEN_INVISIBLE_CODES.has(value.charCodeAt(i))) return true;
  }
  return false;
}

// Kiểm tra chữ ký cá nhân custom_handle theo BR-023 & BR-027 (<= 32 ký tự, chống bypass Unicode/homoglyph/URL).
export function validateCustomSignatureHandle(rawHandle: string): SignatureValidationResult {
  if (hasForbiddenUnicode(rawHandle)) {
    return invalidHandle('Chữ ký cá nhân chứa ký tự ẩn hoặc điều khiển không hợp lệ.');
  }
  const trimmed = rawHandle.trim();
  if (trimmed.length === 0) {
    return invalidHandle('Chữ ký cá nhân không được để trống.');
  }
  if (trimmed.length > MAX_CUSTOM_HANDLE_LENGTH) {
    return invalidHandle(`Chữ ký cá nhân không được vượt quá ${MAX_CUSTOM_HANDLE_LENGTH} ký tự.`);
  }
  const normalized = normalizeForSecurityCheck(trimmed);
  const compact = normalized.replace(/[^a-z0-9]/g, '');
  if (compact.includes('vibestage')) {
    return invalidHandle('Chữ ký cá nhân không được mạo danh tên hoặc nhãn chính thức của VibeStage.');
  }
  if (containsProhibitedDomain(normalized)) {
    return invalidHandle('Chữ ký cá nhân không được chứa đường dẫn hoặc tên miền bị hạn chế.');
  }
  return { ok: true, handle: trimmed };
}
