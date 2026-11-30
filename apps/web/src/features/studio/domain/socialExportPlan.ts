// Hạt nhân miền thuần cho kế hoạch xuất SocialSlide & Carousel ZIP (BR-020, BR-021, TC-015).
import type { StudioParamGroup, StudioParamValue } from './studioState.js';

export const MIN_SOCIAL_SLIDES = 1;
export const MAX_CAROUSEL_SLIDES = 10;
export const MAX_SLIDE_BODY_LENGTH = 500;

export type SocialExportMimeType = 'image/png' | 'image/webp';
export type SocialExportKind = 'single' | 'carousel_zip';
type SocialExporterStatus =
  'idle' | 'authorizing' | 'rendering' | 'packaging' | 'committing' | 'succeeded' | 'error';

export interface SocialSlideCopyDraft {
  readonly headline?: string | undefined;
  readonly roleTag?: string | undefined;
  readonly body?: string | undefined;
}

interface CopyParameterSlot {
  readonly key: string;
  readonly minLength?: number | undefined;
  readonly maxLength: number;
}

export interface ResolvedCopyParameterSlots {
  readonly primarySlot: CopyParameterSlot | null;
  readonly secondarySlot: CopyParameterSlot | null;
}

interface PlannedSocialSlide {
  readonly index: number;
  readonly parameters: Readonly<Record<string, StudioParamValue>>;
  readonly body?: string | undefined;
}

export interface BuildSocialExportPlanInput {
  readonly parameterGroups: readonly StudioParamGroup[];
  readonly baseParameters: Readonly<Record<string, StudioParamValue>>;
  readonly slides: readonly SocialSlideCopyDraft[];
  readonly maxCarouselSlides?: number | undefined;
}

export interface SocialExportPlan {
  readonly kind: SocialExportKind;
  readonly baseParameters: Readonly<Record<string, StudioParamValue>>;
  readonly slots: ResolvedCopyParameterSlots;
  readonly slides: readonly PlannedSocialSlide[];
}

export type BuildSocialExportPlanResult =
  | { readonly ok: true; readonly plan: SocialExportPlan }
  | {
      readonly ok: false;
      readonly errorCode: 'ERR_CAROUSEL_SLIDE_LIMIT' | 'ERR_INVALID_SCENE_PARAMETER';
      readonly errorMessage: string;
      readonly slideIndex?: number | undefined;
      readonly fieldKey?: string | undefined;
    };

export interface SocialExporterState {
  readonly status: SocialExporterStatus;
  readonly currentSlide: number;
  readonly totalSlides: number;
  readonly remainingDailyQuota: number | null;
  readonly lastExportFilename: string | null;
  readonly errorCode: string | null;
  readonly errorMessage: string | null;
}

function collectStringSlots(parameterGroups: readonly StudioParamGroup[]): CopyParameterSlot[] {
  return parameterGroups.flatMap((group) =>
    group.parameters
      .filter((param) => param.type === 'string')
      .map((param) => ({ key: param.key, minLength: param.minLength, maxLength: param.maxLength })),
  );
}

// Ánh xạ khe chữ chính/phụ tương thích cả 5 mẫu cảnh (Tilt, Win95, Glitch, Polaroid, Cube).
export function resolveCopyParameterSlots(
  parameterGroups: readonly StudioParamGroup[],
): ResolvedCopyParameterSlots {
  const stringSlots = collectStringSlots(parameterGroups);
  if (stringSlots.length === 0) return { primarySlot: null, secondarySlot: null };
  const primarySlot =
    stringSlots.find((s) => s.key === 'headline') ??
    stringSlots.find((s) => s.key === 'dialogMessage') ??
    stringSlots[0] ??
    null;
  const rest = primarySlot ? stringSlots.filter((s) => s.key !== primarySlot.key) : [];
  const secondarySlot =
    rest.find((s) => s.key === 'roleTag') ??
    (primarySlot?.key === 'dialogMessage' ? rest.find((s) => s.key === 'windowTitle') : undefined) ??
    rest[0] ??
    null;
  return { primarySlot, secondarySlot };
}

function validateSlotValue(slot: CopyParameterSlot, value: string, slideIndex: number): string | null {
  if (slot.minLength !== undefined && value.length < slot.minLength) {
    return `Trang ${slideIndex + 1}: trường "${slot.key}" cần ít nhất ${slot.minLength} ký tự.`;
  }
  if (value.length > slot.maxLength) {
    return `Trang ${slideIndex + 1}: trường "${slot.key}" vượt quá tối đa ${slot.maxLength} ký tự.`;
  }
  return null;
}

