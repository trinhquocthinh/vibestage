import { EN_STAGE_MESSAGES, type InterfaceLocale } from '@vibestage/contracts/i18n';
import type { PublicStageBlockDto } from '@vibestage/contracts/public';
import { createWebTranslator } from '@web/shared/i18n/webI18n.js';
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { resolveSafeBlockLink, resolveSafePosterUrl } from '../../../application/orchestratePublicStage.js';
import type {
  PublicStageWebGLHandle,
  PublicStageWebGLPort,
} from '../../../application/ports/publicStagePort.js';
import { RemixButton } from '../RemixButton/RemixButton.js';
import './LazySceneTile.css';

export interface LazySceneTileProps {
  readonly block: PublicStageBlockDto;
  readonly isHero: boolean;
  readonly isActive: boolean;
  readonly prefersReducedMotion: boolean;
  readonly webglPort: PublicStageWebGLPort;
  readonly locale?: InterfaceLocale | undefined;
  readonly onTileRef: (blockId: string, element: HTMLElement | null) => void;
  readonly onPrefer: (blockId: string) => void;
  readonly onContextLost: (blockId: string) => void;
  readonly onRemix?: ((block: PublicStageBlockDto) => void) | undefined;
  readonly isRemixing?: boolean | undefined;
  readonly remixDisabled?: boolean | undefined;
  readonly remixError?: string | null | undefined;
}

function observeTileResize(container: HTMLElement, handle: PublicStageWebGLHandle): ResizeObserver | null {
  if (typeof ResizeObserver === 'undefined') return null;
  const observer = new ResizeObserver((entries) => {
    const rect = entries[0]?.contentRect;
    if (rect && rect.width > 0 && rect.height > 0) handle.resize(rect.width, rect.height);
  });
  observer.observe(container);
  return observer;
}

function forwardTilePointer(e: PointerEvent<HTMLDivElement>, handle: PublicStageWebGLHandle | null): void {
  if (!handle) return;
  const rect = e.currentTarget.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  handle.updatePointer(
    ((e.clientX - rect.left) / rect.width) * 2 - 1,
    -(((e.clientY - rect.top) / rect.height) * 2 - 1),
  );
}

function useActiveWebglMount({
  shouldMount,
  block,
  webglPort,
  onContextLost,
}: {
  readonly shouldMount: boolean;
  readonly block: PublicStageBlockDto;
  readonly webglPort: PublicStageWebGLPort;
  readonly onContextLost: (blockId: string) => void;
}) {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<PublicStageWebGLHandle | null>(null);
  const [liveBlockId, setLiveBlockId] = useState<string | null>(null);

  useEffect(() => {
    const container = overlayRef.current;
    if (!shouldMount || !container) return;

    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;
    const clearLive = () => {
      handleRef.current = null;
      setLiveBlockId((prev) => (prev === block.id ? null : prev));
    };

    void webglPort
      .mountTile({
        block,
        container,
        isCancelled: () => cancelled,
        onEvicted: clearLive,
        onContextLost: () => {
          clearLive();
          onContextLost(block.id);
        },
      })
      .then((handle) => {
        if (!handle) return;
        if (cancelled) {
          handle.release();
          return;
        }
        handleRef.current = handle;
        setLiveBlockId(block.id);
        resizeObserver = observeTileResize(container, handle);
      });

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      const active = handleRef.current;
      handleRef.current = null;
      active?.release();
    };
  }, [shouldMount, block, webglPort, onContextLost]);

  return { overlayRef, handleRef, isLive: shouldMount && liveBlockId === block.id };
}

