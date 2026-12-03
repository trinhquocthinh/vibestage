import type { MyStageProfileSceneItem } from '@vibestage/contracts';
import { handleSpaLinkClick } from '@web/shared/routing/appRoute.js';
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { getBuilderI18n } from '../../../application/builderI18n.js';
import type {
  StageBuilderQuotaInfo,
  StageBuilderReadyState,
} from '../../../application/orchestrateStageBuilder.js';
import './ScenePickerModal.css';

type PickerFilter = 'all' | 'published' | 'draft';
interface ScenePickerModalProps {
  readonly isOpen: boolean;
  readonly ready: StageBuilderReadyState;
  readonly scenes: readonly MyStageProfileSceneItem[];
  readonly quota: StageBuilderQuotaInfo;
  readonly onSelectScene: (sceneId: string) => void;
  readonly onClose: () => void;
}
const FILTERS = [
  ['all', 'pickerTabAll'],
  ['published', 'pickerTabPublished'],
  ['draft', 'pickerTabDraft'],
] as const;
const FALLBACK_FOCUS_SEL =
  '[data-testid="stage-bento-grid"] button:not(:disabled), [data-testid="stage-bento-grid"] a[href]';
function handleTabArrowKey(
  e: KeyboardEvent<HTMLButtonElement>,
  idx: number,
  onFilter: (next: PickerFilter) => void,
) {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  e.preventDefault();
  const [nextId] = FILTERS[(idx + (e.key === 'ArrowRight' ? 1 : -1) + FILTERS.length) % FILTERS.length]!;
  onFilter(nextId);
  e.currentTarget.parentElement
    ?.querySelector<HTMLButtonElement>(`[data-testid="scene-picker-tab-${nextId}"]`)
    ?.focus();
}
function PickerRowAction(p: {
  readonly scene: MyStageProfileSceneItem;
  readonly inStage: boolean;
  readonly isAtLimit: boolean;
  readonly locked: boolean;
  readonly onAdd: () => void;
  readonly onClose: () => void;
}) {
  const { tb } = getBuilderI18n();
  if (p.scene.status === 'draft') {
    const href = `/scenes/${encodeURIComponent(p.scene.sceneId)}`;
    return (
      <a
        className="vs-picker-link"
        href={href}
        data-testid={`scene-picker-studio-${p.scene.sceneId}`}
        onClick={(e) => {
          p.onClose();
          handleSpaLinkClick(e, href);
        }}
      >
        {tb('pickerEditPublishLink')}
      </a>
    );
  }
  if (p.inStage) {
    return (
      <span className="vs-picker-pill" data-testid={`scene-picker-status-${p.scene.sceneId}`}>
        {tb('inStageBadge')}
      </span>
    );
  }
  const disabledLabel =
    p.scene.status === 'archived_by_downgrade'
      ? tb('proPlanRequiredButton')
      : p.scene.status === 'suspended'
        ? tb('suspendedButton')
        : p.isAtLimit
          ? tb('quotaReachedButton')
          : null;
  if (disabledLabel)
    return (
      <button type="button" className="vs-picker-btn" disabled>
        {disabledLabel}
      </button>
    );
  return (
    <button
      type="button"
      className="vs-picker-btn vs-picker-btn--pri"
      data-testid={`scene-picker-add-${p.scene.sceneId}`}
      disabled={p.locked}
      onClick={p.onAdd}
    >
      {tb('pickerAddToStageButton')}
    </button>
  );
}
const countByFilter = (scenes: readonly MyStageProfileSceneItem[], id: PickerFilter) =>
  id === 'all' ? scenes.length : scenes.filter((s) => s.status === id).length;
