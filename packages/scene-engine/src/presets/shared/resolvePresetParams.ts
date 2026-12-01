import {
  ERROR_CODE,
  isPlainParameterObject,
  validateSceneParameters,
  type ParameterGroups,
  type SceneParameterValue,
} from '@vibestage/contracts';
import type { SceneParamUpdateResult } from '../../types/sceneEngineTypes.js';

function defineOwnField(target: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

// Kiểm tra và hợp nhất bản vá tham số mẫu cảnh theo lược đồ chuẩn; chặn prototype lạ theo [INFO-E2-03] (TC-003, TC-004).
export function resolvePresetParams<TParams extends Record<string, SceneParameterValue>>(
  parameterGroups: ParameterGroups,
  patch: Partial<TParams> | Record<string, unknown> | undefined,
  previous: TParams,
): SceneParamUpdateResult<TParams> {
  if (patch !== undefined && !isPlainParameterObject(patch)) {
    return {
      ok: false,
      errorCode: ERROR_CODE.ERR_INVALID_SCENE_PARAMETER,
      fieldErrors: { patch: 'Bản vá tham số phải là đối tượng hợp lệ.' },
      params: { ...previous },
    };
  }

  // Dùng Object.create(null) + defineProperty để truyền nguyên khóa lạ (kể cả __proto__) cho validateSceneParameters báo fieldErrors mà không pollute prototype.
  const candidate = Object.create(null) as Record<string, unknown>;
  for (const [key, value] of Object.entries(previous)) {
    defineOwnField(candidate, key, value);
  }
  if (patch) {
    for (const [key, value] of Object.entries(patch)) {
      if (value !== undefined) {
        defineOwnField(candidate, key, value);
      }
    }
  }

  const validation = validateSceneParameters(parameterGroups, candidate, previous);
  if (!validation.ok) {
    return {
      ok: false,
      errorCode: validation.errorCode,
      fieldErrors: validation.fieldErrors,
      params: { ...previous },
    };
  }

  return {
    ok: true,
    params: { ...validation.value } as TParams,
  };
}

// So sánh nông hai bộ tham số mẫu cảnh để tránh vẽ lại texture dư thừa khi không thay đổi (TC-056).
export function arePresetParamsEqual<TParams extends Record<string, SceneParameterValue>>(
  left: TParams,
  right: TParams,
): boolean {
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) return false;
  return leftKeys.every((key) => Object.hasOwn(right, key) && Object.is(left[key], right[key]));
}
