'use client';

import { useState } from 'react';
import { parseNumber } from '../../lib/format';

interface NumberFieldProps {
  /** Lo que oye un lector de pantalla. */
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  min: number;
  max: number;
  decimal?: boolean;
  /** Vacío vale null; si no, al salir vuelve lo que había. */
  optional?: boolean;
  className?: string;
}

/** Número que se escribe: solo pasa lo que vale, y lo escrito a medias se queda hasta salir. */
export default function NumberField({ label, value, onChange, min, max, decimal, optional, className = '' }: NumberFieldProps) {
  const [typed, setTyped] = useState<{ text: string; of: number | null } | null>(null);

  return (
    <input
      aria-label={label}
      inputMode={decimal ? 'decimal' : 'numeric'}
      placeholder={optional ? '—' : undefined}
      value={typed && typed.of === value ? typed.text : (value ?? '')}
      onFocus={(e) => e.target.select()}
      onBlur={() => setTyped(null)}
      onChange={(e) => {
        const text = e.target.value.replace(decimal ? /[^\d.,]/g : /\D/g, '');
        const n = text === '' ? null : parseNumber(text);
        const valid = n === null ? Boolean(optional) : n >= min && n <= max;
        setTyped({ text, of: valid ? n : value });
        if (valid && n !== value) onChange(n);
      }}
      className={`h-12 w-full min-w-0 rounded-md border border-border-input bg-surface text-center text-base tabular-nums text-text ${className}`}
    />
  );
}
