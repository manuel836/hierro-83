'use client';

import { ChevronRight, HeartPulse } from 'lucide-react';
import { useState } from 'react';
import { detailOf, KIND_NAMES, WEEK_GOAL, weekOf, type CardioLog, type LegDay } from '../../lib/cardio/cardio';
import { num } from '../../lib/format';
import { addDays } from '../../lib/stats/calendar';
import { useToday } from '../useToday';
import CardioSheet from './CardioSheet';
import CardioState from './CardioState';
import { useCardio } from './useCardio';

/** En Hoy, dentro de la tarjeta de su semana: anotar cardio y cuánto lleva. */
export default function CardioCard({ legs }: { legs: LegDay }) {
  const today = useToday();
  const { logs, pending, state, save, remove } = useCardio();
  const [sheet, setSheet] = useState<{ log: CardioLog | null } | null>(null);
  if (!today) return null;

  const week = weekOf(logs, today);
  const todays = logs.filter(({ day }) => day === today);
  const counts = `Cuentan ${num(week.counted, 0)} de ${WEEK_GOAL} min.`;

  return (
    <section aria-label="Cardio" className="flex flex-col gap-3 border-t border-border pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-bold text-text">
          <HeartPulse aria-hidden="true" className="h-4 w-4 text-accent" />
          Cardio
        </h2>
        <button
          type="button"
          onClick={() => setSheet({ log: null })}
          className="flex min-h-12 items-center rounded-md bg-accent-soft px-4 text-sm font-semibold text-accent"
        >
          Anotar cardio
        </button>
      </div>

      {week.sessions > 0 && (
        <>
          <p className="numeric text-base text-text">{num(week.minutes, 0)} min esta semana</p>
          <div
            role="progressbar"
            aria-label="Cardio de la semana"
            aria-valuemin={0}
            aria-valuemax={WEEK_GOAL}
            aria-valuenow={Math.min(week.counted, WEEK_GOAL)}
            aria-valuetext={counts}
            className="h-2 overflow-hidden rounded-full bg-surface-muted"
          >
            <div
              className="h-full rounded-full bg-accent"
              style={{ width: `${Math.min(100, (week.counted / WEEK_GOAL) * 100)}%` }}
            />
          </div>
          <p className="text-xs text-muted">
            {week.counted >= WEEK_GOAL
              ? `Llegaste a los ${WEEK_GOAL} min que recomienda la OMS.`
              : `${counts} Lo fuerte vale doble y lo suave no suma aquí.`}
          </p>
        </>
      )}

      {todays.length > 0 && (
        <ul aria-label="Cardio de hoy" className="divide-y divide-border">
          {todays.map((log) => (
            <li key={log.id}>
              <button
                type="button"
                onClick={() => setSheet({ log })}
                className="flex min-h-12 w-full items-center gap-2 py-1 text-left"
              >
                <span className="min-w-0 flex-1 text-sm text-muted">
                  <span className="font-semibold text-text">{KIND_NAMES[log.kind]}</span> · {detailOf(log)}
                </span>
                <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {legs && todays.length === 0 && logs.some(({ day }) => day > addDays(today, -28)) && (
        <p className="text-sm text-text">
          {legs === 'done'
            ? 'Hoy ya hiciste pierna: si puedes, deja el cardio para 3 horas después.'
            : 'Hoy te toca pierna: haz el cardio 3 horas aparte si puedes.'}
        </p>
      )}
      <CardioState state={state} pending={pending} />

      <CardioSheet
        open={sheet !== null}
        log={sheet?.log ?? null}
        logs={logs}
        today={today}
        legs={legs}
        onSave={(log) => void save(log)}
        onRemove={(id) => void remove(id)}
        onClose={() => setSheet(null)}
      />
    </section>
  );
}
