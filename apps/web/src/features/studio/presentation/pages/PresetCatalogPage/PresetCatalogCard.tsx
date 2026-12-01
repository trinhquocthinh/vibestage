import type { PresetCatalogItem } from '../../../application/orchestrateStudioActions.js';
import { formatCategoryLabel } from '../../../application/usePresetCatalog.js';
import './PresetCatalogCard.css';

interface PresetCatalogCardProps {
  readonly preset: PresetCatalogItem;
  readonly onOpenPreset: (preset: PresetCatalogItem) => void;
}

interface PresetStaticPreviewMeta {
  readonly variant: 'tilt' | 'glitch' | 'polaroid' | 'cube' | 'win95' | 'variable' | 'conway' | 'flip';
  readonly badge: string;
  readonly title: string;
  readonly meta: string;
}

function resolveStaticPreviewMeta(preset: PresetCatalogItem): PresetStaticPreviewMeta {
  switch (preset.slug) {
    case 'glitch-kinetic-type':
      return {
        variant: 'glitch',
        badge: 'KINETIC TYPE',
        title: 'SHIP FAST',
        meta: 'RGB OFFSET · SCANLINE',
      };
    case 'polaroid-retro-film':
      return {
        variant: 'polaroid',
        badge: 'ANALOG FRAME',
        title: 'Studio Session 01',
        meta: '35MM GRAIN · WARM MATTE',
      };
    case '3d-cube-showcase':
      return {
        variant: 'cube',
        badge: 'ISOMETRIC 3D',
        title: '4-Face Orbit',
        meta: 'PRO · PBR SPECULAR',
      };
    case 'win95-nostalgia-card':
      return {
        variant: 'win95',
        badge: 'VIBESTAGE_95.EXE',
        title: 'System Ready',
        meta: 'CLASSIC BEVEL · CRT',
      };
    case 'variable-kinetic-font':
      return {
        variant: 'variable',
        badge: 'VARIABLE AXIS',
        title: 'Variable Motion',
        meta: 'WGHT 200-900 · INTER VAR',
      };
    case 'conway-generative-life':
      return {
        variant: 'conway',
        badge: 'B3/S23 AUTOMATA',
        title: 'Conway Matrix',
        meta: 'PRO · PHOSPHOR 60FPS',
      };
    case '3d-profile-flip-card':
      return {
        variant: 'flip',
        badge: 'DUAL-SIDED CARD',
        title: 'Profile Flip 3D',
        meta: 'PRO · FRONT & DOSSIER',
      };
    default:
      return {
        variant: 'tilt',
        badge: 'DESIGN ENGINEER — OPEN',
        title: '3D Glass Tilt Card',
        meta: 'HERO 1080×1350 · RIM #FF5500',
      };
  }
}

function PresetStaticArtwork({ preset }: { readonly preset: PresetCatalogItem }) {
  if (preset.thumbnailUrl) {
    return (
      <img
        className="vs-catalog-card__img"
        src={preset.thumbnailUrl}
        alt={`${preset.name} static HeroKeyframe preview`}
        loading="lazy"
      />
    );
  }
  const preview = resolveStaticPreviewMeta(preset);
  return (
    <div className={`vs-catalog-card__mock vs-catalog-card__mock--${preview.variant}`} aria-hidden="true">
      <div className="vs-catalog-card__mock-frame">
        <span className="vs-catalog-card__mock-badge">{preview.badge}</span>
        <span className="vs-catalog-card__mock-title">{preview.title}</span>
        <span className="vs-catalog-card__mock-meta">{preview.meta}</span>
      </div>
    </div>
  );
}

export function PresetCatalogCard({ preset, onOpenPreset }: PresetCatalogCardProps) {
  const isPro = preset.tier === 'pro';

  return (
    <article className="vs-catalog-card" data-testid={`catalog-card-${preset.slug}`}>
      <div className="vs-catalog-card__media">
        <PresetStaticArtwork preset={preset} />
      </div>
      <div className="vs-catalog-card__body">
        <div className="vs-catalog-card__meta-row">
          <span className="vs-catalog-card__category">{formatCategoryLabel(preset.category)}</span>
          <span className={`vs-catalog-card__tier${isPro ? ' vs-catalog-card__tier--pro' : ''}`}>
            {preset.tier.toUpperCase()}
          </span>
        </div>
        <h2 className="vs-catalog-card__name">{preset.name}</h2>
        <button
          type="button"
          className="vs-catalog-card__cta"
          data-testid={`catalog-open-${preset.slug}`}
          onClick={() => onOpenPreset(preset)}
        >
          {isPro ? 'Preview PRO Preset' : 'Customize in Studio'}
        </button>
      </div>
    </article>
  );
}
