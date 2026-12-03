import { EN_STAGE_MESSAGES, type InterfaceLocale } from '@vibestage/contracts/i18n';
import { createWebTranslator } from '@web/shared/i18n/webI18n.js';
import './RemixButton.css';

export interface RemixButtonProps {
  readonly sceneId: string;
  readonly sceneTitle: string;
  readonly allowRemix: boolean;
  readonly isPending: boolean;
  readonly disabled: boolean;
  readonly error: string | null;
  readonly locale?: InterfaceLocale | undefined;
  readonly onClick: () => void;
}

// Nút Remix tinh gọn gắn trên chân khối StageBlock công khai; ẩn hoàn toàn khi allowRemix = false (SPEC-009, BR-032, TC-028).
export function RemixButton({
  sceneId,
  sceneTitle,
  allowRemix,
  isPending,
  disabled,
  error,
  locale,
  onClick,
}: RemixButtonProps) {
  if (!allowRemix) return null;
  const tStage = createWebTranslator(EN_STAGE_MESSAGES, locale);

  return (
    <div className="vs-remix-wrap">
      <button
        type="button"
        className="vs-remix-btn"
        aria-label={tStage('remixAriaLabel', { title: sceneTitle })}
        aria-busy={isPending || undefined}
        data-testid={`public-stage-remix-${sceneId}`}
        disabled={disabled || isPending}
        onClick={onClick}
      >
        <span className="vs-remix-btn__icon" aria-hidden="true">
          {isPending ? '◌' : '↻'}
        </span>
        <span>{isPending ? tStage('remixingButton') : tStage('remixButton')}</span>
      </button>
      {error ? (
        <p className="vs-remix-err" role="alert" data-testid={`public-stage-remix-error-${sceneId}`}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
