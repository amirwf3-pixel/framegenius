import { useEffect, useId, useState, type ReactNode } from 'react';
import { editable, parseNumberInput } from '../lib/format';

interface NumFieldProps {
  label: string;
  unit?: string;
  value: number;
  onChange: (value: number) => void;
  step?: number;
  precision?: number;
  min?: number;
  max?: number;
  hint?: string;
  invalid?: boolean;
  disabled?: boolean;
  compact?: boolean;
}

export function NumField({
  label,
  unit,
  value,
  onChange,
  step = 1,
  precision = 4,
  min,
  max,
  hint,
  invalid,
  disabled,
  compact,
}: NumFieldProps) {
  const [text, setText] = useState(() => editable(value, precision));
  const [error, setError] = useState<string | null>(null);
  const errorId = useId();

  useEffect(() => {
    setText((current) => {
      const parsed = parseNumberInput(current);
      if (parsed.value !== null && Math.abs(parsed.value - value) < 1e-9) return current;
      return editable(value, precision);
    });
    setError(null);
  }, [value, precision]);

  const commit = (raw: string) => {
    const parsed = parseNumberInput(raw, min, max);
    if (parsed.error || parsed.value === null) {
      setError(parsed.error ?? 'عدد معتبر وارد کنید.');
      return;
    }
    setError(null);
    onChange(parsed.value);
  };

  const hasError = Boolean(error) || Boolean(invalid);

  return (
    <label className={`field ${compact ? 'is-compact' : ''} ${hasError ? 'is-invalid' : ''}`} title={hint}>
      <span className="field-label">
        <span className="field-label-text">{label}</span>
        {unit ? <span className="field-unit">{unit}</span> : null}
      </span>
      <input
        className="field-input"
        dir="ltr"
        inputMode="decimal"
        value={text}
        step={step}
        disabled={disabled}
        aria-invalid={hasError ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={(event) => {
          const raw = event.target.value;
          setText(raw);
          commit(raw);
        }}
        onBlur={() => {
          if (!error) setText(editable(value, precision));
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
        }}
      />
      {error ? (
        <span id={errorId} className="field-error" role="alert">
          {error}
        </span>
      ) : null}
    </label>
  );
}

interface TextFieldProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  dir?: 'rtl' | 'ltr';
  hint?: string;
  maxLength?: number;
  multiline?: boolean;
}

export function TextField({ label, value, onChange, placeholder, dir = 'rtl', hint, maxLength, multiline }: TextFieldProps) {
  return (
    <label className="field" title={hint}>
      {label ? <span className="field-label"><span className="field-label-text">{label}</span></span> : null}
      {multiline ? (
        <textarea
          className="field-input field-text field-textarea"
          dir={dir}
          rows={2}
          value={value}
          placeholder={placeholder}
          maxLength={maxLength}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <input
          className="field-input field-text"
          dir={dir}
          value={value}
          placeholder={placeholder}
          maxLength={maxLength}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </label>
  );
}

interface SelectFieldProps {
  label?: string;
  ariaLabel?: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
  hint?: string;
  disabled?: boolean;
}

export function SelectField({ label, ariaLabel, value, options, onChange, hint, disabled }: SelectFieldProps) {
  return (
    <label className="field" title={hint}>
      {label ? <span className="field-label"><span className="field-label-text">{label}</span></span> : null}
      <select
        className="field-input field-select"
        aria-label={ariaLabel}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </label>
  );
}

interface ToggleProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  accent?: string;
  hint?: string;
}

export function Toggle({ label, checked, onChange, accent, hint }: ToggleProps) {
  return (
    <button
      type="button"
      className={`toggle ${checked ? 'is-on' : ''}`}
      aria-pressed={checked}
      title={hint}
      onClick={() => onChange(!checked)}
      style={accent ? ({ '--toggle-accent': accent } as React.CSSProperties) : undefined}
    >
      <span className="toggle-dot" />
      <span>{label}</span>
    </button>
  );
}

interface SegmentedProps<T extends string> {
  options: Array<{ value: T; label: string; icon?: ReactNode }>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
}

export function Segmented<T extends string>({ options, value, onChange, ariaLabel }: SegmentedProps<T>) {
  return (
    <div className="segmented" role="tablist" aria-label={ariaLabel}>
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          role="tab"
          aria-selected={opt.value === value}
          title={opt.label}
          aria-label={opt.label}
          className={opt.value === value ? 'is-active' : ''}
          onClick={() => onChange(opt.value)}
        >
          {opt.icon}
          {opt.label}
        </button>
      ))}
    </div>
  );
}

interface CheckChipProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function CheckChip({ label, checked, onChange }: CheckChipProps) {
  return (
    <label className={`check-chip ${checked ? 'is-on' : ''}`}>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span className="check-box" aria-hidden="true" />
      <span>{label}</span>
    </label>
  );
}
