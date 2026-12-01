import { ERROR_CODE } from '../enums/errorCode.js';
import {
  extractDefaultSceneParameters,
  validateSceneParameters,
  type ParameterGroups,
  type SceneParameterValueMap,
} from './sceneParams.js';

const FORBIDDEN_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export interface PresetParameterMigrationStep {
  readonly fromVersion: number;
  readonly toVersion: number;
  readonly migrate: (params: Readonly<Record<string, unknown>>) => Record<string, unknown>;
}

export interface ValidatePresetMigrationChainInput {
  readonly presetId: string;
  readonly targetVersion: number;
  readonly steps: readonly PresetParameterMigrationStep[];
  readonly referencedSceneVersions?: readonly number[] | undefined;
}

export type ValidatePresetMigrationChainResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly errorCode: typeof ERROR_CODE.ERR_SCHEMA_MIGRATION_MISSING;
      readonly missingFromVersion: number;
      readonly missingToVersion: number;
      readonly message: string;
    };

export interface MigrateSceneParametersInput {
  readonly presetId: string;
  readonly fromVersion: number;
  readonly targetVersion: number;
  readonly targetParameterGroups: ParameterGroups;
  readonly parameters: Record<string, unknown>;
  readonly steps?: readonly PresetParameterMigrationStep[] | undefined;
  readonly customMigrations?: Readonly<Record<string, readonly PresetParameterMigrationStep[]>> | undefined;
}

export type MigrateSceneParametersResult =
  | {
      readonly ok: true;
      readonly toVersion: number;
      readonly parameters: SceneParameterValueMap;
    }
  | {
      readonly ok: false;
      readonly errorCode:
        typeof ERROR_CODE.ERR_SCHEMA_MIGRATION_MISSING | typeof ERROR_CODE.ERR_INVALID_SCENE_PARAMETER;
      readonly message: string;
      readonly fieldErrors?: Record<string, string> | undefined;
    };

// Sổ đăng ký hàm chuyển đổi tham số cấp hợp đồng theo presetId (mở rộng khi nâng schemaVersion mẫu).
export const PRESET_PARAMETER_MIGRATIONS: Readonly<Record<string, readonly PresetParameterMigrationStep[]>> =
  {
    preset_3d_tilt: [],
    preset_glitch_type: [],
    preset_polaroid_film: [],
    preset_cube_showcase: [],
    preset_win95_card: [],
    preset_variable_font: [],
    preset_conway_life: [],
    preset_flip_card: [],
  };

// Lấy danh sách bước chuyển đổi tham số đã đăng ký cho một presetId; trả về mảng rỗng nếu chưa có nâng cấp.
export function getRegisteredPresetMigrations(presetId: string): readonly PresetParameterMigrationStep[] {
  return Object.hasOwn(PRESET_PARAMETER_MIGRATIONS, presetId)
    ? (PRESET_PARAMETER_MIGRATIONS[presetId] ?? [])
    : [];
}

// Kiểm tra đối tượng thô có đúng là object thuần JSON/null-prototype để chặn prototype pollution ([INFO-E2-03]).
export function isPlainParameterObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value) as object | null;
  return proto === Object.prototype || proto === null;
}

