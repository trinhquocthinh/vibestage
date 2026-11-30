import { useMemo, useState } from 'react';
import type { SocialAspectRatio } from '@vibestage/contracts';
import type { PresetCatalogItem, StudioParamValue } from '../../../application/orchestrateStudioActions.js';
import {
  MAX_CAROUSEL_SLIDES,
  MIN_SOCIAL_SLIDES,
  resolveCopyParameterSlots,
  type SocialSlideCopyDraft,
} from '../../../application/useSocialExporter.js';
import type { ExportModalTab } from './ExportModalChrome.js';
import type { ExportMode } from './ExportSocialKitSettings.js';

function buildInitialSlide(
  preset: PresetCatalogItem,
  baseParameters: Readonly<Record<string, StudioParamValue>>,
): SocialSlideCopyDraft {
  const slots = resolveCopyParameterSlots(preset.parameterGroups);
  const primary = slots.primarySlot ? baseParameters[slots.primarySlot.key] : undefined;
  const secondary = slots.secondarySlot ? baseParameters[slots.secondarySlot.key] : undefined;
  return {
    headline: typeof primary === 'string' ? primary : preset.name,
    roleTag: typeof secondary === 'string' ? secondary : 'OPEN',
    body: '',
  };
}

export function useExportModalDraft(
  preset: PresetCatalogItem,
  baseParameters: Readonly<Record<string, StudioParamValue>>,
  initialTab: ExportModalTab,
  initialMode: ExportMode,
) {
  const initialSlide = useMemo(() => buildInitialSlide(preset, baseParameters), [preset, baseParameters]);
  const [activeTab, setActiveTab] = useState<ExportModalTab>(initialTab);
  const [mode, setMode] = useState<ExportMode>(initialMode);
  const [aspectRatio, setAspectRatio] = useState<SocialAspectRatio>('4:5');
  const [slides, setSlides] = useState<SocialSlideCopyDraft[]>(() => [initialSlide]);
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [proNotice, setProNotice] = useState<string | null>(null);
  const [waitlistJoined, setWaitlistJoined] = useState(false);

  const addSlide = () => {
    setSlides((prev) => {
      if (prev.length >= MAX_CAROUSEL_SLIDES) return prev;
      const idx = prev.length;
      setActiveSlideIndex(idx);
      return [
        ...prev,
        { headline: `Slide ${String(idx + 1).padStart(2, '0')}`, roleTag: initialSlide.roleTag, body: '' },
      ];
    });
  };
  const updateSlide = (idx: number, patch: Partial<SocialSlideCopyDraft>) =>
    setSlides((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  const removeSlide = (idx: number) =>
    setSlides((prev) => (prev.length > MIN_SOCIAL_SLIDES ? prev.filter((_, i) => i !== idx) : prev));

  return {
    initialSlide,
    activeTab,
    setActiveTab,
    mode,
    setMode,
    aspectRatio,
    setAspectRatio,
    slides,
    activeSlideIndex,
    setActiveSlideIndex,
    proNotice,
    setProNotice,
    waitlistJoined,
    setWaitlistJoined,
    addSlide,
    updateSlide,
    removeSlide,
  };
}

export type ExportModalDraft = ReturnType<typeof useExportModalDraft>;
