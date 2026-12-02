import type { ErrorCode } from '../../enums/errorCode.js';

// Từ điển Tiếng Anh chuẩn đồng bộ nguyên văn 35/35 mã lỗi trong 04-sdd.md §4.1–4.2 (SPEC-016, TC-044).
export const EN_ERROR_MESSAGES: Readonly<Record<ErrorCode, string>> = {
  // Lỗi nghiệp vụ (29 mã — 04-sdd.md §4.1)
  ERR_PRESET_NOT_FOUND: 'The selected scene preset could not be found.',
  ERR_PRESET_DEPRECATED: 'This preset is retired and cannot be used for new scenes.',
  ERR_INVALID_SCENE_PARAMETER: 'One or more scene parameters are out of valid bounds.',
  ERR_TERMS_NOT_ACCEPTED: 'Please accept the Terms of Service and Privacy Policy to continue.',
  ERR_PRO_PLAN_REQUIRED: 'This feature requires an active Pro plan.',
  ERR_DAILY_QUOTA_EXCEEDED: "You have reached today's export limit (resets at 00:00 UTC).",
  ERR_CAROUSEL_SLIDE_LIMIT: 'Carousel slide count must be between 1 and 10.',
  ERR_INVALID_SIGNATURE_HANDLE: 'Custom signature handle is invalid or restricted.',
  ERR_MEDIA_TOO_LARGE: 'Uploaded image exceeds the maximum allowed size.',
  ERR_UNSUPPORTED_MEDIA_TYPE: 'Only valid PNG, JPEG, or WebP images are supported.',
  ERR_POSTER_REQUIRED: 'A static preview poster is required before publishing a scene.',
  ERR_FORBIDDEN_NOT_OWNER: 'You do not have permission to modify or view this resource.',
  ERR_FORBIDDEN_ADMIN_ONLY: 'Administrator privileges are required for this action.',
  ERR_RESOURCE_SUSPENDED: 'This resource has been suspended due to a policy violation.',
  ERR_HANDLE_RESERVED_OR_TAKEN: 'This profile handle is already taken or reserved.',
  ERR_STAGE_BLOCK_QUOTA_EXCEEDED:
    'You have reached the maximum number of active profile blocks on your plan.',
  ERR_UNSAFE_TARGET_URL: 'Only safe HTTPS or mailto links are allowed.',
  ERR_EMPTY_PUBLISHED_STAGE: 'Add at least one published scene block before publishing your profile.',
  ERR_STAGE_NOT_AVAILABLE: 'This stage profile is not published or does not exist.',
  ERR_SCENE_NOT_FOUND: 'The requested scene does not exist.',
  ERR_REMIX_DISABLED: 'The creator has disabled remixing for this scene.',
  ERR_EMBED_UNAVAILABLE: 'This embedded scene is no longer publicly available.',
  ERR_DELETE_CONFIRMATION_MISMATCH: 'Please type DELETE exactly to confirm permanent account deletion.',
  ERR_UNKNOWN_EVENT: 'Unknown analytics event.',
  ERR_WAITLIST_CONSENT_REQUIRED: 'Please confirm you agree to be contacted.',
  ERR_ACCOUNT_SUSPENDED: 'This account has been suspended for policy violations.',
  ERR_SCHEMA_MIGRATION_MISSING: 'Scene configuration could not be upgraded.',
  ERR_HANDLE_REVOKED: 'This handle was revoked after a verified complaint. Please choose another.',
  ERR_INVALID_WEBHOOK_SIGNATURE: 'Invalid payment webhook signature.',
  // Lỗi hạ tầng & giao thức (6 mã — 04-sdd.md §4.2)
  ERR_BAD_REQUEST: 'Malformed request payload.',
  ERR_UNAUTHORIZED: 'Authentication is required to perform this action.',
  ERR_ACCESS_JWT_INVALID: 'Administrator access token is missing or invalid.',
  ERR_NOT_FOUND: 'The requested endpoint does not exist.',
  ERR_RATE_LIMITED: 'Too many requests. Please wait a moment and try again.',
  ERR_INTERNAL: 'An unexpected error occurred. Please try again later.',
};
