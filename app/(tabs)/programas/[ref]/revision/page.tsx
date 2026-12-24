'use client';

import { ArrowLeft, Check } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import OptionList, { type Option } from '../../../../../components/planner/OptionList';
import ReasonList from '../../../../../components/planner/ReasonList';
import type { MuscleGroup } from '../../../../../lib/exercises/muscles';
import { AREA_OPTIONS } from '../../../../../lib/planner/labels';
import type { ReviewState } from '../../../../../lib/planner/store';
import type { Recovery, SoreArea, WeeklyAnswers } from '../../../../../lib/planner/types';

const PRIMARY =
  'flex h-14 w-full items-center justify-center gap-2 rounded-md bg-accent px-5 text-base font-semibold text-on-accent disabled:opacity-50';
const SECONDARY =
  'flex h-12 w-full items-center justify-center rounded-md bg-surface-muted px-5 text-sm font-semibold text-text';
const CARD = 'rounded-lg border border-border bg-surface p-4';

const LEVELS: Option<'low' | 'medium' | 'high'>[] = [
  { value: 'low', label: 'Poco' },
  { value: 'medium', label: 'Normal' },
  { value: 'high', label: 'Mucho' },
];
const RECOVERY: Option<Recovery>[] = [
  { value: 'good', label: 'Bien', hint: 'Llegué con fuerza a cada entreno' },
  { value: 'fair', label: 'Regular', hint: 'Algún día llegué cansado' },
  { value: 'poor', label: 'Mal', hint: 'Arrastré cansancio toda la semana' },
];
const SLEEP: Option<Recovery>[] = [
  { value: 'good', label: 'Bien' },
  { value: 'fair', label: 'Regular' },
  { value: 'poor', label: 'Mal' },
];
const GROUPS: MuscleGroup[] = [
  'pecho',
  'espalda',
  'hombros',
  'bíceps',
  'tríceps',
  'glúteos',
  'cuádriceps',
  'isquiotibiales',
  'lumbar',
  'pantorrillas',
];

type Form = Omit<WeeklyAnswers, 'recovery' | 'sleep' | 'stress' | 'motivation' | 'timeOk'> & {
  recovery: Recovery | null;
  sleep: Recovery | null;
  stress: WeeklyAnswers['stress'] | null;
  motivation: WeeklyAnswers['motivation'] | null;
  timeOk: boolean | null;
};

const EMPTY: Form = {
  recovery: null,
  sleep: null,
  stress: null,
  motivation: null,
  stillSore: [],
  pain: [],
  timeOk: null,
};

