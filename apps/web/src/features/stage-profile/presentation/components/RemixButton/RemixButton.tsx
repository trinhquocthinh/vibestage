import './RemixButton.css';

export interface RemixButtonProps {
  readonly sceneId: string;
  readonly sceneTitle: string;
  readonly allowRemix: boolean;
  readonly isPending: boolean;
  readonly disabled: boolean;
  readonly error: string | null;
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
  onClick,
}: RemixButtonProps) {
  if (!allowRemix) return null;

  return (
    <div className="vs-remix-wrap">
      <button
        type="button"
        className="vs-remix-btn"
        aria-label={`Remix ${sceneTitle}`}
        aria-busy={isPending || undefined}
        data-testid={`public-stage-remix-${sceneId}`}
        disabled={disabled || isPending}
        onClick={onClick}
      >
        <span className="vs-remix-btn__icon" aria-hidden="true">
          {isPending ? '◌' : '↻'}
        </span>
        <span>{isPending ? 'Remixing...' : 'Remix'}</span>
      </button>
      {error ? (
        <p className="vs-remix-err" role="alert" data-testid={`public-stage-remix-error-${sceneId}`}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
