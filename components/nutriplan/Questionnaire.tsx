'use client';

import { ArrowLeft, Check } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { answeredSteps, applyCase, type Understood } from '../../lib/ai/understood';
import { num } from '../../lib/format';
import { atWeight, tooMuchCardio } from '../../lib/nutriplan/body';
import {
  asksSevere,
  fromAnswers,
  inRange,
  LIMITS,
  readNumber,
  SECTION_LABELS,
  stepsFor,
  toAnswers,
  type Draft,
  type StepId,
} from '../../lib/nutriplan/draft';
import { energyOf } from '../../lib/nutriplan/energy';
import { NUTRI_EVIDENCE } from '../../lib/nutriplan/evidence';
import { methodBlock, METHOD_ORDER, METHODS } from '../../lib/nutriplan/methods';
import {
  aboutKg,
  caloriesFor,
  expectedKcal,
  paceBlock,
  startError,
  weeklyChange,
} from '../../lib/nutriplan/plan';
import { START_ERRORS } from '../../lib/nutriplan/safety';
import type { NutriStart } from '../../lib/nutriplan/store';
import type { NutriAnswers, NutriGoal } from '../../lib/nutriplan/types';
import { todayLocal } from '../../lib/programs/format';
import CaseTeller from '../ai/CaseTeller';
import OptionList, { type Option } from '../planner/OptionList';
import AllergyStep from './AllergyStep';
import BodyFatStep, { type FatErrors } from './BodyFatStep';
import CountingStep from './CountingStep';
import Field, { PRIMARY, SECONDARY } from './Field';
import FoodPicks from './FoodPicks';
import GoalAdviceStep from './GoalAdviceStep';
import { rememberMenu } from './NoMenuCard';
import * as O from './options';
import PlanProposal from './PlanProposal';
import SoftenPlan from './SoftenPlan';
import SafetyStep, { reveal, StudyLinks } from './SafetyStep';
import TrendStep from './TrendStep';

const DRAFT_KEY = 'h83-nutriplan-draft';
/** Lo que dura un doble toque: el segundo no cae en la pregunta siguiente. */
const DOUBLE_TAP_MS = 350;
const HEALTH: StepId[] = ['goal', 'sex', 'safety', 'counting'];
/** El botón de seguir se queda a la vista en las listas largas. */
const STICKY = 'sticky bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-[11] bg-bg py-2';
const SHORT_LEVELS = {
  A: 'Evidencia alta',
  B: 'Un ensayo clínico aleatorizado',
  C: 'Evidencia limitada',
} as const;
const ROUND =
  'flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-surface-muted text-text';

interface Saved {
  draft: Draft;
  /** Hasta dónde iba. */
  step: StepId;
  /** Pasos que ya contó con sus palabras. */
  told?: StepId[];
}

function readSaved(): Saved | null {
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null') as Saved | null;
    return saved?.draft ? saved : null;
  } catch {
    // Borrador ilegible: se empieza de nuevo.
    return null;
  }
}

function clearSaved() {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Nada que limpiar.
  }
}

/** Con bajar de peso y más de 10 horas de cardio no se sigue: hay que cambiar algo. */
const cardioStops = (draft: Draft) => {
  const answers = toAnswers(draft);
  return answers.goal === 'lose' && tooMuchCardio(answers);
};
/** Falta saber si su alergia ha sido grave. */
const severityPending = ({ allergens, noMenu }: Draft) => asksSevere(allergens) && noMenu === undefined;
/** Lo que se pregunta aunque ya lo haya contado. */
const mustAsk = (id: StepId, draft: Draft) =>
  id === 'safety' ||
  id === 'counting' ||
  (id === 'cardio' && cardioStops(draft)) ||
  (id === 'allergens' && severityPending(draft));

/** Un borrador de antes regresa hasta lo que entonces no se preguntaba. */
function resumeFrom({ draft, step }: Saved): StepId {
  if (step !== 'body' && draft.trend === undefined) return 'weight-trend';
  const order = stepsFor(draft).map((s) => s.id);
  return severityPending(draft) && order.indexOf(step) > order.indexOf('allergens') ? 'allergens' : step;
}