/** Revisión semanal: seis preguntas y ajustes que la persona decide. */
export default function RevisionPage() {
  const { ref } = useParams<{ ref: string }>();
  const url = `/api/programs/${ref}/review`;
  const [review, setReview] = useState<ReviewState | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [chosen, setChosen] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const show = useCallback((next: ReviewState) => {
    setReview(next);
    // Lo que ya contó al terminar sus entrenos sale marcado.
    if (next.reported.length > 0) {
      setForm((f) => (f.pain.length === 0 ? { ...f, pain: next.reported } : f));
    }
    setChosen(
      next.suggestions
        .filter((s) => !['keep', 'consult', 'days'].includes(s.kind))
        .map((s) => s.id),
    );
  }, []);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error('review_failed');
      show(((await res.json()) as { review: ReviewState }).review);
    } catch {
      setFailed(true);
    }
  }, [url, show]);
  useEffect(() => void load(), [load]);

  async function send(method: 'POST' | 'PATCH', body: object) {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (res.status === 409) {
        // Cambió desde otra pantalla: se muestra cómo quedó.
        await load();
        setError('Tu programa cambió mientras tanto. Revisa de nuevo.');
        setBusy(false);
        return;
      }
      if (!res.ok) throw new Error('review_failed');
      show(((await res.json()) as { review: ReviewState }).review);
      window.scrollTo({ top: 0 });
    } catch {
      setError('No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.');
    }
    setBusy(false);
  }

  const complete =
    form.recovery && form.sleep && form.stress && form.motivation && form.timeOk !== null;
  const setPain = (area: SoreArea, level: number | null) =>
    setForm({
      ...form,
      pain: [
        ...form.pain.filter((p) => p.area !== area),
        ...(level === null ? [] : [{ area, level }]),
      ],
    });

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-5 bg-bg p-4">
      <Link
        href={`/programas/${ref}`}
        aria-label="Volver al programa"
        className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-muted text-text"
      >
        <ArrowLeft aria-hidden="true" className="h-5 w-5" />
      </Link>

      {failed ? (
        <section role="alert" className={`${CARD} flex flex-col gap-4`}>
          <p className="text-base text-text">No se pudo cargar tu revisión.</p>
          <button type="button" onClick={() => void load()} className={PRIMARY}>
            Reintentar
          </button>
        </section>
      ) : !review ? (
        <div role="status" className="h-64 animate-pulse rounded-lg bg-surface-muted">
          <span className="sr-only">Cargando…</span>
        </div>
      ) : review.status === 'none' ? (
        <>
          <h1 className="text-3xl font-extrabold text-text">Todavía no toca</h1>
          <p className="text-base text-muted">
            La revisión aparece al terminar los entrenos de la semana, o a los siete días
            de empezarla.
          </p>
        </>
      ) : review.status === 'questions' ? (
        <>
          <div>
            <h1 className="text-3xl font-extrabold text-text">
              ¿Cómo te fue en la semana {review.week}?
            </h1>
            <p className="text-base text-muted">
              Con esto y tus series registradas te propongo ajustes. Toma un minuto.
            </p>
          </div>
          <Question title="Recuperación">
            <OptionList
              label="Recuperación"
              options={RECOVERY}
              selected={form.recovery}
              onSelect={(recovery) => setForm({ ...form, recovery })}
            />
          </Question>
          <Question title="Sueño">
            <Row label="Sueño" options={SLEEP} value={form.sleep} onSelect={(sleep) => setForm({ ...form, sleep })} />
          </Question>
          <Question title="Estrés">
            <Row label="Estrés" options={LEVELS} value={form.stress} onSelect={(stress) => setForm({ ...form, stress })} />
          </Question>
          <Question title="Ganas de entrenar">
            <Row
              label="Ganas de entrenar"
              options={[{ value: 'low', label: 'Pocas' }, { value: 'medium', label: 'Normales' }, { value: 'high', label: 'Muchas' }]}
              value={form.motivation}
              onSelect={(motivation) => setForm({ ...form, motivation })}
            />
          </Question>
          <Question
            title="¿Algún músculo seguía adolorido al volver a entrenarlo?"
            help="Agujetas, no dolor en una articulación."
          >
            <div role="group" aria-label="Músculos adoloridos" className="flex flex-wrap gap-2">
              {GROUPS.map((g) => (
                <Chip
                  key={g}
                  label={g}
                  on={form.stillSore.includes(g)}
                  onClick={() =>
                    setForm({
                      ...form,
                      stillSore: form.stillSore.includes(g)
                        ? form.stillSore.filter((x) => x !== g)
                        : [...form.stillSore, g],
                    })
                  }
                />
              ))}
            </div>
          </Question>
          <Question title="¿Alguna molestia en una articulación?">
            <div role="group" aria-label="Zonas con molestias" className="flex flex-wrap gap-2">
              {AREA_OPTIONS.map(({ value, label }) => {
                const on = form.pain.some((p) => p.area === value);
                return (
                  <Chip
                    key={value}
                    label={label}
                    on={on}
                    onClick={() => setPain(value, on ? null : 3)}
                  />
                );
              })}
            </div>
            {form.pain.map(({ area, level }) => {
              const label = AREA_OPTIONS.find((a) => a.value === area)!.label;
              return (
                <label key={area} className="flex flex-col gap-2 rounded-md bg-surface-muted p-3">
                  <span className="flex justify-between text-sm font-semibold text-text">
                    {label}
                    <span className="numeric text-base">{level} de 10</span>
                  </span>
                  <input
                    type="range"
                    min={1}
                    max={10}
                    value={level}
                    aria-label={`Intensidad de la molestia en ${label.toLowerCase()}`}
                    onChange={(e) => setPain(area, Number(e.target.value))}
                    className="h-11 w-full accent-[var(--color-accent)]"
                  />
                </label>
              );
            })}
          </Question>
          <Question title="¿Te alcanzó el tiempo?">
            <Row
              label="Tiempo"
              options={[{ value: 'yes', label: 'Sí' }, { value: 'no', label: 'No' }]}
              value={form.timeOk === null ? null : form.timeOk ? 'yes' : 'no'}
              onSelect={(v) => setForm({ ...form, timeOk: v === 'yes' })}
            />
          </Question>
          <button
            type="button"
            disabled={!complete || busy}
            onClick={() => void send('POST', { week: review.week, answers: form })}
            className={PRIMARY}
          >
            {busy ? 'Revisando…' : 'Ver mis ajustes'}
          </button>
        </>
      ) : review.status === 'suggestions' ? (
        <>
          <div>
            <h1 className="text-3xl font-extrabold text-text">Mis sugerencias</h1>
            <p className="text-base text-muted">
              Marca las que quieras. Solo cambian los entrenos que faltan.
            </p>
          </div>
          {review.suggestions.map((s) => {
            const decidable = !['keep', 'consult', 'days'].includes(s.kind);
            const on = chosen.includes(s.id);
            return (
              <section
                key={s.id}
                role={s.kind === 'consult' ? 'alert' : undefined}
                className={`flex flex-col gap-2 rounded-lg border p-4 ${
                  s.kind === 'consult'
                    ? 'border-danger bg-surface'
                    : on
                      ? 'border-accent bg-surface'
                      : 'border-border bg-surface'
                }`}
              >
                {decidable ? (
                  <label className="flex min-h-11 cursor-pointer items-center gap-3">
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() =>
                        setChosen(on ? chosen.filter((id) => id !== s.id) : [...chosen, s.id])
                      }
                      className="h-6 w-6 shrink-0 accent-[var(--color-accent)]"
                    />
                    <span className="text-lg font-bold text-text">{s.title}</span>
                  </label>
                ) : (
                  <h2 className="text-lg font-bold text-text">{s.title}</h2>
                )}
                <ReasonList reasons={[s.reason]} />
                {s.kind === 'days' && (
                  <Link href={`/programas/personal?desde=${ref}`} className={SECONDARY}>
                    Rehacer la rutina con {s.daysPerWeek} días
                  </Link>
                )}
              </section>
            );
          })}
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void send('PATCH', { week: review.week, accepted: chosen, seen: review.seen })
            }
            className={PRIMARY}
          >
            {busy
              ? 'Aplicando…'
              : chosen.length === 0
                ? 'Seguir igual'
                : chosen.length === 1
                  ? 'Aplicar 1 cambio'
                  : `Aplicar ${chosen.length} cambios`}
          </button>
        </>
      ) : (
        <>
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-accent text-on-accent">
            <Check aria-hidden="true" className="h-8 w-8" />
          </span>
          <div>
            <h1 className="text-3xl font-extrabold text-text">Semana {review.week} revisada</h1>
            <p className="text-base text-muted">
              {review.accepted.length === 0
                ? 'Tu plan sigue igual.'
                : review.accepted.length === 1
                  ? 'Apliqué 1 cambio a los entrenos que faltan.'
                  : `Apliqué ${review.accepted.length} cambios a los entrenos que faltan.`}
            </p>
          </div>
          <Link href={`/programas/${ref}`} className={PRIMARY}>
            Ver mi programa
          </Link>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </main>
  );
}

function Question({
  title,
  help,
  children,
}: {
  title: string;
  help?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-lg font-bold text-text">{title}</h2>
        {help && <p className="text-sm text-muted">{help}</p>}
      </div>
      {children}
    </section>
  );
}

function Chip({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`flex h-11 items-center gap-1 rounded-full px-4 text-sm font-semibold ${
        on ? 'bg-accent text-on-accent' : 'bg-surface-muted text-text'
      }`}
    >
      {on && <Check aria-hidden="true" className="h-4 w-4" />}
      <span className="first-letter:uppercase">{label}</span>
    </button>
  );
}

function Row<T extends string>({
  label,
  options,
  value,
  onSelect,
}: {
  label: string;
  options: Option<T>[];
  value: T | null;
  onSelect: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`grid gap-2 ${options.length === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onSelect(o.value)}
          className={`h-12 rounded-md border text-sm font-semibold ${
            value === o.value
              ? 'border-accent bg-accent-soft text-accent'
              : 'border-border bg-surface text-text'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
