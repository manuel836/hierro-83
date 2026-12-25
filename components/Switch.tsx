import { useId } from 'react';

/** Interruptor con su texto: todo el renglón se toca. */
export default function Switch({
  label,
  on,
  disabled = false,
  note,
  onToggle,
}: {
  label: string;
  on: boolean;
  disabled?: boolean;
  note?: string;
  onToggle: () => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-describedby={note ? id : undefined}
        disabled={disabled}
        onClick={onToggle}
        className="flex min-h-12 items-center justify-between gap-3 text-left text-sm font-semibold text-text disabled:opacity-50"
      >
        {label}
        <span
          aria-hidden="true"
          className={`flex h-7 w-12 shrink-0 items-center rounded-full border px-0.5 ${
            on ? 'justify-end border-accent bg-accent' : 'justify-start border-border-input bg-surface-muted'
          }`}
        >
          <span className={`h-5 w-5 rounded-full ${on ? 'bg-on-accent' : 'bg-border-input'}`} />
        </span>
      </button>
      <p id={id} aria-live="polite" className="text-sm text-muted">
        {note}
      </p>
    </div>
  );
}
