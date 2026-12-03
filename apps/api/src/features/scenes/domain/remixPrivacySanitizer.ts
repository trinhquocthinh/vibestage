import { AppError, ERROR_CODE } from '@api/shared/errors/AppError.js';

const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
const FORBIDDEN_PARAM_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

type RemixParameterValue = string | number | boolean;

type RemixParameterDefinition =
  | { readonly key: string; readonly type: 'string'; readonly defaultValue: string }
  | { readonly key: string; readonly type: 'media_asset'; readonly defaultValue: string }
  | { readonly key: string; readonly type: 'color'; readonly defaultValue: string }
  | {
      readonly key: string;
      readonly type: 'number';
      readonly defaultValue: number;
      readonly min: number;
      readonly max: number;
    }
  | { readonly key: string; readonly type: 'boolean'; readonly defaultValue: boolean };

export interface RemixParameterGroup {
  readonly key: string;
  readonly parameters: readonly RemixParameterDefinition[];
}

export interface EvaluateRemixEligibilityInput {
  readonly sceneStatus: 'draft' | 'published' | 'archived_by_downgrade' | 'suspended';
  readonly allowRemix: boolean;
  readonly sourceOwnerPlan: 'free' | 'pro';
  readonly sourceOwnerAccountStatus: 'active' | 'suspended';
  readonly presetStatus: 'draft' | 'active' | 'deprecated';
  readonly presetTier: 'free' | 'pro';
  readonly presetLicenseVerified: boolean;
  readonly actorPlan: 'free' | 'pro';
}

export interface RemixEligibilityDecision {
  readonly requiresProToSave: boolean;
}

// Kiểm tra điều kiện nhân bản một Scene công khai theo SPEC-009, BR-004, BR-006, BR-032, BR-035, BR-052.
export function evaluateRemixEligibility(
  input: EvaluateRemixEligibilityInput | null,
): RemixEligibilityDecision {
  if (
    !input ||
    input.sceneStatus !== 'published' ||
    input.sourceOwnerAccountStatus !== 'active' ||
    !input.presetLicenseVerified ||
    input.presetStatus === 'draft' ||
    (input.presetTier === 'pro' && input.sourceOwnerPlan !== 'pro')
  ) {
    throw new AppError(ERROR_CODE.ERR_SCENE_NOT_FOUND, 404, 'The requested scene does not exist.');
  }

  if (input.presetStatus === 'deprecated') {
    throw new AppError(
      ERROR_CODE.ERR_PRESET_DEPRECATED,
      409,
      'This preset is retired and cannot be used for new scenes.',
    );
  }

  // Tài khoản Free luôn cho phép remix (BR-032); chỉ tác giả gói Pro mới có quyền tắt allowRemix.
  const effectiveAllowRemix = input.sourceOwnerPlan !== 'pro' ? true : input.allowRemix;
  if (!effectiveAllowRemix) {
    throw new AppError(
      ERROR_CODE.ERR_REMIX_DISABLED,
      403,
      'The creator has disabled remixing for this scene.',
    );
  }

  return { requiresProToSave: input.presetTier === 'pro' && input.actorPlan !== 'pro' };
}

function resolveSanitizedValue(param: RemixParameterDefinition, raw: unknown): RemixParameterValue {
  switch (param.type) {
    // BR-034: xóa 100% chữ riêng tư và tài nguyên ảnh của tác giả gốc về mặc định của mẫu.
    case 'string':
    case 'media_asset':
      return param.defaultValue;
    case 'color':
      return typeof raw === 'string' && HEX_COLOR_PATTERN.test(raw) ? raw : param.defaultValue;
    case 'number':
      return typeof raw === 'number' && Number.isFinite(raw) && raw >= param.min && raw <= param.max
        ? raw === 0
          ? 0
          : raw
        : param.defaultValue;
    case 'boolean':
      return typeof raw === 'boolean' ? raw : param.defaultValue;
  }
}

// Lọc sạch dữ liệu riêng tư khi remix: giữ phong cách (color/number/boolean), loại khóa lạ & prototype pollution.
export function sanitizeParametersForRemix(
  rawParameters: Readonly<Record<string, unknown>>,
  parameterGroups: readonly RemixParameterGroup[],
): Record<string, RemixParameterValue> {
  const safeMap = Object.create(null) as Record<string, RemixParameterValue>;

  for (const group of parameterGroups) {
    for (const param of group.parameters) {
      if (FORBIDDEN_PARAM_KEYS.has(param.key)) continue;
      const hasOwn = Object.prototype.hasOwnProperty.call(rawParameters, param.key);
      const rawValue = hasOwn ? rawParameters[param.key] : undefined;
      safeMap[param.key] = resolveSanitizedValue(param, rawValue);
    }
  }

  const plainResult: Record<string, RemixParameterValue> = {};
  for (const key of Object.keys(safeMap)) {
    Object.defineProperty(plainResult, key, {
      value: safeMap[key],
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return plainResult;
}
