'use client';

import { Check } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { MAX_WEEKS } from '../../lib/coach/routine';
import type { RoutineDesk } from '../../lib/coach/types';
import { WEEKDAY_LABELS } from '../../lib/planner/focus';
import RoutineDayEditor from './RoutineDayEditor';
import {
  catchUp,
  draftFrom,
  draftKey,
  emptyDraft,
  MAX_NAME,
  problemsOf,
  readSaved,
  resize,
  writeSaved,
  type Draft,
  type Problems,
} from './routineDraft';
import RoutinePreview from './RoutinePreview';
import Stepper from './Stepper';
import { CARD, PRIMARY, SECONDARY } from './ui';

interface RoutineBuilderProps {
  clientId: string;
  athlete: string;
  desk: RoutineDesk;
  /** Corregir la que lleva en vez de mandar una nueva. */
  current: RoutineDesk['current'];
  onLost: () => void;
}

export default function RoutineBuilder({ clientId, athlete, desk, current, onLost }: RoutineBuilderProps) {
  const router = useRouter();
  const key = draftKey(clientId, current !== null);
  const fresh = () => (current ? draftFrom(current) : emptyDraft());
  const from = current ? current.fromWeek! - 1 : 0;
  const [saved] = useState(() => {
    const stored = readSaved(key);
    if (!stored || !current) return stored?.draft ?? null;
    return stored.programId === current.programId ? catchUp(stored.draft, current) : null;
  });
  const [asking, setAsking] = useState(saved !== null);
  const [draft, setDraft] = useState<Draft>(fresh);
  const [preview, setPreview] = useState(false);
  const [problems, setProblems] = useState<Problems | null>(null);
  const form = useRef<HTMLDivElement>(null);

  /** Todo cambio se guarda al momento en el teléfono. */
  function save(next: Draft) {
    setDraft(next);
    writeSaved(key, { draft: next, programId: current?.programId ?? null });
  }
  function change(patch: Partial<Draft>) {
    const next = { ...draft, ...patch, ...(draft.tried && { id: crypto.randomUUID(), tried: false }) };
    save(next);
    if (problems) setProblems(problemsOf(next));
  }

  function setWeeks(weeks: number) {
    change({
      weeks,
      days: draft.days.map((day) => ({ ...day, exercises: day.exercises.map((e) => resize(e, weeks, from)) })),
    });
  }

  function toggle(weekday: number) {
    const day = draft.days.find((d) => d.weekday === weekday);
    if (!day) {
      change({ days: [...draft.days, { weekday, title: '', exercises: [] }].sort((a, b) => a.weekday - b.weekday) });
      return;
    }
    const name = WEEKDAY_LABELS[weekday].toLowerCase();
    if (day.exercises.length > 0 && !window.confirm(`¿Quitar el ${name} con sus ejercicios?`)) return;
    change({ days: draft.days.filter((d) => d.weekday !== weekday) });
  }

  function review() {
    const found = problemsOf(draft);
    setProblems(found);
    if (found) {
      // Cuando ya esté pintado, a la vista lo primero que falta.
      setTimeout(() => form.current?.querySelector('[role="alert"]')?.scrollIntoView({ block: 'center' }));
      return;
    }
    setPreview(true);
    window.scrollTo(0, 0);
  }

  if (asking) {
    return (
      <section className={CARD}>
        <p className="break-words text-base text-text">
          Tienes un borrador{saved!.name.trim() ? ` de «${saved!.name.trim()}»` : ''} sin mandar.
        </p>
        <button
          type="button"
          onClick={() => {
            setDraft(saved!);
            setAsking(false);
          }}
          className={PRIMARY}
        >
          Seguir con él
        </button>
        <button
          type="button"
          onClick={() => {
            writeSaved(key, null);
            setAsking(false);
          }}
          className={SECONDARY}
        >
          Empezar de cero
        </button>
      </section>
    );
  }

  if (preview) {
    return (
      <RoutinePreview
        clientId={clientId}
        athlete={athlete}
        draft={draft}
        current={current}
        onNote={(note) => change({ note })}
        onTried={() => save({ ...draft, tried: true })}
        onBack={() => setPreview(false)}
        onSent={() => {
          writeSaved(key, null);
          router.push(`/coach/${clientId}`);
        }}
        onStale={() => {
          writeSaved(key, null);
          window.location.reload();
        }}
        onLost={onLost}
      />
    );
  }

  return (
    <div ref={form} className="flex flex-col gap-4">
      <div className={CARD}>
        <label className="flex flex-col gap-1 text-sm font-semibold text-text">
          Nombre de la rutina
          <input
            value={draft.name}
            maxLength={MAX_NAME}
            aria-invalid={Boolean(problems?.name)}
            onChange={(e) => change({ name: e.target.value })}
            className={`h-12 w-full rounded-md border bg-surface px-3 text-base font-normal text-text ${
              problems?.name ? 'border-danger' : 'border-border-input'
            }`}
          />
        </label>
        {problems?.name && (
          <p role="alert" className="text-sm text-danger">
            {problems.name}
          </p>
        )}
        <p className="text-sm font-semibold text-text">Semanas</p>
        <Stepper
          label="Semanas"
          less="Una semana menos"
          more="Una semana más"
          onLess={draft.weeks > from + 1 ? () => setWeeks(draft.weeks - 1) : undefined}
          onMore={draft.weeks < MAX_WEEKS ? () => setWeeks(draft.weeks + 1) : undefined}
        >
          {draft.weeks === 1 ? '1 semana' : `${draft.weeks} semanas`}
        </Stepper>
        <p className="text-sm font-semibold text-text">Días</p>
        <div role="group" aria-label="Días" className="grid grid-cols-4 gap-2">
          {WEEKDAY_LABELS.map((label, weekday) => {
            const on = draft.days.some((d) => d.weekday === weekday);
            return (
              <button
                key={label}
                type="button"
                aria-label={label}
                aria-pressed={on}
                disabled={current !== null}
                onClick={() => toggle(weekday)}
                className={`flex min-h-12 items-center justify-center gap-1 rounded-md text-sm font-semibold ${
                  on ? 'bg-accent text-on-accent' : 'bg-surface-muted text-text'
                } disabled:opacity-60`}
              >
                {on && <Check aria-hidden="true" className="h-4 w-4" />}
                {label.slice(0, 3)}
              </button>
            );
          })}
        </div>
        {current && <p className="text-sm text-muted">Para cambiar los días, manda una rutina nueva.</p>}
        {problems?.days && (
          <p role="alert" className="text-sm text-danger">
            {problems.days}
          </p>
        )}
      </div>

      {draft.days.map((day) => (
        <RoutineDayEditor
          key={day.weekday}
          day={day}
          weeks={draft.weeks}
          from={from}
          desk={desk}
          error={problems?.day[day.weekday]}
          onChange={(next) => change({ days: draft.days.map((d) => (d.weekday === next.weekday ? next : d)) })}
        />
      ))}

      {problems && (
        <p role="status" className="text-sm text-danger">
          Falta algo arriba para poder mandarla.
        </p>
      )}
      <button type="button" onClick={review} className={PRIMARY}>
        Ver y mandar
      </button>
    </div>
  );
}
