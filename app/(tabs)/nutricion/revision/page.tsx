'use client';

import { ArrowLeft, Check } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { OBSTACLES } from '../../../../components/nutriplan/options';
import type { Option } from '../../../../components/planner/OptionList';
import ReasonList from '../../../../components/planner/ReasonList';
import { count, num } from '../../../../lib/format';
import { NUTRI_EVIDENCE } from '../../../../lib/nutriplan/evidence';
import type { NutriPlanView, NutriReviewState } from '../../../../lib/nutriplan/store';
import type { NutriSuggestion, NutriWeekAnswers, WarningSign } from '../../../../lib/nutriplan/types';
import type { WeekSummary } from '../../../../lib/nutrition/store';
import { addDays, toLocalDate } from '../../../../lib/stats/calendar';

const PRIMARY =
  'flex h-14 w-full items-center justify-center gap-2 rounded-md bg-accent px-5 text-base font-semibold text-on-accent disabled:opacity-50';
const SECONDARY =
  'flex h-12 w-full items-center justify-center rounded-md bg-surface-muted px-5 text-sm font-semibold text-text disabled:opacity-50';
const CARD = 'rounded-lg border border-border bg-surface p-4';

const ADHERENCE: Option<NutriWeekAnswers['adherence']>[] = [
  { value: 'most', label: 'Casi todo' },
  { value: 'half', label: 'Más o menos' },
  { value: 'little', label: 'Poco' },
];
const HUNGER: Option<NutriWeekAnswers['hunger']>[] = [
  { value: 'low', label: 'Poca' },
  { value: 'ok', label: 'Normal' },
  { value: 'high', label: 'Mucha' },
];
const ENERGY: Option<NutriWeekAnswers['energy']>[] = [
  { value: 'good', label: 'Buena' },
  { value: 'fair', label: 'Regular' },
  { value: 'poor', label: 'Mala' },
];
const STRENGTH: Option<NutriWeekAnswers['strength']>[] = [
  { value: 'up', label: 'Subió' },
  { value: 'same', label: 'Igual' },
  { value: 'down', label: 'Bajó' },
  { value: 'no-training', label: 'No entrené' },
];
const OBSTACLE: Option<NutriWeekAnswers['obstacle']>[] = [
  ...OBSTACLES,
  { value: 'none', label: 'Nada' },
];
const YES_NO: Option<'yes' | 'no'>[] = [
  { value: 'yes', label: 'Sí' },
  { value: 'no', label: 'No' },
];
const SIGNS: Option<WarningSign>[] = [
  { value: 'dizzy', label: 'Mareos o desmayos' },
  { value: 'binge', label: 'Atracones' },
  { value: 'anxiety', label: 'Angustia por la comida o el peso' },
  {
    value: 'no-period',
    label: 'Tres meses sin regla, sin anticonceptivo, embarazo ni menopausia',
  },
];

/** Las que cambian el plan; las demás solo se leen. */
const DECIDABLE: NutriSuggestion['kind'][] = [
  'calories',
  'pace',
  'break',
  'resume',
  'maintain',
  'tracking',
  'meals',
];

type Form = {
  [K in Exclude<keyof NutriWeekAnswers, 'signs'>]: NutriWeekAnswers[K] | null;
} & { signs: WarningSign[] | null };

const EMPTY: Form = {
  adherence: null,
  hunger: null,
  energy: null,
  strength: null,
  obstacle: null,
  waterShift: null,
  signs: null,
};

