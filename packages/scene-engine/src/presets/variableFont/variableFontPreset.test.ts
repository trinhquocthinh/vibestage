import {
  ERROR_CODE,
  HeroKeyframeSchema,
  ParameterGroupsSchema,
  ScenePresetSchema,
  validatePresetMigrationChain,
} from '@vibestage/contracts';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VARIABLE_FONT_PARAMS,
  resolveVariableFontParams,
  VARIABLE_FONT_HERO_KEYFRAME,
  VARIABLE_FONT_PARAMETER_GROUPS,
  VARIABLE_FONT_PRESET,
  VARIABLE_FONT_PRESET_ID,
  VARIABLE_FONT_SCHEMA_VERSION,
  VARIABLE_FONT_SLUG,
  VARIABLE_FONT_SWATCHES,
} from './variableFontPreset.js';

describe('variableFontPreset', () => {
  it('khai báo đúng định danh, 4 nhóm tham số (TC-045) và ScenePreset hợp lệ (BR-004, BR-049)', () => {
    expect(VARIABLE_FONT_PRESET_ID).toBe('preset_variable_font');
    expect(VARIABLE_FONT_SLUG).toBe('variable-kinetic-font');
    expect(VARIABLE_FONT_SCHEMA_VERSION).toBe(1);
    expect(VARIABLE_FONT_SWATCHES).toHaveLength(5);

    expect(ParameterGroupsSchema.safeParse(VARIABLE_FONT_PARAMETER_GROUPS).success).toBe(true);
    expect(VARIABLE_FONT_PARAMETER_GROUPS).toHaveLength(4);
    expect(VARIABLE_FONT_PARAMETER_GROUPS.map((g) => g.key)).toEqual([
      'specimen',
      'axis',
      'palette',
      'kinetics',
    ]);

    expect(ScenePresetSchema.safeParse(VARIABLE_FONT_PRESET).success).toBe(true);
    expect(VARIABLE_FONT_PRESET.tier).toBe('free');
    expect(VARIABLE_FONT_PRESET.status).toBe('active');
    expect(VARIABLE_FONT_PRESET.category).toBe('kinetic-type');
    expect(VARIABLE_FONT_PRESET.licenseVerified).toBe(true);
    expect(VARIABLE_FONT_PRESET.licenseSource).toBe('MIT — VibeStage Original (Fonts: SIL OFL 1.1)');

    expect(HeroKeyframeSchema.safeParse(VARIABLE_FONT_HERO_KEYFRAME).success).toBe(true);
    expect(
      validatePresetMigrationChain({
        presetId: VARIABLE_FONT_PRESET_ID,
        targetVersion: VARIABLE_FONT_SCHEMA_VERSION,
        steps: [],
      }).ok,
    ).toBe(true);
  });

  it('hợp nhất bản vá hợp lệ, hỗ trợ tiếng Việt có dấu và bỏ qua undefined (TC-003)', () => {
    const result = resolveVariableFontParams(
      {
        displayPhrase: 'CHỮ BIẾN THIÊN ĐỘNG HỌC',
        inkColor: '#38BDF8',
        weightAxis: 900,
        waveAmplitude: undefined,
      },
      DEFAULT_VARIABLE_FONT_PARAMS,
    );

    expect(result.ok).toBe(true);
    expect(result.params).toEqual({
      displayPhrase: 'CHỮ BIẾN THIÊN ĐỘNG HỌC',
      axisCaption: DEFAULT_VARIABLE_FONT_PARAMS.axisCaption,
      inkColor: '#38BDF8',
      weightAxis: 900,
      weightContrast: DEFAULT_VARIABLE_FONT_PARAMS.weightContrast,
      waveAmplitude: DEFAULT_VARIABLE_FONT_PARAMS.waveAmplitude,
    });
  });

  it('từ chối tham số sai miền, khóa lạ, prototype pollution & non-plain object (TC-004, INFO-E2-03)', () => {
    const previous = {
      displayPhrase: 'SHIP KINETIC TYPE',
      axisCaption: 'WGHT 200-800',
      inkColor: '#A3E635',
      weightAxis: 700,
      weightContrast: 0.5,
      waveAmplitude: 0.4,
    };

    const bad = resolveVariableFontParams(
      {
        displayPhrase: 'A'.repeat(37),
        axisCaption: 'B'.repeat(35),
        inkColor: 'not-hex',
        weightAxis: 150,
        weightContrast: 1.2,
        waveAmplitude: -0.1,
      },
      previous,
    );
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errorCode).toBe(ERROR_CODE.ERR_INVALID_SCENE_PARAMETER);
      expect(Object.keys(bad.fieldErrors).sort()).toEqual([
        'axisCaption',
        'displayPhrase',
        'inkColor',
        'waveAmplitude',
        'weightAxis',
        'weightContrast',
      ]);
      expect(bad.params).toEqual(previous);
      expect(bad.params).not.toBe(previous);
    }

    const unknown = resolveVariableFontParams({ unexpectedAxis: 10 }, previous);
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) {
      expect(unknown.fieldErrors.unexpectedAxis).toBeDefined();
    }

    const protoPatch = JSON.parse('{"__proto__":{"polluted":true}}') as Record<string, unknown>;
    const protoResult = resolveVariableFontParams(protoPatch, previous);
    expect(protoResult.ok).toBe(false);
    if (!protoResult.ok) {
      expect(Object.prototype.hasOwnProperty.call(protoResult.fieldErrors, '__proto__')).toBe(true);
    }

    const nonPlainResult = resolveVariableFontParams(
      new Date() as unknown as Record<string, unknown>,
      previous,
    );
    expect(nonPlainResult.ok).toBe(false);
    if (!nonPlainResult.ok) {
      expect(nonPlainResult.fieldErrors.patch).toBeDefined();
      expect(nonPlainResult.params).toEqual(previous);
    }
  });
});
