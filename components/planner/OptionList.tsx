'use client';

import { Check, type LucideIcon } from 'lucide-react';

export interface Option<T extends string | number> {
  value: T;
  label: string;
  hint?: string;
  Icon?: LucideIcon;
}

interface OptionListProps<T extends string | number> {
  label: string;
  options: Option<T>[];
  /** Una sola opción o varias. */
  selected: T | null | readonly T[];
  onSelect: (value: T) => void;
  columns?: 1 | 2;
}

/** Opciones grandes de un cuestionario: se eligen con un toque. */
export default function OptionList<T extends string | number>({
  label,
  options,
  selected,
  onSelect,
  columns = 1,
}: OptionListProps<T>) {
  const isOn = (value: T) =>
    Array.isArray(selected) ? selected.includes(value) : selected === value;
  return (
    <div
      role="group"
      aria-label={label}
      className={columns === 2 ? 'grid grid-cols-2 gap-2' : 'flex flex-col gap-2'}
    >
      {options.map(({ value, label: text, hint, Icon }) => {
        const on = isOn(value);
        return (
          <button
            key={value}
            type="button"
            aria-pressed={on}
            onClick={() => onSelect(value)}
            className={`flex min-h-14 items-center gap-3 rounded-md border px-4 py-3 text-left ${
              on ? 'border-accent bg-accent-soft' : 'border-border bg-surface'
            }`}
          >
            {Icon && (
              <Icon
                aria-hidden="true"
                className={`h-6 w-6 shrink-0 ${on ? 'text-accent' : 'text-muted'}`}
              />
            )}
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold text-text">{text}</span>
              {hint && <span className="block text-sm text-muted">{hint}</span>}
            </span>
            {on && <Check aria-hidden="true" className="h-5 w-5 shrink-0 text-accent" />}
          </button>
        );
      })}
    </div>
  );
}
