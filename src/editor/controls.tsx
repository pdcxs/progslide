import type { CSSProperties, ReactNode } from 'react';

export function Field({
  label,
  hint,
  children,
  className = '',
}: {
  label?: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`ui-field ${className}`}>
      {label && <span className="ui-field-label">{label}</span>}
      {children}
      {hint && <span className="ui-field-hint">{hint}</span>}
    </label>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  title?: string;
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  size = 'normal',
}: {
  value: T;
  options: SegmentedOption<T>[];
  onChange: (value: T) => void;
  ariaLabel: string;
  size?: 'normal' | 'compact';
}) {
  return (
    <div className={`segmented segmented-${size}`} role="group" aria-label={ariaLabel}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={option.value === value ? 'is-active' : ''}
          aria-pressed={option.value === value}
          title={option.title}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function RangeControl({
  label,
  value,
  min,
  max,
  step,
  onChange,
  display,
  ariaLabel,
}: {
  label?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  display: ReactNode;
  ariaLabel: string;
}) {
  return (
    <div className="range-control">
      {label && <span className="ui-field-label">{label}</span>}
      <div className="range-row">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-label={ariaLabel}
          onChange={(e) => onChange(Number(e.target.value))}
          style={{ '--range-progress': `${((value - min) / Math.max(1, max - min)) * 100}%` } as CSSProperties}
        />
        <span className="range-value">{display}</span>
      </div>
    </div>
  );
}

/** A range that either follows a project-wide default or stores a per-slide override. */
export function OverrideRange({
  label,
  value,
  min,
  max,
  step,
  onChange,
  display,
  ariaLabel,
  following,
  onFollowingChange,
  followLabel,
  globalValue,
  hint,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  display: ReactNode;
  ariaLabel: string;
  following: boolean;
  onFollowingChange: (following: boolean) => void;
  followLabel: string;
  globalValue: string;
  hint: string;
}) {
  return (
    <div className={`override-range ${following ? 'is-following' : 'is-custom'}`}>
      <div className="override-range-head">
        <span className="ui-field-label">{label}</span>
        <div className="override-follow">
          <span>{following ? '跟随全局' : '单独设置'}</span>
          <Toggle checked={following} onChange={onFollowingChange} ariaLabel={followLabel} />
        </div>
      </div>
      <div className="range-row">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={following}
          aria-label={ariaLabel}
          onChange={(e) => onChange(Number(e.target.value))}
          style={{ '--range-progress': `${((value - min) / Math.max(1, max - min)) * 100}%` } as CSSProperties}
        />
        <span className="range-value">{display}</span>
      </div>
      <p className="override-range-hint">{following ? `使用全局默认 · ${globalValue}` : hint}</p>
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  ariaLabel,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel: string;
}) {
  return (
    <label className="ui-toggle">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        aria-label={ariaLabel}
      />
      <span className="ui-toggle-track" aria-hidden="true">
        <span className="ui-toggle-thumb" />
      </span>
    </label>
  );
}
