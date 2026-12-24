'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import { applyTheme, readTheme, type Theme } from '../lib/theme';

const OPTIONS = [
  { value: 'system', label: 'Automático', Icon: Monitor },
  { value: 'light', label: 'Claro', Icon: Sun },
  { value: 'dark', label: 'Oscuro', Icon: Moon },
] as const;

/** Aspecto de la app en este teléfono. */
export default function ThemePicker() {
  const [theme, setTheme] = useState<Theme>('system');
  useEffect(() => setTheme(readTheme()), []);
  return (
    <section
      aria-label="Aspecto"
      className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4"
    >
      <h2 className="text-lg font-semibold text-text">Aspecto</h2>
      <div role="group" aria-label="Tema" className="grid grid-cols-3 gap-2">
        {OPTIONS.map(({ value, label, Icon }) => (
          <button
            key={value}
            type="button"
            aria-pressed={theme === value}
            onClick={() => {
              setTheme(value);
              applyTheme(value);
            }}
            className={`flex h-16 flex-col items-center justify-center gap-1 rounded-md border text-xs font-semibold ${
              theme === value
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border bg-surface text-muted'
            }`}
          >
            <Icon aria-hidden="true" className="h-5 w-5" />
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}
