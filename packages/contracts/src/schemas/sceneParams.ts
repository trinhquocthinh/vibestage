import { z } from 'zod';
import { ERROR_CODE } from '../enums/errorCode.js';

const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
const PARAMETER_KEY_REGEX = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/;
const MEDIA_ASSET_ID_REGEX = /^[a-zA-Z0-9._/-]{1,256}$/;

const ParameterKeySchema = z
  .string()
  .regex(PARAMETER_KEY_REGEX, 'Khóa tham số phải bắt đầu bằng chữ cái và chỉ gồm chữ, số, _, -.');

const MediaMimeTypeSchema = z.enum(['image/png', 'image/jpeg', 'image/webp']);
const BASE_PARAM_FIELDS = { key: ParameterKeySchema, label: z.string().min(1) };

// Lược đồ mã màu hex chuẩn 6 ký tự (#RRGGBB) theo SPEC-002 & BR-003.
export const HexColorSchema = z.string().regex(HEX_COLOR_REGEX, 'Mã màu phải theo chuẩn #RRGGBB.');

function isValidMediaAssetId(value: string): boolean {
  return (
    MEDIA_ASSET_ID_REGEX.test(value) &&
    !value.startsWith('/') &&
    !value.endsWith('/') &&
    !value.includes('..') &&
    !value.includes('//')
  );
}

