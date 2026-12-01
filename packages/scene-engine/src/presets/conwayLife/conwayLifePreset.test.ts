import {
  ERROR_CODE,
  HeroKeyframeSchema,
  ParameterGroupsSchema,
  ScenePresetSchema,
  validatePresetMigrationChain,
} from '@vibestage/contracts';
import { describe, expect, it } from 'vitest';
import { createConwayAutomaton, stepB3S23Raw } from './conwayAutomaton.js';
import {
  CONWAY_LIFE_HERO_KEYFRAME,
  CONWAY_LIFE_PARAMETER_GROUPS,
  CONWAY_LIFE_PRESET,
  CONWAY_LIFE_PRESET_ID,
  CONWAY_LIFE_SCHEMA_VERSION,
  CONWAY_LIFE_SLUG,
  CONWAY_LIFE_SWATCHES,
  DEFAULT_CONWAY_LIFE_PARAMS,
  resolveConwayLifeParams,
} from './conwayLifePreset.js';

describe('conwayLifePreset & conwayAutomaton', () => {
  it('khai báo đúng định danh, 4 nhóm tham số, Pro tier & ScenePreset hợp lệ (BR-004, TC-045)', () => {
    expect(CONWAY_LIFE_PRESET_ID).toBe('preset_conway_life');
    expect(CONWAY_LIFE_SLUG).toBe('conway-generative-life');
    expect(CONWAY_LIFE_SCHEMA_VERSION).toBe(1);
    expect(CONWAY_LIFE_SWATCHES).toHaveLength(5);

    expect(ParameterGroupsSchema.safeParse(CONWAY_LIFE_PARAMETER_GROUPS).success).toBe(true);
    expect(CONWAY_LIFE_PARAMETER_GROUPS).toHaveLength(4);
    expect(CONWAY_LIFE_PARAMETER_GROUPS.map((g) => g.key)).toEqual([
      'overlay',
      'automaton',
      'palette',
      'optics',
    ]);

    expect(ScenePresetSchema.safeParse(CONWAY_LIFE_PRESET).success).toBe(true);
    expect(CONWAY_LIFE_PRESET.tier).toBe('pro');
    expect(CONWAY_LIFE_PRESET.status).toBe('active');
    expect(CONWAY_LIFE_PRESET.category).toBe('generative-grid');
    expect(CONWAY_LIFE_PRESET.licenseVerified).toBe(true);
    expect(CONWAY_LIFE_PRESET.licenseSource).toBe('MIT — VibeStage Original (Fonts: SIL OFL 1.1)');

    expect(HeroKeyframeSchema.safeParse(CONWAY_LIFE_HERO_KEYFRAME).success).toBe(true);
    expect(
      validatePresetMigrationChain({
        presetId: CONWAY_LIFE_PRESET_ID,
        targetVersion: CONWAY_LIFE_SCHEMA_VERSION,
        steps: [],
      }).ok,
    ).toBe(true);
  });

  it('hợp nhất bản vá hợp lệ, hỗ trợ Tiếng Việt & từ chối lỗi biên/prototype pollution (TC-003, TC-004)', () => {
    const valid = resolveConwayLifeParams(
      {
        headline: 'HỆ THỐNG TỰ TRỊ CONWAY',
        cellColor: '#FF5500',
        simulationSpeed: 10,
        glowStrength: undefined,
      },
      DEFAULT_CONWAY_LIFE_PARAMS,
    );
    expect(valid.ok).toBe(true);
    expect(valid.params.headline).toBe('HỆ THỐNG TỰ TRỊ CONWAY');
    expect(valid.params.glowStrength).toBe(DEFAULT_CONWAY_LIFE_PARAMS.glowStrength);

    const previous = { ...DEFAULT_CONWAY_LIFE_PARAMS };
    const bad = resolveConwayLifeParams(
      {
        headline: 'H'.repeat(45),
        statusTag: 'S'.repeat(33),
        cellColor: 'green',
        cellDensity: 0.05,
        simulationSpeed: 20,
        glowStrength: 2.0,
      },
      previous,
    );
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.errorCode).toBe(ERROR_CODE.ERR_INVALID_SCENE_PARAMETER);
      expect(Object.keys(bad.fieldErrors).sort()).toEqual([
        'cellColor',
        'cellDensity',
        'glowStrength',
        'headline',
        'simulationSpeed',
        'statusTag',
      ]);
      expect(bad.params).toEqual(previous);
    }

    const protoPatch = JSON.parse('{"__proto__":{"polluted":true}}') as Record<string, unknown>;
    const protoRes = resolveConwayLifeParams(protoPatch, previous);
    expect(protoRes.ok).toBe(false);
    if (!protoRes.ok)
      expect(Object.prototype.hasOwnProperty.call(protoRes.fieldErrors, '__proto__')).toBe(true);

    const nonPlain = resolveConwayLifeParams(new Date() as unknown as Record<string, unknown>, previous);
    expect(nonPlain.ok).toBe(false);
    if (!nonPlain.ok) expect(nonPlain.fieldErrors.patch).toBeDefined();
  });

  it('thực thi chính xác luật B3/S23 (blinker, tuổi tế bào), tái sử dụng buffer & tự phục hồi khi suy tàn', () => {
    const cols = 5;
    const rows = 5;
    const curCells = new Uint8Array(cols * rows);
    const curAges = new Uint8Array(cols * rows);
    const nextCells = new Uint8Array(cols * rows);
    const nextAges = new Uint8Array(cols * rows);

    for (const col of [1, 2, 3]) {
      const idx = 2 * cols + col;
      curCells[idx] = 1;
      curAges[idx] = 1;
    }

    const gen1 = stepB3S23Raw(cols, rows, curCells, curAges, nextCells, nextAges);
    expect(gen1.aliveCount).toBe(3);
    expect([nextCells[1 * cols + 2], nextCells[2 * cols + 2], nextCells[3 * cols + 2]]).toEqual([1, 1, 1]);
    expect(nextAges[2 * cols + 2]).toBe(2);
    expect(nextAges[1 * cols + 2]).toBe(1);

    const gen2 = stepB3S23Raw(cols, rows, nextCells, nextAges, curCells, curAges);
    expect(gen2.aliveCount).toBe(3);
    expect([curCells[2 * cols + 1], curCells[2 * cols + 2], curCells[2 * cols + 3]]).toEqual([1, 1, 1]);
    expect(curAges[2 * cols + 2]).toBe(3);

    const a = createConwayAutomaton(0.32, 'SEED DEMO');
    const b = createConwayAutomaton(0.32, 'SEED DEMO');
    expect(a.snapshot().cells).toEqual(b.snapshot().cells);

    const buf0 = a.snapshot().cells;
    const step1Buf = a.step().cells;
    const step2Buf = a.step().cells;
    expect(step2Buf).toBe(buf0);
    expect(step1Buf).not.toBe(buf0);

    step2Buf.fill(0);
    const recovered = a.step();
    expect(recovered.cells.some((v) => v === 1)).toBe(true);
  });
});
