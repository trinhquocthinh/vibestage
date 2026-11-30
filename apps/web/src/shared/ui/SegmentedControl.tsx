import type { KeyboardEvent } from 'react';
import './SegmentedControl.css';

export interface SegmentedOption<TValue extends string> {
  readonly value: TValue;
  readonly label: string;
  readonly sublabel?: string | undefined;
  readonly badge?: string | undefined;
  readonly locked?: boolean | undefined;
  readonly testId?: string | undefined;
}

interface SegmentedControlProps<TValue extends string> {
  readonly ariaLabel: string;
  readonly options: readonly SegmentedOption<TValue>[];
  readonly value: TValue;
  readonly disabled?: boolean | undefined;
  readonly compact?: boolean | undefined;
  readonly onChange: (value: TValue) => void;
  readonly onLockedSelect?: ((option: SegmentedOption<TValue>) => void) | undefined;
}

function SegmentedItemButton<TValue extends string>(props: {
  readonly option: SegmentedOption<TValue>;
  readonly isSelected: boolean;
  readonly isTabTarget: boolean;
  readonly disabled: boolean;
  readonly onSelect: () => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
}) {
  const { option, isSelected, isTabTarget, disabled } = props;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={isSelected}
      tabIndex={isTabTarget ? 0 : -1}
      disabled={disabled}
      data-testid={option.testId}
      className={`vs-segmented__item${isSelected ? ' vs-segmented__item--active' : ''}${
        option.locked ? ' vs-segmented__item--locked' : ''
      }`}
      onClick={props.onSelect}
      onKeyDown={props.onKeyDown}
    >
      <span className="vs-segmented__label">{option.label}</span>
      {option.sublabel ? <span className="vs-segmented__sub">{option.sublabel}</span> : null}
      {option.badge ? <span className="vs-segmented__badge">{option.badge}</span> : null}
    </button>
  );
}

export function SegmentedControl<TValue extends string>({
  ariaLabel,
  options,
  value,
  disabled = false,
  compact = false,
  onChange,
  onLockedSelect,
}: SegmentedControlProps<TValue>) {
  const hasSelected = options.some((option) => option.value === value && !option.locked);

  const selectOption = (option: SegmentedOption<TValue>) => {
    if (disabled) return;
    if (option.locked) {
      onLockedSelect?.(option);
      return;
    }
    onChange(option.value);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (disabled || options.length === 0) return;
    const isNext = event.key === 'ArrowRight' || event.key === 'ArrowDown';
    const isPrev = event.key === 'ArrowLeft' || event.key === 'ArrowUp';
    if (!isNext && !isPrev) return;
    event.preventDefault();
    const nextIndex = (index + (isNext ? 1 : -1) + options.length) % options.length;
    const radios = event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    radios?.[nextIndex]?.focus();
    const nextOption = options[nextIndex];
    if (nextOption) selectOption(nextOption);
  };

  return (
    <div
      className={`vs-segmented${compact ? ' vs-segmented--compact' : ''}`}
      role="radiogroup"
      aria-label={ariaLabel}
    >
      {options.map((option, index) => {
        const isSelected = option.value === value && !option.locked;
        return (
          <SegmentedItemButton
            key={option.value}
            option={option}
            isSelected={isSelected}
            isTabTarget={isSelected || (!hasSelected && index === 0)}
            disabled={disabled}
            onSelect={() => selectOption(option)}
            onKeyDown={(event) => handleKeyDown(event, index)}
          />
        );
      })}
    </div>
  );
}
