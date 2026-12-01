import {
  ERROR_CODE,
  HeroKeyframeSchema,
  ParameterGroupsSchema,
  ScenePresetSchema,
  validatePresetMigrationChain,
} from '@vibestage/contracts';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FLIP_CARD_PARAMS,
  FLIP_CARD_HERO_KEYFRAME,
  FLIP_CARD_PARAMETER_GROUPS,
  FLIP_CARD_PRESET,
  FLIP_CARD_PRESET_ID,
  FLIP_CARD_SCHEMA_VERSION,
  FLIP_CARD_SLUG,
  FLIP_CARD_SWATCHES,
  resolveFlipCardParams,
} from './flipCardPreset.js';

describe('flipCardPreset', () => {
  it('khai báo đúng định danh, 4 nhóm tham số (TC-045), Pro tier & ScenePreset hợp lệ (BR-004, BR-049)', () => {
    expect(FLIP_CARD_PRESET_ID).toBe('preset_flip_card');
    expect(FLIP_CARD_SLUG).toBe('3d-profile-flip-card');
    expect(FLIP_CARD_SCHEMA_VERSION).toBe(1);
    expect(FLIP_CARD_SWATCHES).toHaveLength(5);

    expect(ParameterGroupsSchema.safeParse(FLIP_CARD_PARAMETER_GROUPS).success).toBe(true);
    expect(FLIP_CARD_PARAMETER_GROUPS).toHaveLength(4);
    expect(FLIP_CARD_PARAMETER_GROUPS.map((g) => g.key)).toEqual(['front', 'back', 'palette', 'flip']);

    expect(ScenePresetSchema.safeParse(FLIP_CARD_PRESET).success).toBe(true);
    expect(FLIP_CARD_PRESET.tier).toBe('pro');
    expect(FLIP_CARD_PRESET.status).toBe('active');
    expect(FLIP_CARD_PRESET.category).toBe('profile-card');
    expect(FLIP_CARD_PRESET.licenseVerified).toBe(true);
    expect(FLIP_CARD_PRESET.licenseSource).toBe('MIT — VibeStage Original (Fonts: SIL OFL 1.1)');

    expect(HeroKeyframeSchema.safeParse(FLIP_CARD_HERO_KEYFRAME).success).toBe(true);
    expect(
      validatePresetMigrationChain({
        presetId: FLIP_CARD_PRESET_ID,
        targetVersion: FLIP_CARD_SCHEMA_VERSION,
        steps: [],
      }).ok,
    ).toBe(true);
  });

  it('hợp nhất bản vá hợp lệ, hỗ trợ Tiếng Việt có dấu & bỏ qua undefined (TC-003)', () => {
    const res = resolveFlipCardParams(
      {
        profileName: 'NGUYỄN MINH // KỸ SƯ ĐỒ HỌA',
        flipProgress: 1,
        accentColor: '#38BDF8',
        autoFlipSpeed: undefined,
      },
      DEFAULT_FLIP_CARD_PARAMS,
    );

    expect(res.ok).toBe(true);
    expect(res.params).toEqual({
      profileName: 'NGUYỄN MINH // KỸ SƯ ĐỒ HỌA',
      frontRole: DEFAULT_FLIP_CARD_PARAMS.frontRole,
      backHeadline: DEFAULT_FLIP_CARD_PARAMS.backHeadline,
      backTag: DEFAULT_FLIP_CARD_PARAMS.backTag,
      accentColor: '#38BDF8',
      flipProgress: 1,
      autoFlipSpeed: DEFAULT_FLIP_CARD_PARAMS.autoFlipSpeed,
    });
  });

  it('từ chối tham số sai miền, khóa lạ, prototype pollution & non-plain object (TC-004, INFO-E2-03)', () => {
    const previous = { ...DEFAULT_FLIP_CARD_PARAMS };
    const bad = resolveFlipCardParams(
      {
        profileName: 'N'.repeat(41),
        frontRole: 'R'.repeat(37),
        backHeadline: 'B'.repeat(43),
        backTag: 'T'.repeat(35),
        accentColor: 'bad-hex',
        flipProgress: 1.4,
        autoFlipSpeed: -0.2,
      },
      previous,
    );
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errorCode).toBe(ERROR_CODE.ERR_INVALID_SCENE_PARAMETER);
      expect(Object.keys(bad.fieldErrors).sort()).toEqual([
        'accentColor',
        'autoFlipSpeed',
        'backHeadline',
        'backTag',
        'flipProgress',
        'frontRole',
        'profileName',
      ]);
      expect(bad.params).toEqual(previous);
    }

    const unknown = resolveFlipCardParams({ rogueKey: 1 }, previous);
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.fieldErrors.rogueKey).toBeDefined();

    const protoPatch = JSON.parse('{"__proto__":{"polluted":1}}') as Record<string, unknown>;
    const protoRes = resolveFlipCardParams(protoPatch, previous);
    expect(protoRes.ok).toBe(false);
    if (!protoRes.ok)
      expect(Object.prototype.hasOwnProperty.call(protoRes.fieldErrors, '__proto__')).toBe(true);

    const nonPlain = resolveFlipCardParams(new Date() as unknown as Record<string, unknown>, previous);
    expect(nonPlain.ok).toBe(false);
    if (!nonPlain.ok) expect(nonPlain.fieldErrors.patch).toBeDefined();
  });
});
