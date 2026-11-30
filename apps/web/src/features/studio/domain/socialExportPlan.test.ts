import { describe, expect, it } from 'vitest';
import type { StudioParamGroup, StudioParamValue } from './studioState.js';
import {
  applySocialExportAuthorizing,
  applySocialExportCommitting,
  applySocialExportError,
  applySocialExportPackaging,
  applySocialExportRendering,
  applySocialExportReset,
  applySocialExportSuccess,
  buildSocialExportPlan,
  createInitialSocialExporterState,
  MAX_CAROUSEL_SLIDES,
  MAX_SLIDE_BODY_LENGTH,
  MIN_SOCIAL_SLIDES,
  resolveCopyParameterSlots,
  type SocialSlideCopyDraft,
} from './socialExportPlan.js';

const str = (key: string, maxLength: number, minLength?: number) =>
  ({ type: 'string', key, label: key, defaultValue: 'OK', maxLength, minLength }) as const;

const TILT_GROUPS: readonly StudioParamGroup[] = [
  { key: 'copy', label: 'Copy', parameters: [str('headline', 56, 2), str('roleTag', 32)] },
  {
    key: 'style',
    label: 'Style',
    parameters: [
      { type: 'color', key: 'accentColor', label: 'Accent', defaultValue: '#FF5500' },
      { type: 'number', key: 'lightIntensity', label: 'Light', defaultValue: 0.95, min: 0.2, max: 1.4 },
    ],
  },
];

const WIN95_GROUPS: readonly StudioParamGroup[] = [
  {
    key: 'window',
    label: 'Window',
    parameters: [str('windowTitle', 32), str('dialogMessage', 64), str('ctaLabel', 18)],
  },
  {
    key: 'palette',
    label: 'Palette',
    parameters: [{ type: 'color', key: 'titleBarColor', label: 'Bar', defaultValue: '#000080' }],
  },
];

const GLITCH_GROUPS: readonly StudioParamGroup[] = [
  { key: 'typography', label: 'Type', parameters: [str('statement', 42), str('monoTag', 32)] },
];
const POLAROID_GROUPS: readonly StudioParamGroup[] = [
  { key: 'story', label: 'Story', parameters: [str('caption', 44), str('dateStamp', 20)] },
];
const CUBE_GROUPS: readonly StudioParamGroup[] = [
  {
    key: 'faces',
    label: 'Faces',
    parameters: [str('primaryTitle', 40), str('secondaryMetric', 32), str('topBadge', 28)],
  },
];