/** Lo que ya se sabe de la persona; lo que ella escribió manda. */
function firstDraft(saved: Draft, start: NutriStart | null, redo: boolean): Draft {
  const training = start?.training;
  return {
    ...(redo && start?.last && fromAnswers(start.last)),
    ...(start?.weightKg && { weightText: String(start.weightKg) }),
    ...(training && {
      trainingDays: training.trainingDays,
      trainingMinutes: training.trainingMinutes,
      experience: training.experience,
      ...(training.sleep && { sleep: training.sleep }),
    }),
    ...(start?.meetDate && { meetDate: start.meetDate }),
    ...saved,
  };
}

type Errors = FatErrors &
  Partial<Record<'age' | 'height' | 'weight' | 'goal' | 'known' | 'date' | 'limit', string>>;

const rangeError = (text: string | undefined, limits: readonly [number, number], unit: string) =>
  inRange(readNumber(text), limits)
    ? undefined
    : `Escribe un número entre ${num(limits[0])} y ${num(limits[1])} ${unit}.`;

/** «1.72» es la estatura en metros: se pasa a centímetros. */
function inCentimeters(text: string | undefined): string | undefined {
  const value = readNumber(text);
  return value !== null && value > 0 && value < 3 ? String(Math.round(value * 100)) : text;
}

