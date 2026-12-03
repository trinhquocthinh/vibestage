import { ERROR_CODE } from '../enums/errorCode.js';

// Quy tắc định dạng handle của StageProfile: 3..30 ký tự [a-z0-9-], không bắt đầu/kết thúc bằng '-' (SPEC-007, BR-028).
export const STAGE_HANDLE_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/;

// Chặn ký tự điều khiển, dấu tách dòng/đoạn, định dạng ẩn và khoảng trắng vô hình Unicode chống giả mạo handle.
const FORBIDDEN_HANDLE_CHAR_PATTERN =
  /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]|\u034f|\u115f|\u1160|\u17b4|\u17b5|\u180e|\u2800|\u3164|\uffa0/u;
// Kiểm tra thuần ASCII trước .toLowerCase() để chặn ký tự gấp thành ASCII như Kelvin U+212A.
const ASCII_HANDLE_CHARS_PATTERN = /^[A-Za-z0-9-]+$/;

// 24 từ khóa dự trữ: 15 từ từ SPEC-007 + 9 đường dẫn thật của ứng dụng.
export const RESERVED_STAGE_HANDLES: ReadonlySet<string> = new Set([
  'admin',
  'api',
  'auth',
  'studio',
  'explore',
  'pricing',
  'login',
  'signup',
  'settings',
  'terms',
  'privacy',
  'report',
  'embed',
  'assets',
  'static',
  'stages',
  'builder',
  'embeds',
  'media',
  'onboarding',
  'status',
  'health',
  'webhooks',
  'vibestage',
]);

export type StageHandleValidationResult =
  | { readonly ok: true; readonly handle: string }
  | {
      readonly ok: false;
      readonly errorCode: typeof ERROR_CODE.ERR_HANDLE_RESERVED_OR_TAKEN;
      readonly reason: string;
    };

function rejectStageHandle(reason: string): StageHandleValidationResult {
  return { ok: false, errorCode: ERROR_CODE.ERR_HANDLE_RESERVED_OR_TAKEN, reason };
}

// Kiểm tra và chuẩn hóa định danh đường dẫn handle của StageProfile theo SPEC-007 & BR-028.
export function validateStageHandle(rawHandle: string): StageHandleValidationResult {
  if (FORBIDDEN_HANDLE_CHAR_PATTERN.test(rawHandle)) {
    return rejectStageHandle('Định danh hồ sơ chứa ký tự ẩn hoặc ký tự điều khiển không hợp lệ.');
  }

  const trimmed = rawHandle.trim();
  if (!ASCII_HANDLE_CHARS_PATTERN.test(trimmed)) {
    return rejectStageHandle(
      'Định danh hồ sơ chỉ chấp nhận ký tự ASCII chữ cái không dấu, chữ số hoặc dấu gạch ngang.',
    );
  }

  const normalized = trimmed.toLowerCase();
  if (!STAGE_HANDLE_PATTERN.test(normalized)) {
    return rejectStageHandle(
      'Định danh hồ sơ phải dài từ 3 đến 30 ký tự chữ thường, số hoặc dấu gạch ngang và không bắt đầu/kết thúc bằng dấu gạch ngang.',
    );
  }

  if (RESERVED_STAGE_HANDLES.has(normalized) || normalized.startsWith('revoked-')) {
    return rejectStageHandle('Định danh hồ sơ trùng với từ khóa hoặc tiền tố hệ thống dự trữ.');
  }

  return { ok: true, handle: normalized };
}
