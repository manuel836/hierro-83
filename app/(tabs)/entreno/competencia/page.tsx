'use client';

import { ArrowLeft } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import DayStep from '../../../../components/meet/DayStep';
import EndStep from '../../../../components/meet/EndStep';
import PlanStep from '../../../../components/meet/PlanStep';
import { useMeet } from '../../../../components/meet/useMeet';
import { useToday } from '../../../../components/useToday';
import { useWithCopy } from '../../../../components/useWithCopy';
import { foldLate } from '../../../../lib/meet/clock';
import { stageOf } from '../../../../lib/meet/day';
import { firstMeet } from '../../../../lib/meet/phone';
import { LIFTS } from '../../../../lib/meet/types';
import type { ActiveProgram } from '../../../../lib/programs/store';

const TITLES = { plan: 'Día de competencia', day: 'Tu competencia', end: 'Tu resultado' };

/**
 * Día de competencia: los tres intentos, el calentamiento por hora y qué pedir después de cada uno.
 * Abre sin señal (public/sw.js) y todo se queda en el teléfono hasta guardar el resultado.
 */
export default function CompetenciaPage() {
  const router = useRouter();
  const today = useToday();
  const { meet, unsafe, change, tap } = useMeet();
  const { body, status } = useWithCopy<{ active: ActiveProgram | null }>('/api/programs');
  const program = body?.active ?? null;
  // Una competencia nueva lleva otro id: el anterior ya es de un entreno del historial.
  const [round, setRound] = useState(0);
  const id = useMemo(() => (today && round >= 0 ? crypto.randomUUID() : ''), [today, round]);
  const suggested = useMemo(() => (id ? firstMeet(id, program, today) : null), [id, program, today]);
  // Su programa llegó después de abrir: llena las marcas si aún no escribe ninguna. Una sola vez, porque
  // vaciarlas a mano también vale.
  const filled = useRef(false);
  useEffect(() => {
    if (meet === undefined || !suggested || filled.current || !Object.keys(suggested.lifts).length) return;
    filled.current = true;
    if (meet && !meet.started && !Object.keys(meet.lifts).length) {
      change({ ...meet, date: meet.date ?? suggested.date, lifts: suggested.lifts });
    }
  }, [meet, suggested, change]);
  const waiting = meet === undefined || !suggested || (meet === null && status === 'loading');
  const shown = meet ?? suggested;
  const step = !shown?.started ? 'plan' : stageOf(shown).name === 'end' ? 'end' : 'day';

  function startOver() {
    setRound((n) => n + 1);
    tap(null);
  }

  const heading = useRef<HTMLHeadingElement>(null);
  const focused = useRef(step);
  useEffect(() => {
    if (waiting || focused.current === step) return;
    focused.current = step;
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [waiting, step]);

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 bg-bg p-4">
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label="Regresar"
          onClick={() => router.push('/entreno')}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-surface-muted text-text"
        >
          <ArrowLeft aria-hidden="true" className="h-5 w-5" />
        </button>
        <h1 ref={heading} tabIndex={-1} className="min-w-0 text-2xl font-extrabold text-text outline-none">
          {TITLES[waiting ? 'plan' : step]}
        </h1>
      </div>
      {unsafe && (
        <p role="alert" className="text-base text-danger">
          Tu teléfono no tiene espacio: si cierras la app se pierde lo que anotes. Libera espacio y toca algo otra vez.
        </p>
      )}
      {waiting || !shown ? (
        <div role="status" className="flex flex-col gap-4">
          <span className="sr-only">Cargando…</span>
          <div className="h-20 animate-pulse rounded-lg bg-surface-muted" />
          <div className="h-24 animate-pulse rounded-lg bg-surface-muted" />
          <div className="h-60 animate-pulse rounded-lg bg-surface-muted" />
        </div>
      ) : step === 'plan' ? (
        <PlanStep
          key={shown.id}
          meet={shown}
          today={today}
          estimated={
            LIFTS.some((lift) => suggested!.lifts[lift]) &&
            LIFTS.every((lift) => shown.lifts[lift]?.bestKg === suggested!.lifts[lift]?.bestKg)
          }
          onChange={change}
          onStart={() => tap({ ...shown, started: true })}
          onReset={meet ? startOver : undefined}
        />
      ) : step === 'day' ? (
        <DayStep
          meet={shown}
          onChange={change}
          onTap={tap}
          onPlan={() => tap({ ...shown, started: false, clock: foldLate(shown.clock) })}
        />
      ) : (
        <EndStep
          meet={shown}
          pull={program?.config?.planner?.powerlifting?.deadliftStyle ?? null}
          onChange={change}
          onTap={tap}
          onReset={startOver}
        />
      )}
      <p className="text-sm text-muted">
        Con las reglas de la IPF de 2026; si compites en otra federación, confirma las suyas. Los porcentajes salen de{' '}
        <a href="https://www.openpowerlifting.org" target="_blank" rel="noreferrer" className="underline">
          OpenPowerlifting
        </a>
        , un proyecto de dominio público.
      </p>
    </main>
  );
}