function PickerHeaderAndTabs(p: {
  readonly filter: PickerFilter;
  readonly scenes: readonly MyStageProfileSceneItem[];
  readonly quota: StageBuilderQuotaInfo;
  readonly onFilter: (next: PickerFilter) => void;
  readonly onClose: () => void;
}) {
  const { tb } = getBuilderI18n();
  return (
    <>
      <header className="vs-picker-hd">
        <div>
          <h2 id="scene-picker-title" className="vs-picker-title">
            {tb('pickerTitle')}
          </h2>
          <p className="vs-stage-help">{tb('pickerHelp')}</p>
        </div>
        <button
          type="button"
          className="vs-picker-close"
          aria-label={tb('pickerCloseAriaLabel')}
          data-testid="scene-picker-close-btn"
          data-autofocus="true"
          onClick={p.onClose}
        >
          ×
        </button>
      </header>
      <div className="vs-picker-tabs" role="tablist" aria-label={tb('pickerFilterAriaLabel')}>
        {FILTERS.map(([id, key], idx) => (
          <button
            key={id}
            id={`scene-picker-tab-${id}`}
            type="button"
            role="tab"
            aria-selected={p.filter === id}
            aria-controls="scene-picker-panel"
            tabIndex={p.filter === id ? 0 : -1}
            data-testid={`scene-picker-tab-${id}`}
            className={`vs-picker-tab${p.filter === id ? ' vs-picker-tab--on' : ''}`}
            onClick={() => p.onFilter(id)}
            onKeyDown={(e) => handleTabArrowKey(e, idx, p.onFilter)}
          >
            {tb(key)} <span className="vs-picker-tab__n">{countByFilter(p.scenes, id)}</span>
          </button>
        ))}
      </div>
      {p.quota.isAtLimit && (
        <div className="vs-picker-warn" role="alert" data-testid="scene-picker-quota-warning">
          {tb('pickerQuotaWarning', { active: p.quota.activeCount, max: p.quota.effectiveMax })}
        </div>
      )}
    </>
  );
}
function PickerSceneList(
  p: Omit<ScenePickerModalProps, 'isOpen'> & { readonly filtered: readonly MyStageProfileSceneItem[] },
) {
  const { tb } = getBuilderI18n();
  if (p.filtered.length === 0) return <p className="vs-stage-help">{tb('pickerEmptyFilter')}</p>;
  const activeIds = new Set(p.ready.draft.blocks.map((b) => b.sceneId));
  const locked = p.ready.profile?.status === 'suspended';
  return (
    <ul className="vs-picker-list">
      {p.filtered.map((scene) => (
        <li key={scene.sceneId} className="vs-picker-row" data-testid={`scene-picker-row-${scene.sceneId}`}>
          <div className="vs-picker-info">
            <strong className="vs-picker-name">{scene.title}</strong>
            <span className="vs-stage-mono">
              {scene.status.toUpperCase()} · {tb('remixesCount', { count: scene.remixCount })}
            </span>
          </div>
          <PickerRowAction
            scene={scene}
            inStage={activeIds.has(scene.sceneId)}
            isAtLimit={p.quota.isAtLimit}
            locked={locked}
            onAdd={() => {
              p.onSelectScene(scene.sceneId);
              p.onClose();
            }}
            onClose={p.onClose}
          />
        </li>
      ))}
    </ul>
  );
}
function PickerDialogContent(p: Omit<ScenePickerModalProps, 'isOpen'>) {
  const [filter, setFilter] = useState<PickerFilter>('all');
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const backdropDownRef = useRef(false);
  useEffect(() => {
    const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    if (dialog && typeof dialog.showModal === 'function' && !dialog.open) dialog.showModal();
    dialog?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => {
      if (dialog && dialog.open && typeof dialog.close === 'function') dialog.close();
      if (prevFocus?.isConnected) prevFocus.focus();
      else document.querySelector<HTMLElement>(FALLBACK_FOCUS_SEL)?.focus();
    };
  }, []);
  const filtered = p.scenes.filter((s) => (filter === 'all' ? true : s.status === filter));
  const onBackdropClick = (e: MouseEvent<HTMLDialogElement>) => {
    const startedOnBackdrop = backdropDownRef.current;
    backdropDownRef.current = false;
    if (startedOnBackdrop && e.target === e.currentTarget) p.onClose();
  };
  return (
    <dialog
      ref={dialogRef}
      className="vs-picker-dialog"
      aria-labelledby="scene-picker-title"
      data-testid="scene-picker-modal"
      onCancel={(e) => {
        e.preventDefault();
        p.onClose();
      }}
      onPointerDown={(e) => {
        backdropDownRef.current = e.target === e.currentTarget;
      }}
      onClick={onBackdropClick}
    >
      <div className="vs-picker-panel">
        <PickerHeaderAndTabs
          filter={filter}
          scenes={p.scenes}
          quota={p.quota}
          onFilter={setFilter}
          onClose={p.onClose}
        />
        <div
          id="scene-picker-panel"
          className="vs-picker-body"
          role="tabpanel"
          aria-labelledby={`scene-picker-tab-${filter}`}
        >
          <PickerSceneList {...p} filtered={filtered} />
        </div>
      </div>
    </dialog>
  );
}
// Hộp thoại chọn Scene đã công bố gắn vào lưới Bento (native <dialog>, chuẩn A11y Escape & trả focus).
export function ScenePickerModal({ isOpen, ...rest }: ScenePickerModalProps) {
  return isOpen ? <PickerDialogContent {...rest} /> : null;
}