/** Cuestionario por secciones del plan de alimentación. */
export default function Questionnaire({
  start,
  redo,
  active,
}: {
  start: NutriStart | null;
  redo: boolean;
  /** Respuestas del plan activo, si hay. */
  active: NutriAnswers | null;
}) {
  const router = useRouter();
  const [saved] = useState(readSaved);
  const [draft, setDraft] = useState<Draft>(() => firstDraft(saved?.draft ?? {}, start, redo));
  // La salud no se guarda: al volver se pregunta otra vez y luego se sigue donde iba.
  const [resume, setResume] = useState<StepId | null>(
    saved && !HEALTH.includes(saved.step) ? resumeFrom(saved) : null,
  );
  const [step, setStep] = useState<StepId>(() => {
    if (!saved) return 'goal';
    if (resume) return saved.draft.sex ? 'safety' : 'sex';
    return saved.step === 'counting' ? 'safety' : saved.step;
  });
  const [told, setTold] = useState<StepId[]>(saved?.told ?? []);
  const [marked, setMarked] = useState<string[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [blocked, setBlocked] = useState<string | null>(null);
  const [full, setFull] = useState(false);
  /** Marcó que la comida le angustia; vive mientras la página siga abierta y no se guarda. */
  const [worried, setWorried] = useState(false);
  const [softDone, setSoftDone] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const movedAt = useRef(-DOUBLE_TAP_MS);
  const touched = useRef(false);
  const today = todayLocal();

  useEffect(() => {
    if (!touched.current) return;
    const {
      gentle: _gentle,
      lowSodium: _lowSodium,
      counting: _counting,
      lostOnPurpose: _lost,
      ...kept
    } = draft;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ draft: kept, step: resume ?? step, told }));
    } catch {
      // Sin almacenamiento, el borrador vive en la página.
    }
  }, [draft, step, resume, told]);

  useEffect(() => {
    if (!moved.current) return;
    window.scrollTo({ top: 0 });
    title.current?.focus({ preventScroll: true });
  }, [step]);

  const steps = stepsFor(draft);
  const index = Math.max(0, steps.findIndex((s) => s.id === step));

  const update = (patch: Draft) => {
    touched.current = true;
    setDraft({ ...draft, ...patch });
  };
  const show = (id: StepId) => {
    touched.current = true;
    moved.current = true;
    movedAt.current = performance.now();
    setErrors({});
    setBlocked(null);
    setFull(false);
    setStep(id);
  };
  const go = (delta: number, next: Draft = draft, skip: StepId[] = told, from: StepId = step) => {
    const list = stepsFor(next);
    const at = list.findIndex((s) => s.id === from);
    let to = Math.min(list.length - 1, Math.max(0, at + delta));
    // Solo al avanzar: hacia atrás se ven todos para poder corregirlos.
    while (delta > 0 && to < list.length - 1 && skip.includes(list[to].id) && !mustAsk(list[to].id, next)) {
      to += 1;
    }
    const target = list[to].id;
    if (resume && step === 'counting' && delta > 0) {
      setResume(null);
      show(list.some((s) => s.id === resume) ? resume : target);
      return;
    }
    show(target);
  };
  /** Se abrió algo bajo el dedo: un doble toque no lo elige. */
  const opened = () => {
    movedAt.current = performance.now();
  };
  /** Respuesta única: guarda y avanza. */
  const answer = (patch: Draft) => {
    const next = { ...draft, ...patch };
    // Con otro objetivo cambian las preguntas: se recorren de nuevo.
    if (patch.goal && patch.goal !== draft.goal) setResume(null);
    setDraft(next);
    go(1, next);
  };
  /** Con otra respuesta, lo que comía y los kilos ya no dicen lo mismo. */
  const pickTrend = (trend: NonNullable<Draft['trend']>) => {
    const changes = trend === 'up' || trend === 'down';
    // La primera vez, «casi igual» no borra las calorías que ya dio.
    const reset = draft.trend !== trend && (draft.trend !== undefined || changes);
    const patch: Draft = {
      trend,
      ...(reset && { knownText: '', trendKgText: '', lostOnPurpose: undefined }),
    };
    const skip = reset ? told.filter((id) => id !== 'known') : told;
    if (reset) setTold(skip);
    if (changes) {
      opened();
      update(patch);
      return;
    }
    const next = { ...draft, ...patch };
    setDraft(next);
    go(1, next, skip);
  };
  /** Cambia a la meta recomendada: su aviso ya no sale y se sigue con lo que iba después. */
  const acceptGoal = (goal: NutriGoal) => {
    const next: Draft = { ...draft, goal, goalWeightText: '' };
    // El peso meta se borró: se vuelve a preguntar.
    const skip = told.filter((id) => id !== 'goal-weight');
    setTold(skip);
    setDraft(next);
    if (draft.lowSodium && !draft.gentle && (goal === 'lose' || goal === 'recomp')) {
      // Con presión alta, bajar pide visto bueno: pasa por ahí y luego sigue donde iba.
      const list = stepsFor(next);
      setResume(list[list.findIndex((s) => s.id === 'body-fat') + 1].id);
      show('safety');
      return;
    }
    setResume(null);
    go(1, next, skip, 'body-fat');
  };
  /** Lo que aceptó de su caso: se anota y se salta lo ya contestado. */
  const accept = (items: Understood[]) => {
    const next = applyCase(draft, items);
    const skip = answeredSteps(items) as StepId[];
    // Lo que cambió hay que confirmarlo en su pantalla: ya no se brinca a donde iba.
    setResume(null);
    touched.current = true;
    setDraft(next);
    setTold(skip);
    // Si quitó el objetivo, se queda aquí para elegirlo.
    if (skip.includes('goal')) go(1, next, skip);
  };

  // Si su peso cambió, se le pregunta lo que comía y no con cuánto se mantiene.
  const ate =
    (draft.trend === 'up' || draft.trend === 'down') &&
    inRange(readNumber(draft.trendKgText), LIMITS.trendKg);
  const question =
    step === 'plan' || step === 'goal-advice'
      ? null
      : step === 'known' && ate
        ? O.ATE_QUESTION
        : O.QUESTIONS[step];
  const heading = (text: string, help?: string) => (
    <div className="flex flex-col gap-1">
      <h1
        ref={title}
        tabIndex={-1}
        className="text-3xl font-extrabold text-text outline-none focus-visible:outline-none"
      >
        {text}
      </h1>
      {help && <p className="text-base text-muted">{help}</p>}
    </div>
  );
  const nextButton = (label = 'Siguiente') => (
    <button type="button" onClick={() => go(1)} className={PRIMARY}>
      {label}
    </button>
  );
  const single = <K extends keyof Draft>(
    key: K,
    options: Option<Extract<NonNullable<Draft[K]>, string | number>>[],
    columns: 1 | 2 = 1,
  ) => (
    <OptionList
      label={question?.title ?? ''}
      options={options}
      columns={columns}
      selected={(draft[key] as Extract<NonNullable<Draft[K]>, string | number> | undefined) ?? null}
      onSelect={(value) => answer({ [key]: value } as Draft)}
    />
  );
  const multi = <K extends 'supplements' | 'obstacles'>(
    key: K,
    options: Option<NonNullable<Draft[K]>[number]>[],
    none: string,
    max = options.length,
  ) => {
    const list: string[] = draft[key] ?? [];
    return (
      <>
        <OptionList
          label={question?.title ?? ''}
          options={options}
          selected={list as NonNullable<Draft[K]>[number][]}
          onSelect={(value) => {
            const on = list.includes(value);
            if (!on && list.length >= max) {
              setFull(true);
              return;
            }
            setFull(false);
            update({
              [key]: on ? list.filter((v) => v !== value) : [...list, value],
            } as Draft);
          }}
        />
        {full && (
          <p role="alert" className="text-sm text-danger">
            Ya elegiste {max}. Quita uno para poner otro.
          </p>
        )}
        <div className={STICKY}>
          <button
            type="button"
            onClick={() => answer({ [key]: list } as Draft)}
            className={PRIMARY}
          >
            {list.length ? 'Siguiente' : none}
          </button>
        </div>
      </>
    );
  };

  /** Intenta seguir desde un paso con campos: valida y explica qué falta. */
  const submit = (event: React.FormEvent, patch: Draft, found: Errors) => {
    event.preventDefault();
    const next = { ...draft, ...patch };
    update(patch);
    setErrors(found);
    setBlocked(null);
    if (Object.values(found).some(Boolean)) return;
    const code = startError(toAnswers(next));
    if (step === 'body' && (code === 'under_age' || code === 'underweight')) {
      setBlocked(code);
      return;
    }
    if (step === 'goal-weight' && (code === 'goal_mismatch' || code === 'goal_too_low')) {
      setErrors({ goal: START_ERRORS[code].text });
      return;
    }
    go(1, next);
  };

  const submitBody = (event: React.FormEvent) => {
    const heightText = inCentimeters(draft.heightText);
    const age = readNumber(draft.ageText);
    // Con menos de 18 no es un error de dedo: se explica por qué no sigue.
    if (age !== null && age > 0 && age < 18) {
      event.preventDefault();
      setErrors({});
      setBlocked('under_age');
      return;
    }
    submit(
      event,
      { heightText },
      {
        age: rangeError(draft.ageText, LIMITS.age, 'años'),
        height: rangeError(heightText, LIMITS.heightCm, 'cm'),
        weight: rangeError(draft.weightText, LIMITS.weightKg, 'kg'),
      },
    );
  };

  const paces = () => {
    const answers = toAnswers(draft);
    const energy = energyOf(answers, start?.measured ?? null);
    return (
      <div role="group" aria-label={question?.title} className="flex flex-col gap-2">
        {O.PACES[draft.goal === 'gain' ? 'gain' : 'lose'].map(({ value, label }) => {
          const reason = paceBlock(answers, value);
          const at = { ...answers, pace: value };
          const target = caloriesFor(at, energy.maintenance, energy.source).kcal;
          const change = weeklyChange(expectedKcal(at, energy, target), energy.maintenance);
          const weekly = `unos ${num(aboutKg(change))} kg por semana`;
          const detail = answers.tracking === 'portions' ? weekly : `${num(target, 0)} kcal al día · ${weekly}`;
          const on = draft.pace === value && !reason;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={on}
              disabled={Boolean(reason)}
              onClick={() => answer({ pace: value })}
              className={`flex min-h-14 flex-col justify-center rounded-md border px-4 py-3 text-left ${
                on ? 'border-accent bg-accent-soft' : 'border-border bg-surface'
              }`}
            >
              <span className={`text-base font-semibold ${reason ? 'text-muted' : 'text-text'}`}>
                {label}
              </span>
              <span className="text-sm text-muted">{reason ?? detail}</span>
            </button>
          );
        })}
      </div>
    );
  };

  const methods = () => (
    <ul className="flex flex-col gap-3">
      {METHOD_ORDER.map((id) => {
        const method = METHODS[id];
        const reason = methodBlock(id, {
          diet: draft.diet ?? 'omnivore',
          // También cuenta la calma que pide su relación con la comida.
          gentle: toAnswers(draft).gentle,
        });
        // El primero es el estudio principal de esa forma de comer.
        const { level } = NUTRI_EVIDENCE[method.evidence[0]];
        const on = draft.method === id && !reason;
        const bestFor = method.bestFor.charAt(0).toLowerCase() + method.bestFor.slice(1);
        return (
          <li key={id}>
            <button
              type="button"
              aria-pressed={on}
              aria-labelledby={`forma-${id}`}
              aria-describedby={`forma-${id}-texto`}
              disabled={Boolean(reason)}
              onClick={() => answer({ method: id })}
              className={`flex w-full flex-col gap-1 rounded-lg border p-4 text-left ${
                on
                  ? 'border-accent bg-accent-soft'
                  : reason
                    ? 'border-border bg-surface-muted'
                    : 'border-border bg-surface'
              }`}
            >
              <span className="flex items-center justify-between gap-2">
                <span
                  id={`forma-${id}`}
                  className={`text-lg font-bold ${reason ? 'text-muted' : 'text-text'}`}
                >
                  {method.name}
                </span>
                {on && <Check aria-hidden="true" className="h-5 w-5 shrink-0 text-accent" />}
              </span>
              <span id={`forma-${id}-texto`} className="flex flex-col gap-1">
                {id === 'dash' && draft.lowSodium && (
                  <span className="text-sm font-semibold text-accent">Sugerida para ti</span>
                )}
                {reason ? (
                  <span className="text-sm text-text">{reason}</span>
                ) : (
                  <>
                    <span className="text-base text-text">{method.pitch}</span>
                    <span className="text-sm text-muted">Ideal para: {bestFor}</span>
                    <span className="text-sm text-muted">{SHORT_LEVELS[level]}</span>
                  </>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );

  const soften = (
    <SoftenPlan
      active={active && !softDone ? atWeight(active, start?.weightKg ?? active.weightKg) : null}
      today={today}
      onDone={() => setSoftDone(true)}
    />
  );

  const content = () => {
    switch (step) {
      case 'goal':
        return (
          <>
            {single('goal', O.GOALS)}
            <CaseTeller kind="comida" onAccept={accept} />
          </>
        );
      case 'sex':
        return single('sex', O.SEXES);
      case 'safety':
        return (
          <SafetyStep
            sex={draft.sex ?? 'unspecified'}
            goal={draft.goal ?? 'maintain'}
            marked={marked}
            onMark={setMarked}
            soften={soften}
            onDone={answer}
          />
        );
      case 'counting':
        return (
          <CountingStep
            value={draft.counting}
            cutting={draft.goal === 'lose' || draft.goal === 'recomp'}
            onPick={(counting) => {
              opened();
              update({ counting });
            }}
            onOpen={opened}
            onDone={answer}
            worried={worried}
            onWorry={() => setWorried(true)}
            soften={soften}
          />
        );
      case 'body':
        return (
          <form noValidate onSubmit={submitBody} className="flex flex-col gap-3">
            <Field
              label="Edad"
              unit="años"
              inputMode="numeric"
              value={draft.ageText ?? ''}
              error={errors.age}
              onChange={(ageText) => update({ ageText })}
            />
            <Field
              label="Estatura"
              unit="cm"
              inputMode="decimal"
              value={draft.heightText ?? ''}
              error={errors.height}
              onChange={(heightText) => update({ heightText })}
              onBlur={() => update({ heightText: inCentimeters(draft.heightText) })}
            />
            <Field
              label="Peso"
              unit="kg"
              inputMode="decimal"
              value={draft.weightText ?? ''}
              error={errors.weight}
              onChange={(weightText) => update({ weightText })}
            />
            {blocked && (
              <div role="alert" className="flex flex-col gap-2 rounded-lg bg-accent-soft p-4">
                <p className="text-base text-text">{START_ERRORS[blocked].text}</p>
                <StudyLinks ids={START_ERRORS[blocked].evidence} />
              </div>
            )}
            <button type="submit" className={PRIMARY}>
              Siguiente
            </button>
            {blocked === 'underweight' && (
              <button type="button" onClick={() => show('goal')} className={SECONDARY}>
                Cambiar mi objetivo
              </button>
            )}
            {blocked === 'under_age' && (
              <Link href="/nutricion" className={SECONDARY}>
                Volver a nutrición
              </Link>
            )}
          </form>
        );
      case 'weight-trend':
        return (
          <TrendStep draft={draft} onChange={update} onTrend={pickTrend} onNext={() => go(1)} soften={soften} />
        );
      case 'body-fat':
        return (
          <BodyFatStep
            draft={draft}
            errors={errors}
            onChange={update}
            onMode={(fatMode) => {
              opened();
              setErrors({});
              update({ fatMode });
            }}
            onEye={(bodyFat) => answer({ bodyFat })}
            onSubmit={(e, found) => submit(e, {}, found)}
          />
        );
      case 'goal-advice':
        return (
          <GoalAdviceStep
            draft={draft}
            heading={heading}
            onAccept={acceptGoal}
            onKeep={() => go(1)}
            onChoose={() => show('goal')}
          />
        );
      case 'goal-weight':
        return (
          <form
            noValidate
            onSubmit={(e) =>
              submit(e, {}, { goal: rangeError(draft.goalWeightText, LIMITS.goalWeightKg, 'kg') })
            }
            className="flex flex-col gap-3"
          >
            <Field
              label="Peso meta"
              unit="kg"
              inputMode="decimal"
              value={draft.goalWeightText ?? ''}
              error={errors.goal}
              onChange={(goalWeightText) => update({ goalWeightText })}
            />
            <button type="submit" className={PRIMARY}>
              Siguiente
            </button>
            <button
              type="button"
              onClick={() => answer({ goalWeightText: '' })}
              className={SECONDARY}
            >
              Sin peso meta
            </button>
          </form>
        );
      case 'meet':
        return (
          <form
            noValidate
            onSubmit={(e) =>
              submit(
                e,
                {},
                {
                  date:
                    draft.meetDate && draft.meetDate >= today
                      ? undefined
                      : 'Elige una fecha de hoy en adelante.',
                  limit: rangeError(draft.meetLimitText, LIMITS.meetLimitKg, 'kg'),
                },
              )
            }
            className="flex flex-col gap-3"
          >
            <Field
              label="Fecha de la competencia"
              type="date"
              value={draft.meetDate ?? ''}
              error={errors.date}
              onChange={(meetDate) => update({ meetDate })}
            />
            <Field
              label="Límite de tu categoría"
              unit="kg"
              inputMode="decimal"
              value={draft.meetLimitText ?? ''}
              error={errors.limit}
              onChange={(meetLimitText) => update({ meetLimitText })}
            />
            <button type="submit" className={PRIMARY}>
              Siguiente
            </button>
            <button
              type="button"
              onClick={() => answer({ meetDate: '', meetLimitText: '' })}
              className={SECONDARY}
            >
              No compito
            </button>
          </form>
        );
      case 'experience':
        return single('experience', O.EXPERIENCE);
      case 'training-days':
        return single('trainingDays', O.TRAINING_DAYS, 2);
      case 'training-minutes':
        return single('trainingMinutes', O.TRAINING_MINUTES, 2);
      case 'train-time':
        return single('trainTime', O.TRAIN_TIMES);
      case 'cardio':
        return (
          <>
            <OptionList
              label={question?.title ?? ''}
              options={O.CARDIO}
              selected={draft.cardio ?? null}
              onSelect={(cardio) => {
                if (!cardioStops({ ...draft, cardio })) return answer({ cardio });
                opened();
                update({ cardio });
              }}
            />
            {cardioStops(draft) && (
              <div ref={reveal} className="flex scroll-mb-28 scroll-mt-20 flex-col gap-3">
                <div role="alert" className="flex flex-col gap-2 rounded-lg bg-accent-soft p-4">
                  <p className="text-base text-text">{START_ERRORS.much_cardio.text}</p>
                  <StudyLinks ids={START_ERRORS.much_cardio.evidence} />
                </div>
                <button
                  type="button"
                  onClick={() => answer({ goal: 'maintain', goalWeightText: '' })}
                  className={PRIMARY}
                >
                  Mantener mi peso
                </button>
                <button type="button" onClick={() => show('goal')} className={SECONDARY}>
                  Elegir otro objetivo
                </button>
              </div>
            )}
          </>
        );
      case 'job':
        return single('job', O.JOBS);
      case 'steps':
        return single('steps', O.STEPS);
      case 'sleep':
        return single('sleep', O.SLEEP);
      case 'known':
        return (
          <form
            noValidate
            onSubmit={(e) =>
              submit(
                e,
                {},
                {
                  known:
                    rangeError(draft.knownText, LIMITS.knownMaintenance, 'kcal') ??
                    (ate && toAnswers(draft).knownMaintenance === null
                      ? 'Con esas calorías tu peso no habría cambiado así. Revísalas o toca «No lo sé».'
                      : undefined),
                },
              )
            }
            className="flex flex-col gap-3"
          >
            <Field
              label={ate ? 'Calorías que comías al día' : 'Calorías con las que te mantienes'}
              unit="kcal"
              inputMode="numeric"
              value={draft.knownText ?? ''}
              error={errors.known}
              onChange={(knownText) => update({ knownText })}
            />
            <button type="submit" className={PRIMARY}>
              Siguiente
            </button>
            <button type="button" onClick={() => answer({ knownText: '' })} className={SECONDARY}>
              No lo sé
            </button>
          </form>
        );
      case 'dieted':
        return single('dietedWeeks', O.DIETED);
      case 'pace':
        return paces();
      case 'method':
        return methods();
      case 'diet':
        return single('diet', O.DIETS);
      case 'allergens':
        return <AllergyStep draft={draft} onChange={update} onOpen={opened} onNext={() => go(1)} />;
      case 'foods':
        return (
          <>
            <FoodPicks
              diet={draft.diet ?? 'omnivore'}
              allergens={draft.allergens ?? []}
              lowSodium={Boolean(draft.lowSodium) || draft.method === 'dash'}
              favorites={draft.favorites ?? []}
              excluded={draft.excluded ?? []}
              unavailable={draft.unavailable ?? []}
              onChange={update}
            />
            <div className={STICKY}>
              {nextButton(draft.favorites?.length || draft.excluded?.length ? 'Siguiente' : 'Saltar')}
            </div>
          </>
        );
      case 'meals':
        return single('meals', draft.method === 'time-restricted' ? O.MEALS_SHORT : O.MEALS);
      case 'hungry':
        return single('hungry', O.HUNGRY);
      case 'day-pattern':
        return single('dayPattern', O.DAY_PATTERNS);
      case 'cooking':
        return single('cooking', O.COOKING);
      case 'budget':
        return single('budget', O.BUDGETS);
      case 'eating-out':
        return single('eatingOut', O.EATING_OUT);
      case 'tracking':
        return single('tracking', O.TRACKING);
      case 'obstacles':
        return multi('obstacles', O.OBSTACLES, 'Saltar', 3);
      case 'drinks':
        return single('sugaryDrinks', O.DRINKS);
      case 'alcohol':
        return single('alcohol', O.ALCOHOL);
      case 'caffeine':
        return single('caffeine', O.CAFFEINE);
      case 'bedtime':
        return single('bedtime', O.BEDTIMES);
      case 'supplements':
        return multi('supplements', O.SUPPLEMENTS, 'Ninguno');
      case 'plan':
        return (
          <PlanProposal
            draft={draft}
            start={start}
            today={today}
            heading={heading}
            onDone={() => {
              const noMenu = Boolean(toAnswers(draft).noMenu);
              rememberMenu(noMenu);
              clearSaved();
              router.push(noMenu ? '/nutricion' : '/nutricion/menu');
            }}
          />
        );
    }
  };

  return (
    <div
      className="flex flex-col gap-5"
      onClickCapture={(e) => {
        if (performance.now() - movedAt.current >= DOUBLE_TAP_MS) return;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <div className="flex items-center gap-3">
        {index === 0 ? (
          <Link href="/nutricion" aria-label="Volver a nutrición" className={ROUND}>
            <ArrowLeft aria-hidden="true" className="h-5 w-5" />
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => go(-1)}
            aria-label="Pregunta anterior"
            className={ROUND}
          >
            <ArrowLeft aria-hidden="true" className="h-5 w-5" />
          </button>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="flex justify-between gap-2 text-sm font-semibold text-muted">
            <span>{SECTION_LABELS[steps[index].section]}</span>
            <span className="tabular-nums">
              {index + 1} de {steps.length}
            </span>
          </p>
          <div
            role="progressbar"
            aria-label="Avance del cuestionario"
            aria-valuemin={1}
            aria-valuemax={steps.length}
            aria-valuenow={index + 1}
            className="h-2 overflow-hidden rounded-full bg-surface-muted"
          >
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-300"
              style={{ width: `${((index + 1) / steps.length) * 100}%` }}
            />
          </div>
        </div>
      </div>

      {question && heading(question.title, question.help)}
      {content()}
    </div>
  );
}
