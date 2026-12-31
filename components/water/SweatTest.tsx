'use client';

import { num } from '../../lib/format';
import Field from '../nutriplan/Field';
import { EMPTY_TEST, sweatTestOf, type TestDraft } from './form';

/** Opcional: pesarse antes y después dice cuánto suda de verdad. */
export default function SweatTest({ test, onChange }: { test: TestDraft; onChange: (test: TestDraft) => void }) {
  const read = sweatTestOf(test);
  const set = (patch: Partial<TestDraft>) => onChange({ ...test, ...patch });
  return (
    <details open={read.state !== 'empty' || undefined} className="rounded-md border border-border bg-surface px-4">
      <summary className="flex min-h-12 cursor-pointer items-center text-sm font-semibold text-accent">
        Medir mi sudor (lo más exacto)
      </summary>
      <div className="flex flex-col gap-3 pb-4">
        <p className="text-sm text-muted">Pésate con poca ropa justo antes y justo después de un entreno.</p>
        <Field label="Peso antes" unit="kg" inputMode="decimal" value={test.before} onChange={(before) => set({ before })} />
        <Field label="Peso después" unit="kg" inputMode="decimal" value={test.after} onChange={(after) => set({ after })} />
        <Field label="Lo que bebiste entrenando" unit="ml" inputMode="numeric" value={test.drank} onChange={(drank) => set({ drank })} />
        <Field label="Cuánto duró" unit="min" inputMode="numeric" value={test.minutes} onChange={(minutes) => set({ minutes })} />
        <p role="status" className={`text-sm font-semibold empty:hidden ${read.state === 'wrong' ? 'text-danger' : 'text-text'}`}>
          {read.state === 'ok'
            ? `Sudas ${num(read.rate, 1)} L por hora`
            : read.state === 'wrong'
              ? 'Esos números no cuadran. Revísalos.'
              : read.state === 'partial'
                ? 'Llena los cuatro para usarlo.'
                : ''}
        </p>
        {read.state !== 'empty' && (
          <button
            type="button"
            onClick={() => onChange(EMPTY_TEST)}
            className="flex min-h-12 items-center justify-center rounded-md bg-surface-muted px-3 text-sm font-semibold text-text"
          >
            Quitar la prueba
          </button>
        )}
      </div>
    </details>
  );
}