describe('socialExportPlan', () => {
  it('resolveCopyParameterSlots ánh xạ chính xác khe chữ cho cả 5 preset và trường hợp thiếu slot', () => {
    expect(resolveCopyParameterSlots(TILT_GROUPS)).toEqual({
      primarySlot: { key: 'headline', minLength: 2, maxLength: 56 },
      secondarySlot: { key: 'roleTag', minLength: undefined, maxLength: 32 },
    });
    expect(resolveCopyParameterSlots(WIN95_GROUPS)).toEqual({
      primarySlot: { key: 'dialogMessage', minLength: undefined, maxLength: 64 },
      secondarySlot: { key: 'windowTitle', minLength: undefined, maxLength: 32 },
    });
    expect(resolveCopyParameterSlots(GLITCH_GROUPS)).toEqual({
      primarySlot: { key: 'statement', minLength: undefined, maxLength: 42 },
      secondarySlot: { key: 'monoTag', minLength: undefined, maxLength: 32 },
    });
    expect(resolveCopyParameterSlots(POLAROID_GROUPS)).toEqual({
      primarySlot: { key: 'caption', minLength: undefined, maxLength: 44 },
      secondarySlot: { key: 'dateStamp', minLength: undefined, maxLength: 20 },
    });
    expect(resolveCopyParameterSlots(CUBE_GROUPS)).toEqual({
      primarySlot: { key: 'primaryTitle', minLength: undefined, maxLength: 40 },
      secondarySlot: { key: 'secondaryMetric', minLength: undefined, maxLength: 32 },
    });
    expect(resolveCopyParameterSlots([])).toEqual({ primarySlot: null, secondarySlot: null });
  });

  it('buildSocialExportPlan chặn số trang ngoài [1, 10] với ERR_CAROUSEL_SLIDE_LIMIT (TC-015)', () => {
    expect([MIN_SOCIAL_SLIDES, MAX_CAROUSEL_SLIDES, MAX_SLIDE_BODY_LENGTH]).toEqual([1, 10, 500]);
    const baseParameters = { headline: 'Base', roleTag: 'TAG', accentColor: '#FF5500', lightIntensity: 0.95 };
    const expectedErr = {
      ok: false,
      errorCode: 'ERR_CAROUSEL_SLIDE_LIMIT',
      errorMessage: 'Số trang Carousel phải nằm trong khoảng từ 1 đến 10.',
    };
    expect(buildSocialExportPlan({ parameterGroups: TILT_GROUPS, baseParameters, slides: [] })).toEqual(
      expectedErr,
    );
    const elevenSlides = Array.from({ length: 11 }, (_, idx) => ({ headline: `Slide ${idx + 1}` }));
    expect(
      buildSocialExportPlan({ parameterGroups: TILT_GROUPS, baseParameters, slides: elevenSlides }),
    ).toEqual(expectedErr);
  });

  it('buildSocialExportPlan đóng băng baseParameters, kế thừa màu/ánh sáng và chỉ ghi đè khe chữ (BR-021)', () => {
    const mutableBase: Record<string, StudioParamValue> = {
      windowTitle: 'VIBESTAGE_95.EXE',
      dialogMessage: 'Base msg',
      ctaLabel: 'OK',
      titleBarColor: '#000080',
    };
    const maliciousSlide = {
      headline: 'Slide 2 dialog',
      roleTag: 'SLIDE_02.EXE',
      body: 'Ghi chú trang 2.',
      titleBarColor: '#FF0000',
    } as unknown as SocialSlideCopyDraft;

    const single = buildSocialExportPlan({
      parameterGroups: WIN95_GROUPS,
      baseParameters: mutableBase,
      slides: [{ headline: 'Single page' }],
    });
    expect(single.ok && single.plan.kind).toBe('single');

    const carousel = buildSocialExportPlan({
      parameterGroups: WIN95_GROUPS,
      baseParameters: mutableBase,
      slides: [{ headline: 'Slide 1 dialog' }, maliciousSlide],
    });
    mutableBase.titleBarColor = '#111111';

    expect(carousel.ok).toBe(true);
    if (carousel.ok) {
      expect(carousel.plan.kind).toBe('carousel_zip');
      expect(Object.isFrozen(carousel.plan.baseParameters)).toBe(true);
      expect(carousel.plan.baseParameters.titleBarColor).toBe('#000080');
      expect(carousel.plan.slides[0]?.parameters).toEqual({
        windowTitle: 'VIBESTAGE_95.EXE',
        dialogMessage: 'Slide 1 dialog',
        ctaLabel: 'OK',
        titleBarColor: '#000080',
      });
      expect(carousel.plan.slides[1]?.parameters).toEqual({
        windowTitle: 'SLIDE_02.EXE',
        dialogMessage: 'Slide 2 dialog',
        ctaLabel: 'OK',
        titleBarColor: '#000080',
      });
      expect(carousel.plan.slides[1]?.body).toBe('Ghi chú trang 2.');
      expect(Object.isFrozen(carousel.plan.slides[1]?.parameters)).toBe(true);
    }
  });

  it('buildSocialExportPlan kiểm tra minLength/maxLength của slot chữ và giới hạn body <= 500 ký tự', () => {
    const baseParameters = { headline: 'Valid', roleTag: 'OK', accentColor: '#FF5500', lightIntensity: 0.9 };
    const tooShort = buildSocialExportPlan({
      parameterGroups: TILT_GROUPS,
      baseParameters,
      slides: [{ headline: 'A' }],
    });
    expect(tooShort.ok).toBe(false);
    if (!tooShort.ok)
      expect([tooShort.errorCode, tooShort.fieldKey]).toEqual(['ERR_INVALID_SCENE_PARAMETER', 'headline']);

    const tooLongTag = buildSocialExportPlan({
      parameterGroups: TILT_GROUPS,
      baseParameters,
      slides: [{ roleTag: 'R'.repeat(33) }],
    });
    expect(tooLongTag.ok).toBe(false);
    if (!tooLongTag.ok)
      expect([tooLongTag.errorCode, tooLongTag.fieldKey]).toEqual(['ERR_INVALID_SCENE_PARAMETER', 'roleTag']);

    const tooLongBody = buildSocialExportPlan({
      parameterGroups: TILT_GROUPS,
      baseParameters,
      slides: [{ headline: 'Good', body: 'B'.repeat(501) }],
    });
    expect(tooLongBody.ok).toBe(false);
    if (!tooLongBody.ok)
      expect([tooLongBody.errorCode, tooLongBody.fieldKey]).toEqual(['ERR_INVALID_SCENE_PARAMETER', 'body']);

    expect(
      buildSocialExportPlan({
        parameterGroups: TILT_GROUPS,
        baseParameters,
        slides: [{ headline: 'Good', body: 'B'.repeat(500) }],
      }).ok,
    ).toBe(true);
  });

  it('các reducer trạng thái SocialExporter chuyển trạng thái thuần và giữ hạn mức', () => {
    const s1 = applySocialExportAuthorizing(createInitialSocialExporterState(), 3);
    const s2 = applySocialExportRendering(s1, 2, 3, 4);
    const s3 = applySocialExportPackaging(s2);
    const s4 = applySocialExportCommitting(s3);
    const s5 = applySocialExportSuccess(s4, '3d-tilt-card-carousel-1x1.zip', 3);
    const s6Other = applySocialExportError(s5, 'ERR_SOCIAL_EXPORT_FAILED', 'Canvas error.');
    const s6Quota = applySocialExportError(s5, 'ERR_DAILY_QUOTA_EXCEEDED', 'Hết hạn mức ngày.');
    const s7 = applySocialExportReset(s6Quota);

    expect(s1).toMatchObject({ status: 'authorizing', currentSlide: 0, totalSlides: 3 });
    expect(s2).toMatchObject({
      status: 'rendering',
      currentSlide: 2,
      totalSlides: 3,
      remainingDailyQuota: 4,
    });
    expect(s3.status).toBe('packaging');
    expect(s4.status).toBe('committing');
    expect(s5).toMatchObject({
      status: 'succeeded',
      lastExportFilename: '3d-tilt-card-carousel-1x1.zip',
      remainingDailyQuota: 3,
    });
    expect(s6Other).toMatchObject({
      status: 'error',
      errorCode: 'ERR_SOCIAL_EXPORT_FAILED',
      remainingDailyQuota: 3,
    });
    expect(s6Quota).toMatchObject({
      status: 'error',
      errorCode: 'ERR_DAILY_QUOTA_EXCEEDED',
      remainingDailyQuota: 0,
    });
    expect(s7).toMatchObject({ status: 'idle', remainingDailyQuota: 0, errorCode: null });
  });
});