function buildSinglePlannedSlide(
  slide: SocialSlideCopyDraft,
  index: number,
  frozenBase: Readonly<Record<string, StudioParamValue>>,
  slots: ResolvedCopyParameterSlots,
):
  | { readonly ok: true; readonly slide: PlannedSocialSlide }
  | { readonly ok: false; readonly errorMessage: string; readonly fieldKey: string } {
  if (slide.body !== undefined && slide.body.length > MAX_SLIDE_BODY_LENGTH) {
    return {
      ok: false,
      fieldKey: 'body',
      errorMessage: `Trang ${index + 1}: nội dung phụ vượt quá tối đa ${MAX_SLIDE_BODY_LENGTH} ký tự.`,
    };
  }
  const nextParams: Record<string, StudioParamValue> = { ...frozenBase };
  const checks: readonly (readonly [CopyParameterSlot | null, string | undefined])[] = [
    [slots.primarySlot, slide.headline],
    [slots.secondarySlot, slide.roleTag],
  ];
  for (const [slot, val] of checks) {
    if (val !== undefined && slot !== null) {
      const err = validateSlotValue(slot, val, index);
      if (err) return { ok: false, fieldKey: slot.key, errorMessage: err };
      nextParams[slot.key] = val;
    }
  }
  return {
    ok: true,
    slide: {
      index,
      parameters: Object.freeze(nextParams),
      ...(slide.body !== undefined ? { body: slide.body } : {}),
    },
  };
}

// Lập kế hoạch xuất đồng nhất màu/ánh sáng/chuyển động, chỉ ghi đè tối đa 2 khe chữ mỗi trang (BR-021, TC-015).
export function buildSocialExportPlan(input: BuildSocialExportPlanInput): BuildSocialExportPlanResult {
  const limit = input.maxCarouselSlides ?? MAX_CAROUSEL_SLIDES;
  if (input.slides.length < MIN_SOCIAL_SLIDES || input.slides.length > limit) {
    return {
      ok: false,
      errorCode: 'ERR_CAROUSEL_SLIDE_LIMIT',
      errorMessage: `Số trang Carousel phải nằm trong khoảng từ ${MIN_SOCIAL_SLIDES} đến ${limit}.`,
    };
  }
  const frozenBase = Object.freeze({ ...input.baseParameters });
  const slots = resolveCopyParameterSlots(input.parameterGroups);
  const plannedSlides: PlannedSocialSlide[] = [];
  for (let i = 0; i < input.slides.length; i += 1) {
    const built = buildSinglePlannedSlide(input.slides[i]!, i, frozenBase, slots);
    if (!built.ok) {
      return {
        ok: false,
        errorCode: 'ERR_INVALID_SCENE_PARAMETER',
        errorMessage: built.errorMessage,
        slideIndex: i,
        fieldKey: built.fieldKey,
      };
    }
    plannedSlides.push(built.slide);
  }
  return {
    ok: true,
    plan: {
      kind: plannedSlides.length === 1 ? 'single' : 'carousel_zip',
      baseParameters: frozenBase,
      slots,
      slides: Object.freeze(plannedSlides),
    },
  };
}

type S = SocialExporterState;
const INITIAL_EXPORTER_STATE: S = {
  status: 'idle',
  currentSlide: 0,
  totalSlides: 0,
  remainingDailyQuota: null,
  lastExportFilename: null,
  errorCode: null,
  errorMessage: null,
};

export const createInitialSocialExporterState = (): S => ({ ...INITIAL_EXPORTER_STATE });
export const applySocialExportAuthorizing = (s: S, totalSlides: number): S => ({
  ...s,
  status: 'authorizing',
  currentSlide: 0,
  totalSlides,
  errorCode: null,
  errorMessage: null,
});
export const applySocialExportRendering = (
  s: S,
  currentSlide: number,
  totalSlides: number,
  quota?: number,
): S => ({
  ...s,
  status: 'rendering',
  currentSlide,
  totalSlides,
  remainingDailyQuota: quota ?? s.remainingDailyQuota,
});
export const applySocialExportPackaging = (s: S): S => ({ ...s, status: 'packaging' });
export const applySocialExportCommitting = (s: S): S => ({ ...s, status: 'committing' });
export const applySocialExportSuccess = (s: S, filename: string, remainingDailyQuota: number): S => ({
  ...s,
  status: 'succeeded',
  lastExportFilename: filename,
  remainingDailyQuota,
  errorCode: null,
  errorMessage: null,
});
export const applySocialExportError = (s: S, errorCode: string, errorMessage: string): S => ({
  ...s,
  status: 'error',
  remainingDailyQuota: errorCode === 'ERR_DAILY_QUOTA_EXCEEDED' ? 0 : s.remainingDailyQuota,
  errorCode,
  errorMessage,
});
export const applySocialExportReset = (s: S): S => ({
  ...INITIAL_EXPORTER_STATE,
  remainingDailyQuota: s.remainingDailyQuota,
});
