'use client';

import { num } from '../../lib/format';
import type { Rest } from '../../lib/wellbeing/rest';
import { useToday } from '../useToday';
import { PLAIN, useDayWater, useRest, WaterButtons } from './DayWater';

/** En la página del agua: lo de hoy, con cómo quitar lo que se sumó de más. */
export default function WaterCard() {
  const today = useToday();
  const { status, body, copy, load, retry } = useRest();
  if (status === 'signed-out') return null;
  if (status === 'error') {
    return (
      <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface p-4">
        <p className="text-sm text-muted">No se pudo cargar el agua de hoy.</p>
        <button type="button" onClick={() => void retry()} className={`${PLAIN} shrink-0`}>
          Reintentar
        </button>
      </div>
    );
  }
  if (!body || !today) return <div aria-hidden="true" className="h-44 animate-pulse rounded-lg bg-surface-muted" />;
  return <Day water={body.rest.water} copy={copy} today={today} reload={load} />;
}

function Day({ water, copy, today, reload }: { water: Rest['water']; copy: boolean; today: string; reload: () => Promise<void> }) {
  const day = useDayWater(water, copy, today, reload);
  return (
    <section aria-label="Lo que llevas hoy" className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="text-base font-bold text-text">Hoy llevas</h2>
        <p className="numeric text-xl text-text">{num(day.ml / 1000)} L</p>
      </div>
      <WaterButtons day={day} undo />
      <p className="text-sm text-muted">Cuenta todo lo que bebes. Si tu médico te limitó los líquidos, sigue su indicación.</p>
    </section>
  );
}
