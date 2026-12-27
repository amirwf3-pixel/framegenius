import { useEffect, useState, type ReactNode } from 'react';
import { editable } from '../lib/format';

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

  useEffect(() => {
    setText((current) => {
      const parsed = Number(current.replace('٫', '.').replace('−', '-'));
      if (current.trim() !== '' && Number.isFinite(parsed) && Math.abs(parsed - value) < 1e-9) return current;
      return editable(value, precision);
    });
  }, [value, precision]);

  const clampValue = (v: number): number => {
    let out = v;
    if (min !== undefined) out = Math.max(min, out);
    if (max !== undefined) out = Math.min(max, out);
    return out;
  };

  const commit = (raw: string) => {
    const normalized = raw
      .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/−/g, '-')
      .replace(/٫/g, '.');
    if (normalized.trim() === '' || normalized === '-' || normalized === '.' || normalized === '-.') return;
    const parsed = Number(normalized);
    if (!Number.isFinite(parsed)) return;
    onChange(clampValue(parsed));
  };

  return (
    <label className={`field ${compact ? 'is-compact' : ''} ${invalid ? 'is-invalid' : ''}`} title={hint}>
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
        aria-invalid={invalid ? true : undefined}
        onChange={(event) => {
          const raw = event.target.value;
          if (/^[-−0-9.,٫]*$/.test(raw)) {
            setText(raw);
            commit(raw);
          }
        }}
        onBlur={() => setText(editable(value, precision))}
        onKeyDown={(event) => {
          if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
        }}
      />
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
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
  hint?: string;
  disabled?: boolean;
}

export function SelectField({ label, value, options, onChange, hint, disabled }: SelectFieldProps) {
  return (
    <label className="field" title={hint}>
      {label ? <span className="field-label"><span className="field-label-text">{label}</span></span> : null}
      <select
        className="field-input field-select"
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
