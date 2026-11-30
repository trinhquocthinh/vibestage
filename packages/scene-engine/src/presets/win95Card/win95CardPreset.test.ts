import {
  ERROR_CODE,
  HeroKeyframeSchema,
  ParameterGroupsSchema,
  ScenePresetSchema,
} from '@vibestage/contracts';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WIN95_CARD_PARAMS,
  resolveWin95CardParams,
  WIN95_CARD_HERO_KEYFRAME,
  WIN95_CARD_PARAMETER_GROUPS,
  WIN95_CARD_PRESET,
  WIN95_CARD_PRESET_ID,
  WIN95_CARD_SCHEMA_VERSION,
  WIN95_CARD_SLUG,
  WIN95_CARD_SWATCHES,
} from './win95CardPreset.js';

describe('win95CardPreset', () => {
  it('khai báo đúng định danh, tier free, 4 nhóm tham số (TC-045) và lược đồ ScenePreset hợp lệ (BR-004)', () => {
    expect(WIN95_CARD_PRESET_ID).toBe('preset_win95_card');
    expect(WIN95_CARD_SLUG).toBe('win95-nostalgia-card');
    expect(WIN95_CARD_SCHEMA_VERSION).toBe(1);
    expect(WIN95_CARD_SWATCHES).toEqual(['#000080', '#FF5500', '#008080', '#4B0082', '#18181B']);

    expect(ParameterGroupsSchema.safeParse(WIN95_CARD_PARAMETER_GROUPS).success).toBe(true);
    expect(WIN95_CARD_PARAMETER_GROUPS).toHaveLength(4);
    expect(WIN95_CARD_PARAMETER_GROUPS.map((g) => g.key)).toEqual(['window', 'palette', 'crt', 'motion']);

    const presetCheck = ScenePresetSchema.safeParse(WIN95_CARD_PRESET);
    expect(presetCheck.success).toBe(true);
    expect(WIN95_CARD_PRESET.tier).toBe('free');
    expect(WIN95_CARD_PRESET.status).toBe('active');
    expect(WIN95_CARD_PRESET.category).toBe('retro-ui');
    expect(WIN95_CARD_PRESET.nameEn).toBe('Win95 Nostalgia Card');
    expect(WIN95_CARD_PRESET.nameVi).toBe('Thẻ hộp thoại Win95 hoài cổ');
    expect(WIN95_CARD_PRESET.licenseVerified).toBe(true);
    expect(WIN95_CARD_PRESET.licenseSource).toBe('MIT — VibeStage Original');
    expect(WIN95_CARD_PRESET.createdAt).toBe('2026-11-29T00:00:00.000Z');
  });

  it('khai báo HeroKeyframe chuẩn xác cho tỷ lệ 1:1 và 4:5 (BR-005)', () => {
    expect(HeroKeyframeSchema.safeParse(WIN95_CARD_HERO_KEYFRAME).success).toBe(true);
    expect(WIN95_CARD_HERO_KEYFRAME).toEqual({
      cameraPosition: [0, 0, 5.8],
      cameraTarget: [0, 0, 0],
      fovDeg: 36,
      presetPose: {
        elapsedSec: 1.4,
        pitchRad: -0.08,
        yawRad: 0.16,
        rollRad: -0.02,
      },
    });
  });

  it('chấp nhận bản vá tham số hợp lệ và bỏ qua trường undefined (TC-003)', () => {
    const result = resolveWin95CardParams(
      {
        windowTitle: 'RETRO_STAGE.EXE',
        titleBarColor: '#008080',
        crtScanline: 0.7,
        floatDepth: undefined,
      },
      DEFAULT_WIN95_CARD_PARAMS,
    );

    expect(result.ok).toBe(true);
    expect(result.params).toEqual({
      windowTitle: 'RETRO_STAGE.EXE',
      dialogMessage: DEFAULT_WIN95_CARD_PARAMS.dialogMessage,
      ctaLabel: DEFAULT_WIN95_CARD_PARAMS.ctaLabel,
      titleBarColor: '#008080',
      crtScanline: 0.7,
      floatDepth: DEFAULT_WIN95_CARD_PARAMS.floatDepth,
    });
  });

  it('từ chối tham số sai miền màu, quá độ dài, ngoài khoảng số hoặc khóa lạ và giữ nguyên previous (TC-004)', () => {
    const previous = {
      windowTitle: 'BOOT.EXE',
      dialogMessage: 'All graphics pipelines online.',
      ctaLabel: 'CONTINUE',
      titleBarColor: '#4B0082',
      crtScanline: 0.3,
      floatDepth: 0.5,
    };

    const bad = resolveWin95CardParams(
      {
        windowTitle: 'W'.repeat(33),
        dialogMessage: 'M'.repeat(65),
        ctaLabel: 'C'.repeat(19),
        titleBarColor: 'navy',
        crtScanline: 1.5,
        floatDepth: -0.2,
      },
      previous,
    );
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errorCode).toBe(ERROR_CODE.ERR_INVALID_SCENE_PARAMETER);
      expect(Object.keys(bad.fieldErrors).sort()).toEqual([
        'crtScanline',
        'ctaLabel',
        'dialogMessage',
        'floatDepth',
        'titleBarColor',
        'windowTitle',
      ]);
      expect(bad.params).toEqual(previous);
      expect(bad.params).not.toBe(previous);
    }

    const unknown = resolveWin95CardParams({ invalidKey: true }, previous);
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) {
      expect(unknown.fieldErrors.invalidKey).toBeDefined();
      expect(unknown.params).toEqual(previous);
    }
  });

  it('chặn payload __proto__ và giá trị không phải plain object', () => {
    const payload = JSON.parse('{"__proto__":{"polluted":1}}') as Record<string, unknown>;
    const res = resolveWin95CardParams(payload, DEFAULT_WIN95_CARD_PARAMS);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errorCode).toBe(ERROR_CODE.ERR_INVALID_SCENE_PARAMETER);
      expect(Object.prototype.hasOwnProperty.call(res.fieldErrors, '__proto__')).toBe(true);
      expect(res.params).toEqual(DEFAULT_WIN95_CARD_PARAMS);
    }
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();

    for (const invalid of [null, ['windowTitle'], 'raw']) {
      const invalidRes = resolveWin95CardParams(
        invalid as unknown as Record<string, unknown>,
        DEFAULT_WIN95_CARD_PARAMS,
      );
      expect(invalidRes.ok).toBe(false);
      if (!invalidRes.ok) {
        expect(invalidRes.fieldErrors.patch).toBeDefined();
        expect(invalidRes.params).toEqual(DEFAULT_WIN95_CARD_PARAMS);
      }
    }
  });
});
