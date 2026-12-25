import type { ReactNode } from 'react';

interface ChoicesProps<T extends string> {
  label: string;
  options: readonly { value: T; label: string; hint?: string }[];
  /** null: todavía no elige. */
  selected: T | null;
  onSelect: (value: T) => void;
  children?: ReactNode;
}

/** Opciones en fila, con su nombre a la vista; con la letra muy grande bajan de renglón. */
export default function Choices<T extends string>(props: ChoicesProps<T>) {
  const { label, options, selected, onSelect, children } = props;
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 text-sm font-semibold text-text">{label}</legend>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))] gap-2">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected === option.value}
            onClick={() => onSelect(option.value)}
            className={`flex min-h-14 min-w-0 flex-col items-center justify-center rounded-md border px-1 py-2 text-center text-sm font-semibold ${
              selected === option.value
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border bg-surface text-text'
            }`}
          >
            {option.label}
            {option.hint && <span className="text-xs font-medium text-muted">{option.hint}</span>}
          </button>
        ))}
      </div>
      {children}
    </fieldset>
  );
}
