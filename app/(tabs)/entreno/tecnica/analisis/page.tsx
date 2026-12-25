'use client';

import { ArrowLeft, ChevronDown } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import Choices from '../../../../../components/technique/Choices';
import Compare from '../../../../../components/technique/Compare';
import RepTable from '../../../../../components/technique/RepTable';
import { PRIMARY, SECONDARY } from '../../../../../components/technique/styles';
import { useShelf } from '../../../../../components/technique/useShelf';
import { useToday } from '../../../../../components/useToday';
import { num } from '../../../../../lib/format';
import { shortDate } from '../../../../../lib/stats/calendar';
import { speedText, summary } from '../../../../../lib/technique/compare';
import type { LoggedSet } from '../../../../../lib/technique/log';
import { gradeDepth } from '../../../../../lib/technique/notes';
import type { Lift } from '../../../../../lib/technique/types';

const LIFTS = [
  { value: 'squat', label: 'Sentadilla' },
  { value: 'bench', label: 'Banca' },
  { value: 'deadlift', label: 'Peso muerto' },
] as const;

const DEPTH_TEXT = { good: 'Fondo bien', close: 'Fondo justo', high: 'Faltó fondo' };

/** Un análisis: cerrado, lo que lo distingue; abierto, sus medidas y su comparación. */
function Analysis(props: { set: LoggedSet; log: LoggedSet[]; open: boolean; onToggle: (open: boolean) => void; onRemove: () => void }) {
  const { set, log, open, onToggle, onRemove } = props;
  const today = useToday();
  const [sure, setSure] = useState(false);
  const row = useRef<HTMLLIElement>(null);
  const wanted = useRef(open);
  // El que se pidió en la dirección queda a la vista.
  useEffect(() => {
    if (wanted.current) row.current?.scrollIntoView({ block: 'start' });
  }, []);
  const { count, up, depth } = summary(set);
  const facts = [
    up !== null && `${speedText(up)} m/s`,
    set.lift === 'squat' && depth !== null && DEPTH_TEXT[gradeDepth(depth)],
  ].filter(Boolean);
  return (
    <li ref={row} className="scroll-mt-20 rounded-lg border border-border bg-surface px-4">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => onToggle(!open)}
        className="flex min-h-14 w-full items-center gap-2 py-3 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold text-text">
            {set.kg === null ? 'Sin kilos' : `${num(set.kg)} kg`} × {count}
          </span>
          <span className="block text-sm text-muted">
            {[set.day === today ? 'Hoy' : shortDate(set.day, today), ...facts].join(' · ')}
          </span>
        </span>
        <ChevronDown aria-hidden="true" className={`h-5 w-5 shrink-0 text-muted ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="flex flex-col gap-4 pb-4">
          <RepTable lift={set.lift} reps={set.reps} />
          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold text-text">Contra ti mismo</h2>
            <Compare now={set} log={log} />
          </section>
          {sure ? (
            <div className="flex gap-2">
              <button type="button" onClick={() => setSure(false)} className={SECONDARY}>
                Conservar
              </button>
              <button type="button" onClick={onRemove} className={`${SECONDARY} text-danger`}>
                Quitar
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setSure(true)} className="min-h-11 self-start text-sm font-semibold text-danger">
              Quitar este análisis
            </button>
          )}
        </div>
      )}
    </li>
  );
}

/** Las medidas de los videos que ya analizó. */
export default function AnalisisPage() {
  const { sets, state, remove } = useShelf();
  const [picked, setPicked] = useState<Lift | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  // En un efecto: la página es estática y debe hidratar igual en todos lados.
  useEffect(() => setOpen(window.location.hash.slice(1) || null), []);

  const wanted = sets.find(({ clientId }) => clientId === open);
  const lift = picked ?? wanted?.lift ?? sets[0]?.lift ?? 'squat';
  const shown = sets.filter((set) => set.lift === lift);
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-3 bg-bg p-4">
      <div className="flex items-center gap-3">
        <Link
          href="/entreno/tecnica"
          aria-label="Regresar"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-surface-muted text-text"
        >
          <ArrowLeft aria-hidden="true" className="h-5 w-5" />
        </Link>
        <h1 className="min-w-0 text-2xl font-extrabold text-text">Tus análisis</h1>
      </div>

      {sets.length === 0 && state === null && (
        <div role="status" className="flex flex-col gap-3">
          <span className="sr-only">Cargando tus análisis…</span>
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-lg bg-surface-muted" />
          ))}
        </div>
      )}
      {sets.length === 0 && state !== null && (
        <>
          <p className="text-base text-muted">
            {state === 'saved' && 'Aún no hay ninguno. Al analizar un video, sus medidas se guardan aquí.'}
            {state === 'waiting' && 'No se pudieron cargar. Revisa tu conexión.'}
            {state === 'signed-out' && 'Entra a tu cuenta para ver los que has guardado.'}
          </p>
          <Link href={state === 'signed-out' ? '/entrar' : '/entreno/tecnica'} className={PRIMARY}>
            {state === 'signed-out' ? 'Entrar' : 'Analizar un video'}
          </Link>
        </>
      )}
      {sets.length > 0 && (
        <>
          <Choices label="Levantamiento" options={LIFTS} selected={lift} onSelect={setPicked} />
          {shown.length === 0 && <p className="text-base text-muted">Ninguno de este levantamiento.</p>}
          <ul className="flex flex-col gap-3">
            {shown.map((set) => (
              <Analysis
                key={set.clientId}
                set={set}
                log={sets}
                open={open === set.clientId}
                onToggle={(next) => {
                  setPicked(lift);
                  setOpen(next ? set.clientId : null);
                }}
                onRemove={() => void remove(set.clientId)}
              />
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
