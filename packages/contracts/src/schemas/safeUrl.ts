import { ERROR_CODE } from '../enums/errorCode.js';
import { isBlockedDomain, isDisallowedHttpsHost, isReservedLocalHost } from './safeUrlHost.js';

export const MAX_SAFE_URL_LENGTH = 2048;

// Danh sách tên miền lừa đảo/độc hại bị chặn theo BR-045 (không chặn dịch vụ rút gọn URL thông thường).
export const BLOCKED_TARGET_URL_DOMAINS: ReadonlySet<string> = new Set([
  'evil.com',
  'phishing.com',
  'malware.com',
  'scam.example',
  'phishing.example',
  'malware.example',
]);

// Chặn ký tự điều khiển, dấu tách dòng/đoạn, ký tự ẩn Unicode và khoảng trắng vô hình.
const FORBIDDEN_URL_CHAR_PATTERN =
  /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]|\u034f|\u115f|\u1160|\u17b4|\u17b5|\u180e|\u2800|\u3164|\uffa0/u;
const PERCENT_CONTROL_CHAR_PATTERN = /%(?:0[0-9a-f]|1[0-9a-f]|7f)/i;
const MAILTO_LOCAL_PATTERN = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}$/i;
const DOMAIN_LABEL_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const ASCII_TLD_PATTERN = /^[a-z]{2,63}$/i;
const ALLOWED_MAILTO_QUERY_KEYS: ReadonlySet<string> = new Set(['subject', 'body']);

export type SafeUrlValidationResult =
  | { readonly ok: true; readonly url: string | null }
  | {
      readonly ok: false;
      readonly errorCode: typeof ERROR_CODE.ERR_UNSAFE_TARGET_URL;
      readonly reason: string;
    };

function rejectSafeUrl(reason: string): SafeUrlValidationResult {
  return { ok: false, errorCode: ERROR_CODE.ERR_UNSAFE_TARGET_URL, reason };
}

