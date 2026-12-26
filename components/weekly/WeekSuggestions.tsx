'use client';

import { Dumbbell, Moon, Utensils } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { count } from '../../lib/format';
import { NUTRI_EVIDENCE } from '../../lib/nutriplan/evidence';
import { EVIDENCE } from '../../lib/planner/evidence';
import { isDecidable, SLEEP } from '../../lib/weekly/join';
import type { Area, WeekReview, WeekSuggestion } from '../../lib/weekly/types';
import ReasonList from '../planner/ReasonList';

const PRIMARY =
  'flex h-14 w-full items-center justify-center rounded-md bg-accent px-5 text-base font-semibold text-on-accent disabled:opacity-50';
const SECONDARY =
  'flex min-h-12 w-full items-center justify-center rounded-md bg-surface-muted px-5 text-center text-sm font-semibold text-text disabled:opacity-50';

const AREAS = {
  training: { label: 'Entreno', Icon: Dumbbell, studies: EVIDENCE },
  nutrition: { label: 'Comida', Icon: Utensils, studies: NUTRI_EVIDENCE },
};

/** Las dos partes pueden repetir un id, como «sigue igual». */
const keyOf = ({ area, suggestion }: WeekSuggestion) => `${area}:${suggestion.id}`;

interface WeekSuggestionsProps {
  review: WeekReview;
  onDecide: (accepted: Record<Area, string[]>) => void;
  busy: boolean;
}

/** Lo que propone la revisión: la persona marca qué se aplica. */
export default function WeekSuggestions({ review, onDecide, busy }: WeekSuggestionsProps) {
  /** Por salud se aplicó al contestar; lo demás espera a que la persona decida. */
  const isApplied = ({ area, suggestion }: WeekSuggestion) =>
    review[area]?.accepted.includes(suggestion.id) ?? false;
  const canChoose = (one: WeekSuggestion) => isDecidable(one) && !isApplied(one);
  const [chosen, setChosen] = useState(() => review.suggestions.filter(canChoose).map(keyOf));

  const paused = review.suggestions.some(isApplied);
  const decidable = review.suggestions.some(canChoose);
  const decide = (keys: string[]) => {
    const of = (area: Area) =>
      review.suggestions
        .filter((one) => one.area === area && keys.includes(keyOf(one)))
        .map((one) => one.suggestion.id);
    onDecide({ training: of('training'), nutrition: of('nutrition') });
  };

  return (
    <>
      <div>
        <h1 tabIndex={-1} className="text-3xl font-extrabold text-text outline-none">
          Mis sugerencias
        </h1>
        <p className="text-base text-muted">
          {paused
            ? 'Por tu salud, tu plan ya no recorta comida.'
            : decidable
              ? 'Van marcadas: quita las que no quieras. Nada cambia sin que lo apliques.'
              : 'Esta semana no hay cambios que aplicar.'}
        </p>
      </div>
      {review.suggestions.map((one) => {
        const { area, suggestion: s } = one;
        const { label, Icon, studies } = s.id === SLEEP ? { ...AREAS[area], label: 'Sueño', Icon: Moon } : AREAS[area];
        const key = keyOf(one);
        const on = isApplied(one) || chosen.includes(key);
        return (
          <section
            key={key}
            role={s.kind === 'consult' ? 'alert' : undefined}
            className={`flex flex-col gap-2 rounded-lg border bg-surface p-4 ${
              s.kind === 'consult' ? 'border-danger' : on ? 'border-accent' : 'border-border'
            }`}
          >
            {review.areas.length > 1 && (
              <p className="flex items-center gap-1.5 text-sm font-semibold text-muted">
                <Icon aria-hidden="true" className="h-4 w-4" />
                {label}
              </p>
            )}
            {canChoose(one) ? (
              <label className="flex min-h-11 cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => setChosen(on ? chosen.filter((k) => k !== key) : [...chosen, key])}
                  className="h-6 w-6 shrink-0 accent-[var(--color-accent)]"
                />
                <span className="min-w-0 text-lg font-bold text-text">{s.title}</span>
              </label>
            ) : (
              // El consejo ya trae su título.
              s.title !== s.reason.title && (
                <h2 className="text-lg font-bold text-text">{s.title}</h2>
              )
            )}
            <ReasonList reasons={[s.reason]} studies={studies} />
            {s.kind === 'days' && review.training && (
              <Link href={`/programas/personal?desde=${review.training.id}`} className={SECONDARY}>
                Rehacer la rutina con {s.daysPerWeek} días
              </Link>
            )}
          </section>
        );
      })}
      <div className="flex flex-col gap-2">
        {decidable ? (
          <>
            <button
              type="button"
              disabled={busy || chosen.length === 0}
              onClick={() => decide(chosen)}
              className={PRIMARY}
            >
              {busy
                ? 'Aplicando…'
                : chosen.length === 0
                  ? 'Elige qué aplicar'
                  : `Aplicar ${count(chosen.length, 'cambio', 'cambios')}`}
            </button>
            <button type="button" disabled={busy} onClick={() => decide([])} className={SECONDARY}>
              {paused ? 'Dejar lo demás igual' : 'Dejar todo igual'}
            </button>
          </>
        ) : (
          <button type="button" disabled={busy} onClick={() => decide([])} className={PRIMARY}>
            {busy ? 'Guardando…' : 'Entendido'}
          </button>
        )}
      </div>
    </>
  );
}
