'use client';

import Link from 'next/link';
import { useState } from 'react';
import { num } from '../../lib/format';
import { contested, tally, undo } from '../../lib/meet/day';
import { meetExercises, toSession } from '../../lib/meet/save';
import { LIFT_NAME, type Meet } from '../../lib/meet/types';
import { getWorkbook } from '../../lib/sessions/workbook';
import type { PullStyle } from '../../lib/technique/types';
import { PRIMARY, SECONDARY } from '../technique/styles';

const PATIENCE_MS = 15_000;

type State = 'ready' | 'saving' | 'failed' | 'signed-out';

/** Total, mejores marcas y pasarlo al historial. */
export default function EndStep({
  meet,
  pull,
  onChange,
  onTap,
}: {
  meet: Meet;
  /** Con qué estilo hace el peso muerto, si su programa lo dice. */
  pull: PullStyle | null;
  onChange: (meet: Meet) => void;
  onTap: (meet: Meet | null) => void;
}) {
  const [state, setState] = useState<State>('ready');
  const { best, totalKg, noTotal } = tally(meet);
  const some = Object.keys(best).length > 0;

  async function save() {
    setState('saving');
    try {
      const response = await fetch('/api/exercises', { signal: AbortSignal.timeout(PATIENCE_MS) });
      if (response.status === 401) return setState('signed-out');
      if (!response.ok) throw new Error(`http_${response.status}`);
      const { exercises } = await response.json();
      const session = toSession(meet, meetExercises(exercises, pull));
      if (!session) throw new Error('sin_ejercicios');
      getWorkbook().begin(session);
      void getWorkbook().push();
      onChange({ ...meet, saved: true });
    } catch {
      setState('failed');
    }
  }

  return (
    <>
      <section className="flex flex-col gap-1 rounded-lg bg-accent-soft p-5">
        <p className="text-sm font-semibold text-accent">{totalKg === null ? 'Sin total' : 'Tu total'}</p>
        <h2 className="numeric text-5xl font-extrabold text-text">
          {totalKg === null ? '—' : num(totalKg)} <span className="text-xl font-semibold text-muted">kg</span>
        </h2>
        {noTotal.length > 0 && (
          <p className="text-base text-text">
            Te faltó uno válido en {noTotal.map((lift) => LIFT_NAME[lift].toLowerCase()).join(' y ')}. Tus otras marcas sí cuentan.
          </p>
        )}
      </section>

      <ul className="flex flex-col rounded-lg border border-border bg-surface px-4">
        {contested(meet).map((lift) => (
          <li key={lift} className="border-t border-border py-3 first:border-t-0">
            <p className="flex justify-between gap-3 text-base font-semibold text-text">
              {LIFT_NAME[lift]}
              <span className="numeric">{best[lift] ? `${num(best[lift])} kg` : '—'}</span>
            </p>
            <p className="numeric text-sm text-muted">
              {meet.lifts[lift]!.attempts.map(({ kg, good }) => `${num(kg)} ${good ? 'válido' : 'nulo'}`).join(' · ') || 'Sin intentos'}
            </p>
          </li>
        ))}
      </ul>

      {meet.saved ? (
        <>
          <p role="status" className="text-base text-text">
            Ya está en tu historial, y tus marcas personales se actualizan solas.
          </p>
          <Link href={`/historial/${meet.id}`} className={PRIMARY}>
            Ver en mi historial
          </Link>
          <button type="button" onClick={() => onTap(null)} className={SECONDARY}>
            Planear otra competencia
          </button>
        </>
      ) : (
        <>
          {some ? (
            <button type="button" onClick={() => void save()} disabled={state === 'saving'} className={PRIMARY}>
              {state === 'saving' ? 'Guardando…' : 'Guardar en mi historial'}
            </button>
          ) : (
            <p className="text-base text-text">Sin ningún intento válido no hay marcas que guardar en tu historial.</p>
          )}
          {state === 'failed' && (
            <p role="alert" className="text-base text-text">
              No se pudo todavía. Tu resultado sigue en este teléfono: inténtalo cuando tengas internet.
            </p>
          )}
          {state === 'signed-out' && (
            <p role="alert" className="text-base text-text">
              Tu sesión caducó. <Link href="/entrar" className="font-semibold text-accent underline">Entra otra vez</Link> y vuelve
              a guardarlo.
            </p>
          )}
          <button type="button" onClick={() => onTap(undo(meet))} className={SECONDARY}>
            Corregir lo último que anoté
          </button>
          <button
            type="button"
            onClick={() => {
              if (window.confirm('¿Borrar esta competencia de tu teléfono? No está en tu historial.')) onTap(null);
            }}
            className="flex min-h-12 items-center justify-center px-3 text-sm font-semibold text-muted"
          >
            Borrar y empezar de nuevo
          </button>
        </>
      )}
    </>
  );
}