function setFieldError(target: Record<string, string>, key: string, message: string): void {
  Object.defineProperty(target, key, {
    value: message,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function addIssue(ctx: z.RefinementCtx, path: (string | number)[], message: string): void {
  ctx.addIssue({ code: 'custom', path, message });
}

// Định nghĩa từng tham số cảnh theo 5 kiểu chuẩn của VibeStage (BR-003, SPEC-002).
export const SceneParameterDefinitionSchema = z
  .discriminatedUnion('type', [
    z.object({
      ...BASE_PARAM_FIELDS,
      type: z.literal('string'),
      defaultValue: z.string(),
      minLength: z.number().int().nonnegative().optional(),
      maxLength: z.number().int().positive(),
    }),
    z.object({ ...BASE_PARAM_FIELDS, type: z.literal('color'), defaultValue: HexColorSchema }),
    z.object({
      ...BASE_PARAM_FIELDS,
      type: z.literal('number'),
      defaultValue: z.number().finite(),
      min: z.number().finite(),
      max: z.number().finite(),
      step: z.number().positive().finite().optional(),
    }),
    z.object({ ...BASE_PARAM_FIELDS, type: z.literal('boolean'), defaultValue: z.boolean() }),
    z.object({
      ...BASE_PARAM_FIELDS,
      type: z.literal('media_asset'),
      defaultValue: z.string(),
      acceptedMimeTypes: z.array(MediaMimeTypeSchema).min(1).optional(),
      maxBytes: z.number().int().positive().optional(),
    }),
  ])
  .superRefine((def, ctx) => {
    if (def.type === 'string') {
      if (def.minLength !== undefined && def.minLength > def.maxLength) {
        addIssue(ctx, ['minLength'], 'minLength không được lớn hơn maxLength.');
      }
      const tooShort = def.minLength !== undefined && def.defaultValue.length < def.minLength;
      if (def.defaultValue.length > def.maxLength || tooShort) {
        addIssue(ctx, ['defaultValue'], 'defaultValue nằm ngoài giới hạn độ dài.');
      }
    }
    if (def.type === 'number') {
      if (def.min > def.max) addIssue(ctx, ['min'], 'min không được lớn hơn max.');
      if (def.defaultValue < def.min || def.defaultValue > def.max) {
        addIssue(ctx, ['defaultValue'], 'defaultValue phải nằm trong đoạn [min, max].');
      }
    }
    if (def.type === 'media_asset' && def.defaultValue !== '' && !isValidMediaAssetId(def.defaultValue)) {
      addIssue(ctx, ['defaultValue'], 'Định danh media_asset mặc định không hợp lệ.');
    }
  });

export type SceneParameterDefinition = z.infer<typeof SceneParameterDefinitionSchema>;

// Mỗi nhóm tham số chứa từ 1 đến 6 tham số trực tiếp.
export const SceneParameterGroupSchema = z.object({
  ...BASE_PARAM_FIELDS,
  parameters: z.array(SceneParameterDefinitionSchema).min(1).max(6),
});

export type SceneParameterGroup = z.infer<typeof SceneParameterGroupSchema>;

// Ràng buộc BR-002 & TC-045: 3..5 nhóm tham số, khóa nhóm và khóa tham số duy nhất toàn mẫu.
export const ParameterGroupsSchema = z
  .array(SceneParameterGroupSchema)
  .min(3)
  .max(5)
  .superRefine((groups, ctx) => {
    const seenGroupKeys = new Set<string>();
    const seenParamKeys = new Set<string>();

    groups.forEach((group, groupIndex) => {
      if (seenGroupKeys.has(group.key)) {
        addIssue(ctx, [groupIndex, 'key'], `Trùng khóa nhóm tham số "${group.key}".`);
      } else {
        seenGroupKeys.add(group.key);
      }

      group.parameters.forEach((param, paramIndex) => {
        if (seenParamKeys.has(param.key)) {
          addIssue(ctx, [groupIndex, 'parameters', paramIndex, 'key'], `Trùng khóa tham số "${param.key}".`);
        } else {
          seenParamKeys.add(param.key);
        }
      });
    });
  });

export type ParameterGroups = z.infer<typeof ParameterGroupsSchema>;

export const SceneParameterValueSchema = z.union([z.string(), z.number().finite(), z.boolean()]);
export type SceneParameterValue = z.infer<typeof SceneParameterValueSchema>;

// Bản đồ giá trị tham số runtime của một Scene (04-sdd.md §2).
export const SceneParameterValueMapSchema = z.record(z.string(), SceneParameterValueSchema);
export type SceneParameterValueMap = z.infer<typeof SceneParameterValueMapSchema>;

export type ValidateSceneParametersResult =
  | { ok: true; value: SceneParameterValueMap }
  | {
      ok: false;
      errorCode: typeof ERROR_CODE.ERR_INVALID_SCENE_PARAMETER;
      fieldErrors: Record<string, string>;
      previousValidParameters: SceneParameterValueMap;
    };

// Trích xuất bản đồ giá trị mặc định { [paramKey]: defaultValue } từ lược đồ nhóm tham số.
export function extractDefaultSceneParameters(groups: ParameterGroups): SceneParameterValueMap {
  const defaults: SceneParameterValueMap = {};
  for (const group of groups) {
    for (const parameter of group.parameters) {
      defaults[parameter.key] = parameter.defaultValue;
    }
  }
  return defaults;
}

function validateSingleParameter(definition: SceneParameterDefinition, rawValue: unknown): string | null {
  switch (definition.type) {
    case 'string':
      if (typeof rawValue !== 'string') return 'Giá trị phải là chuỗi ký tự.';
      if (definition.minLength !== undefined && rawValue.length < definition.minLength) {
        return `Độ dài chuỗi phải từ ${definition.minLength} ký tự trở lên.`;
      }
      return rawValue.length > definition.maxLength
        ? `Độ dài chuỗi vượt quá tối đa ${definition.maxLength} ký tự.`
        : null;
    case 'color':
      return typeof rawValue === 'string' && HEX_COLOR_REGEX.test(rawValue)
        ? null
        : 'Mã màu không đúng định dạng #RRGGBB.';
    case 'number':
      if (typeof rawValue !== 'number' || !Number.isFinite(rawValue)) return 'Giá trị phải là số hữu hạn.';
      return rawValue < definition.min || rawValue > definition.max
        ? `Giá trị số phải nằm trong đoạn [${definition.min}, ${definition.max}].`
        : null;
    case 'boolean':
      return typeof rawValue === 'boolean' ? null : 'Giá trị phải là kiểu boolean.';
    case 'media_asset':
      if (typeof rawValue !== 'string') return 'Định danh media_asset phải là chuỗi.';
      return rawValue !== '' && !isValidMediaAssetId(rawValue)
        ? 'Định danh media_asset chứa ký tự không hợp lệ.'
        : null;
  }
}

// Kiểm tra đối chiếu bộ tham số ứng viên với lược đồ mẫu (SPEC-002, BR-003, TC-003, TC-004).
export function validateSceneParameters(
  groups: ParameterGroups,
  candidateValues: Record<string, unknown>,
  previousValidParameters: SceneParameterValueMap = extractDefaultSceneParameters(groups),
): ValidateSceneParametersResult {
  const definitionMap = new Map<string, SceneParameterDefinition>();
  for (const group of groups) {
    for (const parameter of group.parameters) definitionMap.set(parameter.key, parameter);
  }

  const fieldErrors: Record<string, string> = {};
  for (const candidateKey of Object.keys(candidateValues)) {
    if (!definitionMap.has(candidateKey)) {
      setFieldError(fieldErrors, candidateKey, 'Tham số không thuộc lược đồ mẫu cảnh.');
    }
  }

  const validated: SceneParameterValueMap = {};
  for (const [key, definition] of definitionMap) {
    if (!Object.prototype.hasOwnProperty.call(candidateValues, key) || candidateValues[key] === undefined) {
      setFieldError(fieldErrors, key, 'Thiếu giá trị cho tham số bắt buộc.');
      continue;
    }
    const rawValue = candidateValues[key];
    const errorMessage = validateSingleParameter(definition, rawValue);
    if (errorMessage !== null) {
      setFieldError(fieldErrors, key, errorMessage);
      continue;
    }
    validated[key] = rawValue as SceneParameterValue;
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      errorCode: ERROR_CODE.ERR_INVALID_SCENE_PARAMETER,
      fieldErrors,
      previousValidParameters: { ...previousValidParameters },
    };
  }

  return { ok: true, value: validated };
}

export {
  getRegisteredPresetMigrations,
  isPlainParameterObject,
  migrateSceneParameters,
  PRESET_PARAMETER_MIGRATIONS,
  sanitizeParameterRecord,
  validatePresetMigrationChain,
  type MigrateSceneParametersInput,
  type MigrateSceneParametersResult,
  type PresetParameterMigrationStep,
  type ValidatePresetMigrationChainInput,
  type ValidatePresetMigrationChainResult,
} from './sceneMigration.js';
