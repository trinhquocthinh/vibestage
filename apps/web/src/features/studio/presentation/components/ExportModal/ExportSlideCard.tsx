import type { MouseEvent } from 'react';
import { MAX_SLIDE_BODY_LENGTH, type SocialSlideCopyDraft } from '../../../application/useSocialExporter.js';

interface ExportSlideCardProps {
  readonly index: number;
  readonly slide: SocialSlideCopyDraft;
  readonly isActive: boolean;
  readonly canRemove: boolean;
  readonly disabled: boolean;
  readonly onSelect: () => void;
  readonly onChange: (patch: Partial<SocialSlideCopyDraft>) => void;
  readonly onRemove: () => void;
}

function SlideInputField(props: {
  readonly label: string;
  readonly value: string;
  readonly placeholder: string;
  readonly testId: string;
  readonly disabled: boolean;
  readonly maxLength?: number | undefined;
  readonly onChange: (value: string) => void;
}) {
  return (
    <label className="vs-slide-field">
      <span>{props.label}</span>
      <input
        type="text"
        className="vs-slide-input"
        data-testid={props.testId}
        value={props.value}
        maxLength={props.maxLength}
        disabled={props.disabled}
        placeholder={props.placeholder}
        onChange={(event) => props.onChange(event.target.value)}
      />
    </label>
  );
}

function SlideCardHeader(props: {
  readonly num: string;
  readonly canRemove: boolean;
  readonly disabled: boolean;
  readonly onRemove: () => void;
}) {
  const handleRemove = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    props.onRemove();
  };
  return (
    <div className="vs-slide-card__head">
      <span className="vs-slide-card__title">Slide {props.num}</span>
      {props.canRemove ? (
        <button
          type="button"
          className="vs-slide-card__remove"
          aria-label={`Remove Slide ${props.num}`}
          disabled={props.disabled}
          onClick={handleRemove}
        >
          Remove
        </button>
      ) : props.num === '01' ? (
        <span className="vs-slide-card__anchor">Anchor</span>
      ) : null}
    </div>
  );
}

export function ExportSlideCard(props: ExportSlideCardProps) {
  const num = String(props.index + 1).padStart(2, '0');
  return (
    <div
      className={`vs-slide-card${props.isActive ? ' vs-slide-card--active' : ''}`}
      data-testid={`export-slide-card-${props.index}`}
      onClick={props.onSelect}
      onFocusCapture={props.onSelect}
    >
      <SlideCardHeader
        num={num}
        canRemove={props.canRemove}
        disabled={props.disabled}
        onRemove={props.onRemove}
      />
      <div className="vs-slide-card__grid">
        <SlideInputField
          label="Headline"
          value={props.slide.headline ?? ''}
          placeholder="Scene headline"
          testId={`export-slide-headline-${props.index}`}
          disabled={props.disabled}
          onChange={(headline) => props.onChange({ headline })}
        />
        <SlideInputField
          label="Badge / Role"
          value={props.slide.roleTag ?? ''}
          placeholder="OPEN"
          testId={`export-slide-role-${props.index}`}
          disabled={props.disabled}
          onChange={(roleTag) => props.onChange({ roleTag })}
        />
      </div>
      <SlideInputField
        label="Caption"
        value={props.slide.body ?? ''}
        placeholder={`Optional slide note (max ${MAX_SLIDE_BODY_LENGTH} chars)`}
        testId={`export-slide-body-${props.index}`}
        maxLength={MAX_SLIDE_BODY_LENGTH}
        disabled={props.disabled}
        onChange={(body) => props.onChange({ body })}
      />
    </div>
  );
}
