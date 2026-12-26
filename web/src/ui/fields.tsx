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
}

export function NumField({ label, unit, value, onChange, step = 1, precision = 4, min, max }: NumFieldProps) {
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
    const normalized = raw.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/−/g, '-').replace(/٫/g, '.');
    if (normalized.trim() === '' || normalized === '-' || normalized === '.' || normalized === '-.') return;
    const parsed = Number(normalized);
    if (!Number.isFinite(parsed)) return;
    onChange(clampValue(parsed));
  };

  return (
    <label className="field">
      <span className="field-label">
        {label}
        {unit ? <span className="field-unit">{unit}</span> : null}
      </span>
      <input
        className="field-input"
        dir="ltr"
        inputMode="decimal"
        value={text}
        step={step}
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
}

export function Segmented<T extends string>({ options, value, onChange }: SegmentedProps<T>) {
  return (
    <div className="segmented" role="tablist">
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
