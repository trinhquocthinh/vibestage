import type { SocialAspectRatio } from '@vibestage/contracts';
import {
  MAX_CAROUSEL_SLIDES,
  MIN_SOCIAL_SLIDES,
  type SocialSlideCopyDraft,
} from '../../../application/useSocialExporter.js';
import { ExportSlideCard } from './ExportSlideCard.js';
import type { ExportMode } from './ExportSocialKitSettings.js';

const RATIO_DIMENSIONS: Readonly<Record<SocialAspectRatio, string>> = {
  '1:1': '1080×1080',
  '4:5': '1080×1350',
  '16:9': '1920×1080',
};

interface CarouselSlideControls {
  readonly slides: readonly SocialSlideCopyDraft[];
  readonly disabled: boolean;
  readonly onSelectSlide: (index: number) => void;
  readonly onUpdateSlide: (index: number, patch: Partial<SocialSlideCopyDraft>) => void;
  readonly onAddSlide: () => void;
  readonly onRemoveSlide: (index: number) => void;
}

interface ExportCarouselSlidesSectionProps extends CarouselSlideControls {
  readonly activeSlideIndex: number;
}

interface ExportPreviewPanelProps {
  readonly mode: ExportMode;
  readonly aspectRatio: SocialAspectRatio;
  readonly presetName: string;
  readonly slides: readonly SocialSlideCopyDraft[];
  readonly activeSlideIndex: number;
}

export function ExportCarouselSlidesSection(props: ExportCarouselSlidesSectionProps) {
  const safeIndex = Math.min(props.activeSlideIndex, Math.max(0, props.slides.length - 1));
  return (
    <section className="vs-slide-editor" aria-label="Carousel slides">
      <div className="vs-slide-editor__header">
        <h3 className="vs-export-label">
          Slides ({props.slides.length} / {MAX_CAROUSEL_SLIDES})
        </h3>
        <span className="vs-slide-editor__hint">
          All slides inherit base palette &amp; lighting from Scene
        </span>
      </div>
      <div className="vs-slide-list">
        {props.slides.map((slide, index) => (
          <ExportSlideCard
            key={index}
            index={index}
            slide={slide}
            isActive={index === safeIndex}
            canRemove={props.slides.length > MIN_SOCIAL_SLIDES && index > 0}
            disabled={props.disabled}
            onSelect={() => props.onSelectSlide(index)}
            onChange={(patch) => props.onUpdateSlide(index, patch)}
            onRemove={() => props.onRemoveSlide(index)}
          />
        ))}
      </div>
      {props.slides.length < 2 ? (
        <p className="vs-slide-empty-hint" data-testid="export-carousel-empty-hint">
          Carousel ZIP requires at least 2 slides. Add another slide to enable ZIP export.
        </p>
      ) : null}
      {props.slides.length < MAX_CAROUSEL_SLIDES ? (
        <button
          type="button"
          className="vs-slide-add-btn"
          data-testid="export-add-slide-btn"
          disabled={props.disabled}
          onClick={props.onAddSlide}
        >
          + Add Slide (max 10)
        </button>
      ) : null}
    </section>
  );
}

export function ExportPreviewPanel(props: ExportPreviewPanelProps) {
  const safeIndex = Math.min(props.activeSlideIndex, Math.max(0, props.slides.length - 1));
  const dims = RATIO_DIMENSIONS[props.aspectRatio];
  const slideLabel = String(safeIndex + 1).padStart(2, '0');
  const previewSlide = props.slides[safeIndex] ?? props.slides[0];
  const manifestSummary =
    props.mode === 'carousel'
      ? `ZIP Archive · ${props.slides.length} PNG slides · ${dims} px · 1 quota credit on success`
      : `Single PNG · ${dims} px · 1x Standard · 1 quota credit on success`;

  return (
    <aside className="vs-export-preview-panel" aria-label="Export preview and manifest">
      <div className="vs-export-preview-panel__head">
        <span className="vs-export-label">Preview · Slide {slideLabel}</span>
        <span className="vs-export-mono">
          {props.aspectRatio} · {dims}
        </span>
      </div>
      <div
        className={`vs-export-frame vs-export-frame--${props.aspectRatio.replace(':', 'x')}`}
        data-testid="export-preview-frame"
      >
        <span className="vs-export-frame__preset">{props.presetName}</span>
        <div className="vs-export-frame__card">
          <span className="vs-export-frame__role">{previewSlide?.roleTag || 'HERO KEYFRAME'}</span>
          <strong className="vs-export-frame__headline">{previewSlide?.headline || props.presetName}</strong>
          {previewSlide?.body ? <p className="vs-export-frame__body">{previewSlide.body}</p> : null}
        </div>
        <span className="vs-export-frame__sig" data-testid="export-preview-signature">
          Made with VibeStage
        </span>
      </div>
      <div className="vs-export-manifest" data-testid="export-manifest-summary">
        <span className="vs-export-manifest__title">Manifest Summary</span>
        <p className="vs-export-manifest__text">{manifestSummary}</p>
      </div>
    </aside>
  );
}