function TileFooter({
  block,
  locale,
  onRemix,
  isRemixing,
  remixDisabled,
  remixError,
}: {
  readonly block: PublicStageBlockDto;
  readonly locale?: InterfaceLocale | undefined;
  readonly onRemix?: ((block: PublicStageBlockDto) => void) | undefined;
  readonly isRemixing: boolean;
  readonly remixDisabled: boolean;
  readonly remixError: string | null;
}) {
  const safeLink = resolveSafeBlockLink(block.targetUrl);
  return (
    <div className="vs-pub-foot">
      <div className="vs-pub-foot__main">
        <h2 className="vs-pub-card-title">{block.title}</h2>
        {safeLink ? (
          <a
            className="vs-pub-card-link"
            href={safeLink.href}
            target={safeLink.external ? '_blank' : undefined}
            rel={safeLink.external ? 'noopener noreferrer' : undefined}
            data-testid={`public-stage-link-${block.sceneId}`}
          >
            <span>{safeLink.label}</span>
            <span aria-hidden="true">{safeLink.external ? '↗' : '→'}</span>
          </a>
        ) : null}
      </div>
      {onRemix ? (
        <RemixButton
          sceneId={block.sceneId}
          sceneTitle={block.title}
          allowRemix={block.allowRemix}
          isPending={isRemixing}
          disabled={remixDisabled}
          error={remixError}
          locale={locale}
          onClick={() => onRemix(block)}
        />
      ) : null}
    </div>
  );
}

function TilePoster({ block, isHero }: { readonly block: PublicStageBlockDto; readonly isHero: boolean }) {
  const safePosterUrl = resolveSafePosterUrl(block.posterUrl);
  if (!safePosterUrl) {
    return (
      <div className="vs-pub-poster-ph" aria-hidden="true">
        <span className="vs-pub-poster-ring" />
      </div>
    );
  }
  return (
    <img
      className="vs-pub-poster"
      src={safePosterUrl}
      width={block.posterWidth ?? 1080}
      height={block.posterHeight ?? 1350}
      alt={block.title}
      fetchPriority={isHero ? 'high' : undefined}
      loading={isHero ? undefined : 'lazy'}
      decoding="async"
    />
  );
}

// Ô Bento Lazy WebGL cho màn S5 (/stages/:handle): hiển thị ngay ScenePoster và nâng cấp WebGL khi được cấp slot (TC-024, TC-025).
export function LazySceneTile(props: LazySceneTileProps) {
  const { block, isHero, isActive, prefersReducedMotion, webglPort, onTileRef, onPrefer, onContextLost } =
    props;
  const tStage = createWebTranslator(EN_STAGE_MESSAGES, props.locale);
  const hasPoster = Boolean(resolveSafePosterUrl(block.posterUrl));
  const shouldMount = isActive && !prefersReducedMotion;
  const { overlayRef, handleRef, isLive } = useActiveWebglMount({
    shouldMount,
    block,
    webglPort,
    onContextLost,
  });

  const handleArticleRef = useCallback(
    (el: HTMLElement | null) => onTileRef(block.id, el),
    [onTileRef, block.id],
  );

  return (
    <article
      ref={handleArticleRef}
      className={`vs-pub-tile vs-pub-tile--${block.gridSpan}`}
      data-grid-span={block.gridSpan}
      data-testid={`public-stage-block-${block.sceneId}`}
      onPointerEnter={() => onPrefer(block.id)}
      onPointerDown={() => onPrefer(block.id)}
      onFocus={() => onPrefer(block.id)}
    >
      <div
        className="vs-pub-media"
        onPointerMove={(e) => forwardTilePointer(e, handleRef.current)}
        onPointerLeave={() => handleRef.current?.updatePointer(0, 0)}
      >
        <TilePoster block={block} isHero={isHero} />
        {shouldMount ? (
          <div
            ref={overlayRef}
            className={`vs-tile-canvas${isLive ? ' vs-tile-canvas--live' : ''}`}
            aria-hidden={hasPoster || undefined}
            role={hasPoster ? undefined : 'img'}
            aria-label={hasPoster ? undefined : block.title}
            data-testid={`public-stage-canvas-${block.sceneId}`}
          />
        ) : null}
        {isLive ? (
          <span className="vs-tile-live" data-testid={`public-stage-live-${block.sceneId}`}>
            <span className="vs-tile-live__dot" aria-hidden="true" />
            {tStage('live3dBadge')}
          </span>
        ) : null}
      </div>
      <TileFooter
        block={block}
        locale={props.locale}
        onRemix={props.onRemix}
        isRemixing={props.isRemixing ?? false}
        remixDisabled={props.remixDisabled ?? false}
        remixError={props.remixError ?? null}
      />
    </article>
  );
}