function extractStrictRawHost(httpsUrl: string): string | null {
  const beforeQueryOrHash = httpsUrl.split(/[?#]/, 1)[0] ?? '';
  if (beforeQueryOrHash.includes('\\')) return null;

  const afterScheme = beforeQueryOrHash.slice('https://'.length);
  const rawAuthority = afterScheme.split('/', 1)[0] ?? '';
  if (rawAuthority.length === 0 || rawAuthority.includes('@')) return null;

  if (rawAuthority.startsWith('[')) {
    const closeBracket = rawAuthority.indexOf(']');
    if (closeBracket === -1) return null;
    return rawAuthority.slice(0, closeBracket + 1);
  }
  const colonIndex = rawAuthority.indexOf(':');
  return colonIndex === -1 ? rawAuthority : rawAuthority.slice(0, colonIndex);
}

function validateHttpsUrl(trimmed: string): SafeUrlValidationResult {
  if (PERCENT_CONTROL_CHAR_PATTERN.test(trimmed)) {
    return rejectSafeUrl('Liên kết HTTPS chứa ký tự điều khiển mã hóa phần trăm không hợp lệ.');
  }
  const rawHost = extractStrictRawHost(trimmed);
  if (rawHost === null) {
    return rejectSafeUrl('Phần authority của liên kết HTTPS chứa ký tự hoặc thông tin xác thực bị cấm.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return rejectSafeUrl('Liên kết HTTPS không đúng cú pháp chuẩn.');
  }

  if (parsed.protocol !== 'https:') {
    return rejectSafeUrl('Chỉ chấp nhận giao thức HTTPS an toàn.');
  }
  if (parsed.username !== '' || parsed.password !== '') {
    return rejectSafeUrl('Không được nhúng thông tin xác thực vào liên kết.');
  }
  if (isDisallowedHttpsHost(rawHost, parsed.hostname, BLOCKED_TARGET_URL_DOMAINS)) {
    return rejectSafeUrl('Tên miền không hợp lệ, thuộc mạng nội bộ hoặc nằm trong danh sách chặn.');
  }

  return { ok: true, url: parsed.toString() };
}

function validateMailtoQuery(query: string): boolean {
  if (query.length === 0) return false;
  for (const pair of query.split('&')) {
    const eqIndex = pair.indexOf('=');
    if (eqIndex <= 0) return false;
    const rawKey = pair.slice(0, eqIndex);
    const rawValue = pair.slice(eqIndex + 1);
    let decodedKey: string;
    let decodedValue: string;
    try {
      decodedKey = decodeURIComponent(rawKey);
      decodedValue = decodeURIComponent(rawValue);
    } catch {
      return false;
    }
    if (FORBIDDEN_URL_CHAR_PATTERN.test(decodedKey) || FORBIDDEN_URL_CHAR_PATTERN.test(decodedValue)) {
      return false;
    }
    if (!ALLOWED_MAILTO_QUERY_KEYS.has(decodedKey.toLowerCase())) {
      return false;
    }
  }
  return true;
}

function validateMailtoUrl(trimmed: string): SafeUrlValidationResult {
  if (trimmed.includes('#')) {
    return rejectSafeUrl('Liên kết mailto không được chứa thành phần fragment (#).');
  }
  const remainder = trimmed.slice('mailto:'.length);
  const queryIndex = remainder.indexOf('?');
  const address = queryIndex === -1 ? remainder : remainder.slice(0, queryIndex);
  const atIndex = address.indexOf('@');
  if (atIndex <= 0 || atIndex !== address.lastIndexOf('@')) {
    return rejectSafeUrl('Địa chỉ email trong liên kết mailto không hợp lệ.');
  }

  const localPart = address.slice(0, atIndex);
  const domainPart = address.slice(atIndex + 1).toLowerCase();
  if (
    !MAILTO_LOCAL_PATTERN.test(localPart) ||
    localPart.startsWith('.') ||
    localPart.endsWith('.') ||
    localPart.includes('..')
  ) {
    return rejectSafeUrl('Phần tên hộp thư của liên kết mailto không hợp lệ.');
  }

  const labels = domainPart.split('.');
  const tld = labels[labels.length - 1] ?? '';
  if (
    domainPart.length > 253 ||
    labels.length < 2 ||
    !ASCII_TLD_PATTERN.test(tld) ||
    labels.some((label) => !DOMAIN_LABEL_PATTERN.test(label)) ||
    isReservedLocalHost(domainPart)
  ) {
    return rejectSafeUrl('Tên miền email trong liên kết mailto không hợp lệ hoặc thuộc mạng nội bộ.');
  }

  if (isBlockedDomain(domainPart, BLOCKED_TARGET_URL_DOMAINS)) {
    return rejectSafeUrl('Tên miền email nằm trong danh sách chặn lừa đảo hoặc độc hại.');
  }

  if (queryIndex !== -1 && !validateMailtoQuery(remainder.slice(queryIndex + 1))) {
    return rejectSafeUrl('Tham số truy vấn của liên kết mailto chứa khóa hoặc ký tự không an toàn.');
  }

  return { ok: true, url: `mailto:${remainder}` };
}

// Kiểm tra an toàn cho liên kết ngoài targetUrl trên StageProfile / StageBlock (SPEC-007, BR-045).
export function validateSafeUrl(rawUrl: string | null | undefined): SafeUrlValidationResult {
  if (rawUrl === null || rawUrl === undefined) {
    return { ok: true, url: null };
  }
  if (FORBIDDEN_URL_CHAR_PATTERN.test(rawUrl)) {
    return rejectSafeUrl('Liên kết chứa ký tự ẩn hoặc ký tự điều khiển không hợp lệ.');
  }

  const trimmed = rawUrl.trim();
  if (trimmed.length === 0) {
    return { ok: true, url: null };
  }
  if (trimmed.length > MAX_SAFE_URL_LENGTH) {
    return rejectSafeUrl(`Liên kết không được vượt quá ${MAX_SAFE_URL_LENGTH} ký tự.`);
  }
  if (/\s/.test(trimmed) || trimmed.startsWith('//')) {
    return rejectSafeUrl('Liên kết chứa khoảng trắng hoặc tiền tố giao thức không hợp lệ.');
  }

  const lower = trimmed.toLowerCase();
  if (lower.startsWith('https://')) {
    return validateHttpsUrl(trimmed);
  }
  if (lower.startsWith('mailto:')) {
    return validateMailtoUrl(trimmed);
  }

  return rejectSafeUrl('Chỉ chấp nhận liên kết an toàn sử dụng giao thức https:// hoặc mailto:.');
}