function longDate(date: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`));
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error('load_failed');
  return (await res.json()) as T;
}

/** Pesajes de dos semanas y cuánto cambió el promedio de una a otra. */
async function weightFact(today: string): Promise<string> {
  const { points } = await getJson<{ points: { logDate: string; weightKg: number }[] }>(
    `/api/progress/weight?from=${addDays(today, -13)}&to=${today}`,
  );
  if (points.length === 0) return 'Sin pesajes en las últimas 2 semanas.';
  const mean = (list: typeof points) => list.reduce((sum, p) => sum + p.weightKg, 0) / list.length;
  const recent = points.filter((p) => p.logDate >= addDays(today, -6));
  const before = points.filter((p) => p.logDate < addDays(today, -6));
  const total = `${count(points.length, 'pesaje', 'pesajes')} en 2 semanas`;
  if (recent.length === 0 || before.length === 0) return `${total}.`;
  const change = Math.round((mean(recent) - mean(before)) * 10) / 10;
  return change === 0
    ? `${total}: tu promedio casi no cambió.`
    : `${total}: tu promedio ${change < 0 ? 'bajó' : 'subió'} ${num(Math.abs(change), 1)} kg.`;
}

async function intakeFact(today: string, numbers: boolean): Promise<string> {
  const week = await getJson<WeekSummary>(`/api/nutrition/summary?date=${addDays(today, -1)}`);
  if (week.daysCounted === 0) return 'Sin días de comida registrados.';
  const days = count(week.daysCounted, 'día', 'días');
  if (!numbers) return `${days} de comida registrados.`;
  return `Tus últimos ${days} con registro promedian ${num(week.mean.kcal, 0)} kcal y ${num(week.mean.proteinG, 0)} g de proteína.`;
}

/** Revisión semanal del plan de alimentación: preguntas y ajustes que la persona decide. */
export default function RevisionComidaPage() {
  const [plan, setPlan] = useState<NutriPlanView | null>(null);
  const [review, setReview] = useState<NutriReviewState | null>(null);
  const [known, setKnown] = useState('');
  const [form, setForm] = useState<Form>(EMPTY);
  const [chosen, setChosen] = useState<string[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'no-plan' | 'failed'>('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const show = useCallback((next: NutriReviewState) => {
    setReview(next);
    setChosen(
      next.suggestions
        .filter((s) => DECIDABLE.includes(s.kind) && !next.accepted.includes(s.id))
        .map((s) => s.id),
    );
  }, []);

  const load = useCallback(async () => {
    try {
      const { plan: found } = await getJson<{ plan: NutriPlanView | null }>('/api/nutrition/plan');
      if (!found) {
        setState('no-plan');
        return;
      }
      const body = await getJson<{ review: NutriReviewState }>(
        `/api/nutrition/plan/${found.id}/review`,
      );
      // Es un recordatorio: lo que no cargue simplemente no se muestra.
      const today = toLocalDate(new Date());
      const facts = await Promise.all([
        weightFact(today).catch(() => ''),
        intakeFact(today, found.answers.tracking !== 'portions').catch(() => ''),
      ]);
      setKnown(facts.filter(Boolean).join(' '));
      setPlan(found);
      show(body.review);
      setState('ready');
    } catch {
      setState('failed');
    }
  }, [show]);
  useEffect(() => void load(), [load]);

  async function send(method: 'POST' | 'PATCH', body: object) {
    if (!plan) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/nutrition/plan/${plan.id}/review`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (res.status === 409) {
        // Cambió desde otra pantalla: se muestra cómo quedó.
        await load();
        setError('Tu plan cambió mientras tanto. Revisa de nuevo.');
      } else {
        if (!res.ok) throw new Error('review_failed');
        show(((await res.json()) as { review: NutriReviewState }).review);
      }
      window.scrollTo({ top: 0 });
    } catch {
      setError('No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.');
    }
    setBusy(false);
  }

  const trains = (plan?.answers.trainingDays ?? 0) > 0;
  const answers = { ...form, strength: trains ? form.strength : ('no-training' as const) };
  const complete = Object.values(answers).every((value) => value !== null);
  const signs = SIGNS.filter((s) => s.value !== 'no-period' || plan?.answers.sex !== 'male');

  function toggleSign(sign: WarningSign) {
    const now = form.signs ?? [];
    const next = now.includes(sign) ? now.filter((s) => s !== sign) : [...now, sign];
    // Sin nada marcado la pregunta vuelve a quedar sin contestar.
    setForm({ ...form, signs: next.length === 0 ? null : next });
  }

  // Lo que hay que consultar va primero.
  const suggestions = [...(review?.suggestions ?? [])].sort(
    (a, b) => Number(b.kind === 'consult') - Number(a.kind === 'consult'),
  );
  /** Por salud se aplicó al contestar; lo demás espera a que la persona decida. */
  const isApplied = (s: NutriSuggestion) => review?.accepted.includes(s.id) ?? false;
  const paused = suggestions.some(isApplied);
  const decidable = suggestions.some((s) => DECIDABLE.includes(s.kind) && !isApplied(s));
  const applied = suggestions.filter(isApplied);
  const decide = (accepted: string[]) =>
    void send('PATCH', { week: review?.week, accepted, seen: review?.seen });

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-5 bg-bg p-4">
      <Link
        href="/nutricion"
        aria-label="Volver a Nutrición"
        className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-muted text-text"
      >
        <ArrowLeft aria-hidden="true" className="h-5 w-5" />
      </Link>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      {state === 'failed' ? (
        <section role="alert" className={`${CARD} flex flex-col gap-4`}>
          <p className="text-base text-text">No se pudo cargar tu revisión.</p>
          <button
            type="button"
            onClick={() => {
              setState('loading');
              void load();
            }}
            className={PRIMARY}
          >
            Reintentar
          </button>
        </section>
      ) : state === 'no-plan' ? (
        <>
          <h1 className="text-3xl font-extrabold text-text">Todavía no tienes un plan</h1>
          <Link href="/nutricion/plan" className={PRIMARY}>
            Crear mi plan de alimentación
          </Link>
        </>
      ) : state === 'loading' || !plan || !review ? (
        <div role="status" className="h-64 animate-pulse rounded-lg bg-surface-muted">
          <span className="sr-only">Cargando…</span>
        </div>
      ) : review.status === 'none' ? (
        <>
          <h1 className="text-3xl font-extrabold text-text">Todavía no toca</h1>
          <p className="text-base text-muted">
            Tu primera revisión es el {longDate(addDays(plan.startedOn, 7))}.
          </p>
        </>
      ) : review.status === 'questions' ? (
        <>
          <div>
            <h1 className="text-3xl font-extrabold text-text">
              ¿Cómo te fue en la semana {review.week}?
            </h1>
            {known && <p className="text-base text-muted">{known}</p>}
          </div>
          <Question title="¿Qué tanto seguiste el plan?">
            <Choices options={ADHERENCE} value={form.adherence} onSelect={(adherence) => setForm({ ...form, adherence })} />
          </Question>
          <Question title="¿Cómo estuvo el hambre?">
            <Choices options={HUNGER} value={form.hunger} onSelect={(hunger) => setForm({ ...form, hunger })} />
          </Question>
          <Question title="¿Y tu energía?">
            <Choices options={ENERGY} value={form.energy} onSelect={(energy) => setForm({ ...form, energy })} />
          </Question>
          {trains && (
            <Question title="¿Tu fuerza en el gimnasio?">
              <Choices options={STRENGTH} value={form.strength} onSelect={(strength) => setForm({ ...form, strength })} />
            </Question>
          )}
          <Question title="¿Qué te estorbó más?">
            <Choices options={OBSTACLE} value={form.obstacle} onSelect={(obstacle) => setForm({ ...form, obstacle })} />
          </Question>
          <Question
            title="¿Algo movió tu báscula?"
            help="Empezaste creatina, estás en tus días, viajaste o comiste mucha sal"
          >
            <Choices
              options={YES_NO}
              value={form.waterShift === null ? null : form.waterShift ? 'yes' : 'no'}
              onSelect={(v) => setForm({ ...form, waterShift: v === 'yes' })}
            />
          </Question>
          <Question title="¿Te pasó algo de esto?" help="Puedes marcar varias.">
            <div role="group" aria-label="¿Te pasó algo de esto?" className="flex flex-col gap-2">
              {signs.map((s) => (
                <Toggle
                  key={s.value}
                  label={s.label}
                  on={form.signs?.includes(s.value) ?? false}
                  onClick={() => toggleSign(s.value)}
                />
              ))}
              <Toggle
                label="Nada de esto"
                on={form.signs?.length === 0}
                onClick={() => setForm({ ...form, signs: [] })}
              />
            </div>
            {form.signs?.includes('no-period') && (
              <p role="status" className="text-sm text-muted">
                Al continuar, tu plan deja de recortar comida.
              </p>
            )}
          </Question>
          <button
            type="button"
            disabled={!complete || busy}
            onClick={() => void send('POST', { week: review.week, answers })}
            className={PRIMARY}
          >
            {busy ? 'Revisando…' : 'Ver qué ajustar'}
          </button>
        </>
      ) : review.status === 'suggestions' ? (
        <>
          <div>
            <h1 className="text-3xl font-extrabold text-text">Mis sugerencias</h1>
            <p className="text-base text-muted">
              {paused
                ? 'Por tu salud, tu plan ya no recorta comida.'
                : decidable
                  ? 'Marca las que quieras. Nada cambia sin que lo apliques.'
                  : 'Esta semana no hay cambios que aplicar.'}
            </p>
          </div>
          {suggestions.map((s) => {
            const choosable = DECIDABLE.includes(s.kind) && !isApplied(s);
            const on = isApplied(s) || (choosable && chosen.includes(s.id));
            return (
              <section
                key={s.id}
                role={s.kind === 'consult' ? 'alert' : undefined}
                className={`flex flex-col gap-2 rounded-lg border bg-surface p-4 ${
                  s.kind === 'consult' ? 'border-danger' : on ? 'border-accent' : 'border-border'
                }`}
              >
                {choosable ? (
                  <label className="flex min-h-11 cursor-pointer items-center gap-3">
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() =>
                        setChosen(on ? chosen.filter((id) => id !== s.id) : [...chosen, s.id])
                      }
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
                <ReasonList reasons={[s.reason]} studies={NUTRI_EVIDENCE} />
              </section>
            );
          })}
          {decidable ? (
            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={busy || chosen.length === 0}
                onClick={() => decide(chosen)}
                className={PRIMARY}
              >
                {busy ? 'Guardando…' : 'Aplicar lo elegido'}
              </button>
              <button type="button" disabled={busy} onClick={() => decide([])} className={SECONDARY}>
                {paused ? 'Dejar lo demás igual' : 'Dejar todo igual'}
              </button>
            </div>
          ) : (
            <button type="button" disabled={busy} onClick={() => decide([])} className={PRIMARY}>
              {busy ? 'Guardando…' : 'Entendido'}
            </button>
          )}
        </>
      ) : (
        <>
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-accent text-on-accent">
            <Check aria-hidden="true" className="h-8 w-8" />
          </span>
          <div>
            <h1 className="text-3xl font-extrabold text-text">Semana {review.week} revisada</h1>
            <p className="text-base text-muted">
              {applied.length === 0 ? 'Tu plan sigue igual.' : 'Esto cambió en tu plan:'}
            </p>
          </div>
          {applied.length > 0 && (
            <ul className={`${CARD} flex flex-col gap-2`}>
              {applied.map((s) => (
                <li key={s.id} className="text-base font-semibold text-text">
                  {s.title}
                </li>
              ))}
            </ul>
          )}
          <p className="text-base text-muted">
            La siguiente revisión es el{' '}
            {longDate(addDays(plan.startedOn, ((review.week ?? 0) + 1) * 7))}.
          </p>
          <Link href="/nutricion" className={PRIMARY}>
            Volver a Nutrición
          </Link>
        </>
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
    <section aria-label={title} className="flex flex-col gap-3">
      <div>
        <h2 className="text-lg font-bold text-text">{title}</h2>
        {help && <p className="text-sm text-muted">{help}</p>}
      </div>
      {children}
    </section>
  );
}

/** Una sola opción; con muchas, en dos columnas. */
function Choices<T extends string | number>({
  options,
  value,
  onSelect,
}: {
  options: Option<T>[];
  value: T | null;
  onSelect: (value: T) => void;
}) {
  return (
    <div role="group" className={`grid gap-2 ${options.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onSelect(o.value)}
          className={`min-h-12 rounded-md border px-2 py-1 text-sm font-semibold ${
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

function Toggle({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`flex min-h-12 items-center justify-between gap-3 rounded-md border px-4 py-2 text-left text-sm font-semibold ${
        on ? 'border-accent bg-accent-soft text-accent' : 'border-border bg-surface text-text'
      }`}
    >
      {label}
      {on && <Check aria-hidden="true" className="h-5 w-5 shrink-0" />}
    </button>
  );
}
