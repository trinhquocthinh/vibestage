import type { ReactNode } from 'react';
import type {
  StudioParamDefinition,
  StudioParamValue,
} from '../../../application/orchestrateStudioActions.js';
import './StudioParameterField.css';

const CURATED_SWATCHES = [
  { hex: '#FF5500', name: 'Signal Persimmon' },
  { hex: '#22D3EE', name: 'Studio Cyan' },
  { hex: '#4ADE80', name: 'Signal Emerald' },
  { hex: '#FBBF24', name: 'Amber Gold' },
  { hex: '#FAFAFA', name: 'Gallery White' },
] as const;

interface StudioParameterFieldProps {
  readonly param: StudioParamDefinition;
  readonly rawValue: StudioParamValue | undefined;
  readonly error: string | undefined;
  readonly onParameterChange: (paramKey: string, rawValue: StudioParamValue) => void;
}

function ParameterFieldShell(props: {
  readonly inputId: string;
  readonly label: string;
  readonly metric: string;
  readonly error: string | undefined;
  readonly children: ReactNode;
}) {
  return (
    <div className="vs-field">
      <div className="vs-field__header">
        <label className="vs-field__label" htmlFor={props.inputId}>
          {props.label}
        </label>
        <span className="vs-mono-metric">{props.metric}</span>
      </div>
      {props.children}
      {props.error ? (
        <p className="vs-field__error" role="alert">
          {props.error}
        </p>
      ) : null}
    </div>
  );
}

function ColorSwatchList(props: {
  readonly label: string;
  readonly colorValue: string;
  readonly onSelect: (hex: string) => void;
}) {
  return (
    <div className="vs-swatches" role="group" aria-label={`${props.label} swatches`}>
      {CURATED_SWATCHES.map((swatch) => {
        const selected = props.colorValue.toUpperCase() === swatch.hex;
        return (
          <button
            key={swatch.hex}
            type="button"
            className={`vs-swatch${selected ? ' vs-swatch--selected' : ''}`}
            aria-label={`${swatch.name} ${swatch.hex}`}
            aria-pressed={selected}
            onClick={() => props.onSelect(swatch.hex)}
          >
            <span className="vs-swatch__dot" style={{ backgroundColor: swatch.hex }} />
          </button>
        );
      })}
    </div>
  );
}

function ColorField(props: {
  readonly inputId: string;
  readonly label: string;
  readonly colorValue: string;
  readonly error: string | undefined;
  readonly onChange: (hex: string) => void;
}) {
  return (
    <ParameterFieldShell
      inputId={props.inputId}
      label={props.label}
      metric={props.colorValue.toUpperCase()}
      error={props.error}
    >
      <ColorSwatchList label={props.label} colorValue={props.colorValue} onSelect={props.onChange} />
      <input
        id={props.inputId}
        type="text"
        className={`vs-input vs-input--mono${props.error ? ' vs-input--error' : ''}`}
        value={props.colorValue}
        placeholder="#FF5500"
        aria-invalid={Boolean(props.error)}
        onChange={(event) => props.onChange(event.target.value)}
      />
    </ParameterFieldShell>
  );
}

function BooleanField(props: {
  readonly inputId: string;
  readonly label: string;
  readonly checked: boolean;
  readonly onToggle: () => void;
}) {
  return (
    <div className="vs-field vs-field--row">
      <label className="vs-field__label" htmlFor={props.inputId}>
        {props.label}
      </label>
      <button
        id={props.inputId}
        type="button"
        role="switch"
        aria-checked={props.checked}
        className={`vs-toggle${props.checked ? ' vs-toggle--on' : ''}`}
        onClick={props.onToggle}
      >
        <span>{props.checked ? 'ON' : 'OFF'}</span>
      </button>
    </div>
  );
}

function NumberField(props: {
  readonly inputId: string;
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly num: number;
  readonly error: string | undefined;
  readonly onChange: (value: number) => void;
}) {
  return (
    <ParameterFieldShell
      inputId={props.inputId}
      label={props.label}
      metric={props.num.toFixed(2)}
      error={props.error}
    >
      <input
        id={props.inputId}
        type="range"
        className="vs-slider"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.num}
        onChange={(event) => props.onChange(Number(event.target.value))}
      />
    </ParameterFieldShell>
  );
}

function StringField(props: {
  readonly inputId: string;
  readonly label: string;
  readonly maxLength: number;
  readonly text: string;
  readonly error: string | undefined;
  readonly onChange: (value: string) => void;
}) {
  return (
    <ParameterFieldShell
      inputId={props.inputId}
      label={props.label}
      metric={`${props.text.length}/${props.maxLength}`}
      error={props.error}
    >
      <input
        id={props.inputId}
        type="text"
        className={`vs-input${props.error ? ' vs-input--error' : ''}`}
        value={props.text}
        aria-invalid={Boolean(props.error)}
        onChange={(event) => props.onChange(event.target.value)}
      />
    </ParameterFieldShell>
  );
}

export function StudioParameterField({
  param,
  rawValue,
  error,
  onParameterChange,
}: StudioParameterFieldProps) {
  const inputId = `studio-param-${param.key}`;
  const onChange = (value: StudioParamValue) => onParameterChange(param.key, value);

  switch (param.type) {
    case 'string':
      return (
        <StringField
          inputId={inputId}
          label={param.label}
          maxLength={param.maxLength}
          text={typeof rawValue === 'string' ? rawValue : param.defaultValue}
          error={error}
          onChange={onChange}
        />
      );
    case 'color':
      return (
        <ColorField
          inputId={inputId}
          label={param.label}
          colorValue={typeof rawValue === 'string' ? rawValue : param.defaultValue}
          error={error}
          onChange={onChange}
        />
      );
    case 'number':
      return (
        <NumberField
          inputId={inputId}
          label={param.label}
          min={param.min}
          max={param.max}
          step={param.step ?? 0.05}
          num={typeof rawValue === 'number' ? rawValue : param.defaultValue}
          error={error}
          onChange={onChange}
        />
      );
    case 'boolean': {
      const checked = typeof rawValue === 'boolean' ? rawValue : param.defaultValue;
      return (
        <BooleanField
          inputId={inputId}
          label={param.label}
          checked={checked}
          onToggle={() => onChange(!checked)}
        />
      );
    }
    default:
      return null;
  }
}
