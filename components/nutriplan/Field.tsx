'use client';

/** Campo del cuestionario y los botones que comparten sus pasos. */
export const PRIMARY =
  'flex h-14 w-full items-center justify-center gap-2 rounded-md bg-accent px-5 text-base font-semibold text-on-accent disabled:opacity-50';
export const SECONDARY =
  'flex h-12 w-full items-center justify-center rounded-md bg-surface-muted px-5 text-sm font-semibold text-text';

interface FieldProps {
  label: string;
  unit?: string;
  /** Cómo contestar, debajo de la etiqueta. */
  hint?: string;
  value: string;
  error?: string;
  type?: 'text' | 'date';
  inputMode?: 'numeric' | 'decimal';
  onChange: (value: string) => void;
  onBlur?: () => void;
}

/** Campo con etiqueta, unidad y su error debajo. */
export default function Field({
  label,
  unit,
  hint,
  value,
  error,
  type = 'text',
  inputMode,
  onChange,
  onBlur,
}: FieldProps) {
  const id = `plan-${label.replaceAll(' ', '-')}`;
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-semibold text-text">
        {label}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      )}
      <div className="flex items-center gap-2">
        <input
          id={id}
          type={type}
          inputMode={inputMode}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          aria-invalid={Boolean(error)}
          aria-describedby={described || undefined}
          className={`numeric h-14 min-w-0 flex-1 rounded-md border bg-surface px-4 text-xl text-text ${
            error ? 'border-danger' : 'border-border-input'
          }`}
        />
        {unit && <span className="w-10 text-base text-muted">{unit}</span>}
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