// Sao chép nông an toàn từ bản ghi tham số, loại bỏ tuyệt đối khóa __proto__, constructor và prototype.
export function sanitizeParameterRecord(source: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source)) {
    if (!FORBIDDEN_PROTO_KEYS.has(key) && value !== undefined) {
      Object.defineProperty(clean, key, {
        value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }
  return clean;
}

function validateAndIndexSteps(
  presetId: string,
  steps: readonly PresetParameterMigrationStep[],
):
  | { readonly ok: true; readonly map: Map<number, PresetParameterMigrationStep> }
  | { readonly ok: false; readonly failure: ValidatePresetMigrationChainResult } {
  const map = new Map<number, PresetParameterMigrationStep>();
  for (const step of steps) {
    if (
      !Number.isInteger(step.fromVersion) ||
      step.fromVersion < 1 ||
      step.toVersion !== step.fromVersion + 1
    ) {
      return { ok: false, failure: missingMigrationError(presetId, step.fromVersion, step.toVersion) };
    }
    if (map.has(step.fromVersion)) {
      return { ok: false, failure: missingMigrationError(presetId, step.fromVersion, step.toVersion) };
    }
    map.set(step.fromVersion, step);
  }
  return { ok: true, map };
}

function resolveMigrationSteps(input: MigrateSceneParametersInput): readonly PresetParameterMigrationStep[] {
  if (input.steps) {
    return input.steps;
  }
  if (input.customMigrations && Object.hasOwn(input.customMigrations, input.presetId)) {
    return input.customMigrations[input.presetId] ?? [];
  }
  return getRegisteredPresetMigrations(input.presetId);
}

function missingMigrationError(
  presetId: string,
  fromVersion: number,
  toVersion: number,
): ValidatePresetMigrationChainResult {
  return {
    ok: false,
    errorCode: ERROR_CODE.ERR_SCHEMA_MIGRATION_MISSING,
    missingFromVersion: fromVersion,
    missingToVersion: toVersion,
    message: `Missing schema migration step from v${fromVersion} to v${toVersion} for preset ${presetId}.`,
  };
}

// Kiểm tra chuỗi hàm chuyển đổi liền kề v(n) -> v(n+1) trước khi kích hoạt phiên bản mẫu mới (SPEC-020, BR-049, TC-071).
export function validatePresetMigrationChain(
  input: ValidatePresetMigrationChainInput,
): ValidatePresetMigrationChainResult {
  if (!Number.isInteger(input.targetVersion) || input.targetVersion < 1) {
    return missingMigrationError(input.presetId, 0, 1);
  }
  const indexed = validateAndIndexSteps(input.presetId, input.steps);
  if (!indexed.ok) {
    return indexed.failure;
  }
  if (input.targetVersion === 1) {
    return { ok: true };
  }

  const versionsToCover = input.referencedSceneVersions ?? [1];
  let minRequiredVersion = input.targetVersion;
  for (const ver of versionsToCover) {
    if (!Number.isInteger(ver) || ver < 1 || ver > input.targetVersion) {
      return missingMigrationError(input.presetId, ver, input.targetVersion);
    }
    if (ver < minRequiredVersion) {
      minRequiredVersion = ver;
    }
  }

  for (let v = minRequiredVersion; v < input.targetVersion; v += 1) {
    if (!indexed.map.has(v)) {
      return missingMigrationError(input.presetId, v, v + 1);
    }
  }
  return { ok: true };
}

type StepFailure = Extract<MigrateSceneParametersResult, { readonly ok: false }>;
type StepExecutionResult = { readonly ok: true; readonly current: Record<string, unknown> } | StepFailure;

function runAdjacentSteps(
  input: MigrateSceneParametersInput,
  stepMap: Map<number, PresetParameterMigrationStep>,
): StepExecutionResult {
  let current = sanitizeParameterRecord(input.parameters);
  for (let v = input.fromVersion; v < input.targetVersion; v += 1) {
    const step = stepMap.get(v);
    if (!step) {
      return {
        ok: false,
        errorCode: ERROR_CODE.ERR_SCHEMA_MIGRATION_MISSING,
        message: `Missing schema migration step from v${v} to v${v + 1} for preset ${input.presetId}.`,
      };
    }
    try {
      const next = step.migrate(current);
      if (!isPlainParameterObject(next)) {
        return {
          ok: false,
          errorCode: ERROR_CODE.ERR_SCHEMA_MIGRATION_MISSING,
          message: `Migration step v${v} -> v${v + 1} for preset ${input.presetId} returned an invalid object.`,
        };
      }
      current = sanitizeParameterRecord(next);
    } catch {
      return {
        ok: false,
        errorCode: ERROR_CODE.ERR_SCHEMA_MIGRATION_MISSING,
        message: `Failed executing schema migration v${v} -> v${v + 1} for preset ${input.presetId}.`,
      };
    }
  }
  return { ok: true, current };
}

// Chuyển đổi tham số Scene từ phiên bản cũ lên targetVersion hiện hành của mẫu và kiểm định lại SPEC-002 (SPEC-020, TC-070).
export function migrateSceneParameters(input: MigrateSceneParametersInput): MigrateSceneParametersResult {
  if (
    !Number.isInteger(input.fromVersion) ||
    !Number.isInteger(input.targetVersion) ||
    input.fromVersion < 1 ||
    input.targetVersion < 1 ||
    input.fromVersion > input.targetVersion ||
    !isPlainParameterObject(input.parameters)
  ) {
    return {
      ok: false,
      errorCode: ERROR_CODE.ERR_SCHEMA_MIGRATION_MISSING,
      message: `Invalid schema migration range v${input.fromVersion} -> v${input.targetVersion} for preset ${input.presetId}.`,
    };
  }

  const steps = resolveMigrationSteps(input);
  const chainCheck = validatePresetMigrationChain({
    presetId: input.presetId,
    targetVersion: input.targetVersion,
    referencedSceneVersions: [input.fromVersion],
    steps,
  });
  if (!chainCheck.ok) {
    return { ok: false, errorCode: chainCheck.errorCode, message: chainCheck.message };
  }

  const indexed = validateAndIndexSteps(input.presetId, steps);
  if (!indexed.ok) {
    return {
      ok: false,
      errorCode: ERROR_CODE.ERR_SCHEMA_MIGRATION_MISSING,
      message: 'Invalid schema migration configuration.',
    };
  }
  const stepped = runAdjacentSteps(input, indexed.map);
  if (!stepped.ok) {
    return stepped;
  }

  const defaults = extractDefaultSceneParameters(input.targetParameterGroups);
  const validation = validateSceneParameters(input.targetParameterGroups, stepped.current, defaults);
  if (!validation.ok) {
    return {
      ok: false,
      errorCode: ERROR_CODE.ERR_INVALID_SCENE_PARAMETER,
      message: 'Migrated parameters failed schema validation.',
      fieldErrors: validation.fieldErrors,
    };
  }
  return { ok: true, toVersion: input.targetVersion, parameters: validation.value };
}
