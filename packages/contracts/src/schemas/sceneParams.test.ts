import { describe, expect, it } from 'vitest';
import { ERROR_CODE } from '../enums/errorCode.js';
import {
  extractDefaultSceneParameters,
  HexColorSchema,
  ParameterGroupsSchema,
  SceneParameterValueMapSchema,
  validateSceneParameters,
  type ParameterGroups,
  type SceneParameterValueMap,
} from './sceneParams.js';

function createValidParameterGroups(): ParameterGroups {
  return [
    {
      key: 'content',
      label: 'Nội dung',
      parameters: [
        { type: 'string', key: 'headline', label: 'Tiêu đề', defaultValue: 'VibeStage', maxLength: 80 },
        {
          type: 'media_asset',
          key: 'avatarAssetId',
          label: 'Ảnh đại diện',
          defaultValue: '',
          maxBytes: 5_242_880,
        },
      ],
    },
    {
      key: 'palette',
      label: 'Bảng màu',
      parameters: [
        { type: 'color', key: 'accentColor', label: 'Màu nhấn', defaultValue: '#FF5500' },
        { type: 'boolean', key: 'glossyFinish', label: 'Phủ bóng', defaultValue: true },
      ],
    },
    {
      key: 'lighting',
      label: 'Ánh sáng',
      parameters: [
        { type: 'number', key: 'lightIntensity', label: 'Độ sáng', defaultValue: 0.75, min: 0, max: 1 },
      ],
    },
  ];
}

describe('extractDefaultSceneParameters', () => {
  it('trích xuất chính xác bản đồ giá trị mặc định từ toàn bộ nhóm tham số', () => {
    const defaults = extractDefaultSceneParameters(createValidParameterGroups());
    expect(defaults).toEqual({
      headline: 'VibeStage',
      avatarAssetId: '',
      accentColor: '#FF5500',
      glossyFinish: true,
      lightIntensity: 0.75,
    });
    expect(SceneParameterValueMapSchema.safeParse(defaults).success).toBe(true);
  });
});

describe('validateSceneParameters (TC-003, TC-004)', () => {
  it('TC-003: chấp nhận đầy đủ giá trị hợp lệ (string, color, number, boolean, media_asset)', () => {
    const groups = createValidParameterGroups();
    const previousValid = extractDefaultSceneParameters(groups);
    const candidate: SceneParameterValueMap = {
      headline: 'Hello VibeStage',
      avatarAssetId: 'ast_01JABC123',
      accentColor: '#00aaff',
      glossyFinish: false,
      lightIntensity: 0.75,
    };

    expect(validateSceneParameters(groups, candidate, previousValid)).toEqual({ ok: true, value: candidate });
    expect(HexColorSchema.safeParse('#00aaff').success).toBe(true);
  });

  it('TC-004: từ chối giá trị sai miền, __proto__ và path traversal; giữ nguyên previousValidParameters', () => {
    const groups = createValidParameterGroups();
    const previousValid = extractDefaultSceneParameters(groups);
    const snapshotBefore = { ...previousValid };

    const result = validateSceneParameters(
      groups,
      {
        headline: 'A'.repeat(120),
        accentColor: 'not-a-hex',
        glossyFinish: true,
        lightIntensity: 2.5,
        unknownKey: 'injected',
      },
      previousValid,
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errorCode).toBe(ERROR_CODE.ERR_INVALID_SCENE_PARAMETER);
      expect(result.previousValidParameters).toEqual(snapshotBefore);
      expect(result.previousValidParameters).not.toBe(previousValid);
      expect(Object.keys(result.fieldErrors)).toEqual(
        expect.arrayContaining(['headline', 'avatarAssetId', 'accentColor', 'lightIntensity', 'unknownKey']),
      );
      result.previousValidParameters.headline = 'mutated';
    }
    expect(previousValid).toEqual(snapshotBefore);

    const protoOnly = JSON.parse(
      '{"headline":"VibeStage","avatarAssetId":"","accentColor":"#FF5500","glossyFinish":true,"lightIntensity":0.75,"__proto__":"x"}',
    ) as Record<string, unknown>;
    const protoRes = validateSceneParameters(groups, protoOnly, previousValid);
    expect(protoRes.ok).toBe(false);
    if (!protoRes.ok) {
      expect(Object.prototype.hasOwnProperty.call(protoRes.fieldErrors, '__proto__')).toBe(true);
    }

    const traversalRes = validateSceneParameters(
      groups,
      { ...previousValid, avatarAssetId: '../secret' },
      previousValid,
    );
    expect(traversalRes.ok).toBe(false);
    if (!traversalRes.ok) expect(traversalRes.fieldErrors.avatarAssetId).toBeDefined();
  });
});

describe('ParameterGroupsSchema (TC-045, BR-002)', () => {
  it('TC-045: chấp nhận từ 3 đến 5 nhóm, mỗi nhóm 1..6 tham số với khóa duy nhất', () => {
    const groups = createValidParameterGroups();
    expect(ParameterGroupsSchema.safeParse(groups).success).toBe(true);

    const fiveGroups = [
      ...groups,
      {
        key: 'motion',
        label: 'Chuyển động',
        parameters: [
          { type: 'number', key: 'motionSensitivity', label: 'Độ nhạy', defaultValue: 0.5, min: 0, max: 1 },
        ],
      },
      {
        key: 'backdrop',
        label: 'Nền cảnh',
        parameters: [{ type: 'color', key: 'bgColor', label: 'Màu nền', defaultValue: '#09090B' }],
      },
    ];
    expect(ParameterGroupsSchema.safeParse(fiveGroups).success).toBe(true);
  });

  it('TC-045: từ chối dưới 3 nhóm, trên 5 nhóm, nhóm sai số tham số, trùng khóa nhóm hoặc trùng khóa tham số', () => {
    const groups = createValidParameterGroups();
    const sixGroups = Array.from({ length: 6 }, (_, i) => ({
      key: `group_${i}`,
      label: `Nhóm ${i}`,
      parameters: [{ type: 'boolean', key: `flag_${i}`, label: `Cờ ${i}`, defaultValue: false }],
    }));
    const sevenParams = Array.from({ length: 7 }, (_, i) => ({
      type: 'boolean',
      key: `extra_${i}`,
      label: `Cờ ${i}`,
      defaultValue: false,
    }));

    expect(ParameterGroupsSchema.safeParse(groups.slice(0, 2)).success).toBe(false);
    expect(ParameterGroupsSchema.safeParse(sixGroups).success).toBe(false);
    const emptyGroup = [{ ...groups[0], parameters: [] }, groups[1], groups[2]];
    const overMaxGroup = [{ ...groups[0], parameters: sevenParams }, groups[1], groups[2]];
    const dupGroupKey = [groups[0], { ...groups[1], key: 'content' }, groups[2]];
    const dupParamKey = [
      groups[0],
      groups[1],
      {
        key: 'lighting',
        label: 'Ánh sáng',
        parameters: [{ type: 'number', key: 'headline', label: 'Trùng', defaultValue: 0.5, min: 0, max: 1 }],
      },
    ];
    for (const invalid of [emptyGroup, overMaxGroup, dupGroupKey, dupParamKey]) {
      expect(ParameterGroupsSchema.safeParse(invalid).success).toBe(false);
    }
  });
});
