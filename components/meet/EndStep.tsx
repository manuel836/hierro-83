'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { num } from '../../lib/format';
import { contested, tally, undo } from '../../lib/meet/day';
import { readMeet } from '../../lib/meet/phone';
import { meetExercises, toSession } from '../../lib/meet/save';
import { LIFT_NAME, type Meet } from '../../lib/meet/types';
import { getWorkbook } from '../../lib/sessions/workbook';
import type { PullStyle } from '../../lib/technique/types';
import Choices from '../technique/Choices';
import { PRIMARY, SECONDARY } from '../technique/styles';

const PATIENCE_MS = 15_000;
const PULLS: { value: PullStyle; label: string }[] = [
  { value: 'conventional', label: 'Convencional' },
  { value: 'sumo', label: 'Sumo' },
];

type State = 'ready' | 'saving' | 'failed' | 'signed-out' | 'refused';

/** Total, mejores marcas y pasarlo al historial. */
export default function EndStep({
  meet,
  pull,
  onChange,
  onTap,
  onReset,
}: {
  meet: Meet;
  /** Con qué estilo hace el peso muerto, si su programa lo dice. */
  pull: PullStyle | null;
  onChange: (meet: Meet) => void;
  onTap: (meet: Meet) => void;
  /** Borrarla y planear otra. */
  onReset: () => void;
}) {
  const [state, setState] = useState<State>('ready');
  const { best, totalKg, noTotal } = tally(meet);
  const some = Object.keys(best).length > 0;
  const style = meet.pull ?? pull;
  // Son dos ejercicios distintos en su historial: si no se sabe cuál, se pregunta.
  const asksPull = best.deadlift !== undefined && !pull;
  const busy = state === 'saving';
  const uploading = useSyncExternalStore(
    getWorkbook().subscribe,
    () => getWorkbook().get(meet.id) !== null,
    () => false,
  );

  /** Si mientras tanto empezó otra, esta ya no la pisa. */
  function settle(saved: boolean) {
    const now = readMeet();
    if (!now || now.id === meet.id) onChange({ ...meet, saved });
  }

  /** Lo sube de la libreta y dice cómo quedó. `kept`: el teléfono lo tiene, aunque no suba ahora. */
  async function upload(kept: boolean) {
    const { state: sent } = await getWorkbook().load(meet.id);
    const lapsed = sent === 'signed-out';
    if (sent === 'saved' || (kept && sent !== 'refused')) {
      if (!kept) settle(true);
      return setState(lapsed ? 'signed-out' : 'ready');
    }
    // Ni subió ni cupo, o el servidor no lo quiso: sigue siendo de esta pantalla.
    getWorkbook().drop(meet.id);
    settle(false);
    setState(lapsed ? 'signed-out' : sent === 'refused' ? 'refused' : 'failed');
  }

  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    // Quedó por subir: si ya no lo van a aceptar, hay que decirlo y dejar corregirlo.
    if (meet.saved && getWorkbook().get(meet.id)) void upload(true);
    return () => {
      here.current = false;
    };
    // Solo al abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function save() {
    setState('saving');
    try {
      const response = await fetch('/api/exercises', { signal: AbortSignal.timeout(PATIENCE_MS) });
      if (response.status === 401) return setState('signed-out');
      if (!response.ok) throw new Error(`http_${response.status}`);
      const { exercises } = await response.json();
      // Se fue de la pantalla: quizá vuelve a corregir algo, y Hoy se lo recuerda.
      if (!here.current) return;
      const session = toSession(meet, meetExercises(exercises, style));
      if (!session) throw new Error('sin_ejercicios');
      const book = getWorkbook();
      book.begin(session);
      // Guardado en el teléfono ya no se pierde: sube ahora o cuando haya señal.
      const kept = book.keeps(meet.id);
      if (kept) settle(true);
      await upload(kept);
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

      {meet.saved && !busy ? (
        <>
          <p role="status" className="text-base text-text">
            {uploading
              ? 'Quedó guardado en este teléfono. Sube solo a tu historial cuando haya señal.'
              : 'Ya está en tu historial, y tus marcas personales se actualizan solas.'}
          </p>
          {uploading && state === 'signed-out' && <SignedOut then="y sube solo" />}
          {!uploading && (
            <Link href={`/historial/${meet.id}`} className={PRIMARY}>
              Ver en mi historial
            </Link>
          )}
          <button type="button" onClick={onReset} className={SECONDARY}>
            Planear otra competencia
          </button>
        </>
      ) : (
        <>
          {some && asksPull && (
            <Choices
              label="¿Cómo hiciste el peso muerto?"
              options={PULLS}
              selected={style}
              onSelect={(value) => !busy && onChange({ ...meet, pull: value })}
            />
          )}
          {some ? (
            <button
              type="button"
              onClick={() => void save()}
              disabled={busy || (asksPull && !style)}
              className={PRIMARY}
            >
              {busy ? 'Guardando…' : 'Guardar en mi historial'}
            </button>
          ) : (
            <p className="text-base text-text">Sin ningún intento válido no hay marcas que guardar en tu historial.</p>
          )}
          {state === 'failed' && (
            <p role="alert" className="text-base text-text">
              No se pudo todavía. Tu resultado sigue en este teléfono: inténtalo cuando tengas internet.
            </p>
          )}
          {state === 'refused' && (
            <p role="alert" className="text-base text-text">
              No se pudo guardar, y no es por tu internet. Tu resultado sigue en este teléfono: revísalo e inténtalo otra vez.
            </p>
          )}
          {state === 'signed-out' && <SignedOut then="y vuelve a guardarlo" />}
          <button type="button" disabled={busy} onClick={() => onTap(undo(meet))} className={`${SECONDARY} disabled:opacity-50`}>
            Corregir lo último que anoté
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (window.confirm('¿Borrar esta competencia de tu teléfono? No está en tu historial.')) onReset();
            }}
            className="flex min-h-12 items-center justify-center px-3 text-sm font-semibold text-muted disabled:opacity-50"
          >
            Borrar y empezar de nuevo
          </button>
        </>
      )}
    </>
  );
}

function SignedOut({ then }: { then: string }) {
  return (
    <p role="alert" className="text-base text-text">
      Tu sesión caducó.{' '}
      <Link href="/entrar" className="font-semibold text-accent underline">
        Entra otra vez
      </Link>{' '}
      {then}.
    </p>
  );
}
