'use client';

import {
  ArrowLeft,
  Building2,
  Dumbbell,
  House,
  PersonStanding,
  Sparkles,
  Trophy,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import ExercisePicks from '../../../../components/planner/ExercisePicks';
import OptionList, { type Option } from '../../../../components/planner/OptionList';
import Proposal from '../../../../components/planner/Proposal';
import type { MuscleGroup } from '../../../../lib/exercises/muscles';
import {
  COMP_LIFTS,
  fromAnswers,
  SECTION_LABELS,
  stepsFor,
  toAnswers,
  type Draft,
  type SleepHours,
  type StepId,
  type StressLevel,
} from '../../../../lib/planner/draft';
import { AREA_OPTIONS } from '../../../../lib/planner/labels';
import { METHODS, SPLITS } from '../../../../lib/planner/methods';
import { STATIONS } from '../../../../lib/planner/pool';
import type { PlannerStart } from '../../../../lib/planner/store';
import type { CompLift, PlannerAnswers } from '../../../../lib/planner/types';
import { LIFT_LABELS } from '../../../../lib/programs/catalog';
import { todayLocal } from '../../../../lib/programs/format';

const DRAFT_KEY = 'h83-planner-draft';
const PRIMARY =
  'flex h-14 w-full items-center justify-center gap-2 rounded-md bg-accent px-5 text-base font-semibold text-on-accent disabled:opacity-50';
const SECONDARY =
  'flex h-12 w-full items-center justify-center rounded-md bg-surface-muted px-5 text-sm font-semibold text-text';
const CARD = 'rounded-lg border border-border bg-surface p-4';
const FIELD =
  'numeric h-14 w-full rounded-md border border-border-input bg-surface px-4 text-xl text-text';
const ROUND =
  'flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-surface-muted text-text';

const GOALS: Option<PlannerAnswers['goal']>[] = [
  {
    value: 'hypertrophy',
    label: 'Ganar músculo',
    hint: 'Hipertrofia: series por músculo, cerca del fallo',
    Icon: Dumbbell,
  },
  {
    value: 'powerlifting',
    label: 'Subir mis levantamientos',
    hint: 'Powerlifting: sentadilla, banca y peso muerto',
    Icon: Trophy,
  },
];
const EXPERIENCE: Option<PlannerAnswers['experience']>[] = [
  { value: 'new', label: 'Menos de 6 meses', hint: 'O vuelvo después de mucho tiempo' },
  { value: 'early', label: 'De 6 meses a 2 años' },
  { value: 'intermediate', label: 'De 2 a 5 años' },
  { value: 'advanced', label: 'Más de 5 años' },
];
const PHASES: Option<PlannerAnswers['phase']>[] = [
  { value: 'surplus', label: 'Subiendo de peso', hint: 'Como un poco más de lo que gasto' },
  { value: 'maintenance', label: 'Manteniéndome' },
  { value: 'deficit', label: 'Bajando de peso', hint: 'Conservo el volumen, sin subirlo' },
];
const EQUIPMENT: Option<PlannerAnswers['equipment']>[] = [
  { value: 'gym', label: 'En un gimnasio', hint: 'Barras, máquinas y poleas', Icon: Building2 },
  { value: 'home-barbell', label: 'En casa, con barra', hint: 'Barra, rack y banco', Icon: House },
  { value: 'dumbbells', label: 'Solo mancuernas', hint: 'Con un banco', Icon: Dumbbell },
  { value: 'bodyweight', label: 'Con mi peso', hint: 'Y una barra de dominadas', Icon: PersonStanding },
];
const HOME_STATIONS = ['rack', 'bench', 'pull-up-bar'];
const PRIORITIES: MuscleGroup[] = [
  'pecho',
  'espalda',
  'hombros',
  'bíceps',
  'tríceps',
  'glúteos',
  'cuádriceps',
  'isquiotibiales',
  'pantorrillas',
  'core',
];
const VOLUMES: Option<string>[] = [
  { value: 'unknown', label: 'No sé' },
  { value: 'none', label: 'Ahora no entreno' },
  { value: '1-4', label: '1 a 4 series' },
  { value: '5-10', label: '5 a 10 series' },
  { value: '11-18', label: '11 a 18 series' },
  { value: '19-plus', label: '19 o más' },
];
const WEEKDAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const SAFETY = [
  'Dolor en el pecho, mareos o desmayos',
  'Una enfermedad del corazón, presión alta u otra enfermedad crónica',
  'Medicinas para una de esas enfermedades',
  'Una lesión reciente o una cirugía',
  'Embarazo o parto reciente',
  'Un profesional de la salud te pidió entrenar con supervisión',
];

const METHOD_IDS = {
  hypertrophy: ['balanced', 'high-volume', 'low-volume-hard', 'top-set-backoff'],
  powerlifting: ['undulating', 'block', 'linear', 'rpe-top-set'],
} as const;
const SPLIT_IDS = ['full-body', 'upper-lower', 'push-pull-legs', 'body-part'] as const;

const toggle = <T,>(list: readonly T[], value: T): T[] =>
  list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const addDays = (date: string, days: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** Cuestionario por secciones y propuesta de rutina a la medida. */
export default function PersonalPlanPage() {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>({});
  const [step, setStep] = useState<StepId>('goal');
  const [concern, setConcern] = useState(false);
  const [estimated, setEstimated] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const today = todayLocal();

  useEffect(() => {
    let saved: Draft | null = null;
    try {
      saved = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null') as Draft | null;
    } catch {
      // Borrador ilegible: se empieza de nuevo.
    }
    const again = new URLSearchParams(window.location.search).has('desde');
    if (saved && !again) setDraft(saved);
    let cancelled = false;
    // Sin sesión o sin red el cuestionario funciona igual, desde cero.
    void fetch('/api/planner')
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { start?: PlannerStart } | null) => {
        if (cancelled || !body?.start) return;
        const { gym, last, maxes } = body.start;
        const known = COMP_LIFTS.filter((lift) => maxes[lift]);
        setEstimated(known.length > 0);
        setDraft((now) => {
          const base = last && (again || !saved) ? { ...fromAnswers(last), ...now } : now;
          return {
            ...base,
            unavailable: base.unavailable ?? gym.unavailable,
            missingStations: base.missingStations ?? gym.missingStations,
            maxes: {
              ...base.maxes,
              // Las marcas recientes mandan sobre las del bloque anterior.
              ...Object.fromEntries(known.map((lift) => [lift, String(maxes[lift])])),
              ...now.maxes,
            },
          };
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (Object.keys(draft).length === 0) return;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // Sin almacenamiento, el borrador vive en la página.
    }
  }, [draft]);

  useEffect(() => {
    if (!moved.current) return;
    window.scrollTo({ top: 0 });
    title.current?.focus({ preventScroll: true });
  }, [step]);

  const steps = stepsFor(draft);
  const index = Math.max(0, steps.findIndex((s) => s.id === step));
  const go = (delta: number, next: Draft = draft) => {
    moved.current = true;
    const list = stepsFor(next);
    const at = list.findIndex((s) => s.id === step);
    setStep(list[Math.min(list.length - 1, Math.max(0, at + delta))].id);
  };
  /** Respuesta única: guarda y avanza. */
  const answer = (patch: Draft) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    go(1, next);
  };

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
  const nextButton = (label = 'Siguiente', disabled = false) => (
    <button type="button" onClick={() => go(1)} disabled={disabled} className={PRIMARY}>
      {label}
    </button>
  );

  const maxesReady = COMP_LIFTS.every((lift) => {
    const kg = Number(draft.maxes?.[lift]);
    return kg >= 20 && kg <= 600;
  });
  const meetSoon = Boolean(draft.meetDate) && draft.meetDate! < addDays(today, 14);
  const powerlifting = draft.goal === 'powerlifting';
  const days = draft.daysPerWeek ?? 3;
  const stations =
    draft.equipment === 'gym'
      ? STATIONS
      : STATIONS.filter((s) =>
          draft.equipment === 'bodyweight'
            ? ['pull-up-bar', 'dip-bars'].includes(s.value)
            : HOME_STATIONS.includes(s.value),
        );

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-5 bg-bg p-4">
      <div className="flex items-center gap-3">
        {index === 0 ? (
          <Link href="/programas" aria-label="Volver a programas" className={ROUND}>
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
          <p className="flex justify-between text-sm font-semibold text-muted">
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
              className="h-full rounded-full bg-accent transition-all duration-300"
              style={{ width: `${((index + 1) / steps.length) * 100}%` }}
            />
          </div>
        </div>
      </div>

      {step === 'goal' && (
        <>
          {heading(
            '¿Qué quieres lograr?',
            'Son unas 25 preguntas de un toque. Puedes salir y seguir después.',
          )}
          <OptionList
            label="Objetivo"
            options={GOALS}
            selected={draft.goal ?? null}
            onSelect={(goal) =>
              answer({
                goal,
                // Powerlifting necesita barra.
                ...(goal === 'powerlifting' &&
                  draft.equipment !== 'gym' &&
                  draft.equipment !== 'home-barbell' && { equipment: undefined }),
              })
            }
          />
        </>
      )}

      {step === 'experience' && (
        <>
          {heading('¿Cuánto llevas entrenando?', 'Cuenta solo el tiempo constante.')}
          <OptionList
            label="Experiencia"
            options={EXPERIENCE}
            selected={draft.experience ?? null}
            onSelect={(experience) => answer({ experience })}
          />
        </>
      )}

      {step === 'maxes' && (
        <>
          {heading(
            '¿Cuánto levantas?',
            estimated
              ? 'Los calculé con tus series. Corrígelos si no reflejan cómo estás hoy.'
              : 'Tu máximo a una repetición, o el que crees que harías hoy.',
          )}
          <div className="flex flex-col gap-3">
            {COMP_LIFTS.map((lift) => (
              <label key={lift} className="flex flex-col gap-1">
                <span className="text-sm font-semibold text-text">
                  {LIFT_LABELS[lift]} (kg)
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  min={20}
                  max={600}
                  step={0.5}
                  value={draft.maxes?.[lift] ?? ''}
                  onChange={(e) =>
                    setDraft({ ...draft, maxes: { ...draft.maxes, [lift]: e.target.value } })
                  }
                  className={FIELD}
                />
              </label>
            ))}
          </div>
          <p className="text-sm text-muted">
            ¿No lo sabes? Pon un peso que hagas 5 veces y súmale 15 %.
          </p>
          {nextButton('Siguiente', !maxesReady)}
        </>
      )}

      {step === 'deadlift-style' && (
        <>
          {heading('¿Cómo haces el peso muerto?')}
          <OptionList
            label="Estilo de peso muerto"
            options={[
              { value: 'conventional', label: 'Convencional', hint: 'Manos por fuera de las piernas' },
              { value: 'sumo', label: 'Sumo', hint: 'Pies abiertos, manos por dentro' },
            ]}
            selected={draft.deadliftStyle ?? null}
            onSelect={(v) => answer({ deadliftStyle: v as 'conventional' | 'sumo' })}
          />
        </>
      )}

      {step === 'focus' && (
        <>
          {heading('¿Cuál quieres subir más?', 'Recibirá más series.')}
          <OptionList
            label="Levantamiento prioritario"
            options={[
              ...COMP_LIFTS.map((l) => ({ value: l as string, label: LIFT_LABELS[l] })),
              { value: 'all', label: 'Los tres por igual' },
            ]}
            selected={draft.focus === null ? 'all' : (draft.focus ?? null)}
            onSelect={(v) => answer({ focus: v === 'all' ? null : (v as CompLift) })}
          />
        </>
      )}

      {step === 'sticking' && (
        <>
          {heading('¿Dónde se te atora?', 'Sirve para elegir la variante que practicarás.')}
          <OptionList
            label="Punto débil"
            options={[
              {
                value: 'bottom',
                label:
                  draft.focus === 'deadlift'
                    ? 'Al despegar del piso'
                    : draft.focus === 'squat'
                      ? 'Al salir de abajo'
                      : 'Al despegar del pecho',
              },
              { value: 'middle', label: 'A la mitad' },
              { value: 'lockout', label: 'Al terminar' },
              { value: 'none', label: 'No sé' },
            ]}
            selected={draft.stickingPoint === null ? 'none' : (draft.stickingPoint ?? null)}
            onSelect={(v) =>
              answer({
                stickingPoint: v === 'none' ? null : (v as 'bottom' | 'middle' | 'lockout'),
              })
            }
          />
        </>
      )}

      {step === 'meet' && (
        <>
          {heading(
            '¿Tienes competencia?',
            'Con la fecha organizo las semanas para que llegues descansado.',
          )}
          <label className="flex flex-col gap-1">
            <span className="text-sm font-semibold text-text">Fecha de la competencia</span>
            <input
              type="date"
              min={addDays(today, 14)}
              max={addDays(today, 168)}
              value={draft.meetDate ?? ''}
              onChange={(e) => setDraft({ ...draft, meetDate: e.target.value })}
              className="h-14 w-full rounded-md border border-border-input bg-surface px-4 text-base text-text"
            />
          </label>
          {meetSoon && (
            <p role="alert" className="text-sm text-danger">
              Faltan menos de dos semanas: ya no conviene cambiar tu entreno. Elige una fecha
              posterior o sigue sin fecha.
            </p>
          )}
          {nextButton('Usar esta fecha', !draft.meetDate || meetSoon)}
          <button type="button" onClick={() => answer({ meetDate: '' })} className={SECONDARY}>
            No tengo competencia
          </button>
        </>
      )}

      {step === 'priorities' && (
        <>
          {heading('¿Qué quieres hacer crecer más?', 'Hasta tres músculos, o ninguno.')}
          <OptionList
            label="Músculos prioritarios"
            columns={2}
            options={PRIORITIES.map((g) => ({ value: g, label: capital(g) }))}
            selected={draft.priorities ?? []}
            onSelect={(g) => {
              const next = toggle(draft.priorities ?? [], g);
              if (next.length <= 3) setDraft({ ...draft, priorities: next });
            }}
          />
          {nextButton(draft.priorities?.length ? 'Siguiente' : 'Todo por igual')}
        </>
      )}

      {step === 'volume' && (
        <>
          {heading(
            '¿Cuántas series haces hoy?',
            'Series pesadas por músculo a la semana. Evita que empieces con demasiado.',
          )}
          <OptionList
            label="Series actuales"
            columns={2}
            options={VOLUMES}
            selected={draft.currentVolume === null ? 'unknown' : (draft.currentVolume ?? null)}
            onSelect={(v) =>
              answer({
                currentVolume: v === 'unknown' ? null : (v as PlannerAnswers['currentVolume']),
              })
            }
          />
        </>
      )}

      {step === 'phase' && (
        <>
          {heading('¿Qué está haciendo tu peso?')}
          <OptionList
            label="Etapa"
            options={PHASES}
            selected={draft.phase ?? null}
            onSelect={(phase) => answer({ phase })}
          />
        </>
      )}

      {step === 'days' && (
        <>
          {heading(
            '¿Cuántos días por semana?',
            'Los que puedas cumplir casi siempre, no los ideales.',
          )}
          <OptionList
            label="Días por semana"
            columns={2}
            options={([2, 3, 4, 5, 6] as const).map((n) => ({ value: n, label: `${n} días` }))}
            selected={draft.daysPerWeek ?? null}
            onSelect={(daysPerWeek) =>
              answer({
                daysPerWeek,
                ...(draft.weekdays?.length !== daysPerWeek && { weekdays: [] }),
              })
            }
          />
        </>
      )}

      {step === 'weekdays' && (
        <>
          {heading('¿Qué días?', `Elige ${days}, o deja que varíen.`)}
          <OptionList
            label="Días de entreno"
            columns={2}
            options={WEEKDAYS.map((label, value) => ({ value, label }))}
            selected={draft.weekdays ?? []}
            onSelect={(day) => {
              const next = toggle(draft.weekdays ?? [], day);
              if (next.length <= days) setDraft({ ...draft, weekdays: next });
            }}
          />
          {nextButton(
            draft.weekdays?.length === days
              ? 'Siguiente'
              : `Llevas ${draft.weekdays?.length ?? 0} de ${days}`,
            draft.weekdays?.length !== days,
          )}
          <button type="button" onClick={() => answer({ weekdays: [] })} className={SECONDARY}>
            Cambian cada semana
          </button>
        </>
      )}

      {step === 'minutes' && (
        <>
          {heading('¿Cuánto tiempo por entreno?', 'Con calentamiento y descansos.')}
          <OptionList
            label="Minutos por entreno"
            columns={2}
            options={([30, 45, 60, 75, 90] as const).map((n) => ({
              value: n,
              label: n === 90 ? '90 min o más' : `${n} min`,
            }))}
            selected={draft.minutes ?? null}
            onSelect={(minutes) => answer({ minutes })}
          />
        </>
      )}

      {step === 'equipment' && (
        <>
          {heading('¿Dónde entrenas?')}
          <OptionList
            label="Equipo"
            options={powerlifting ? EQUIPMENT.slice(0, 2) : EQUIPMENT}
            selected={draft.equipment ?? null}
            onSelect={(equipment) => answer({ equipment })}
          />
          {powerlifting && (
            <p className="text-sm text-muted">Para powerlifting necesitas barra, rack y banco.</p>
          )}
        </>
      )}

      {step === 'stations' && (
        <>
          {heading(
            '¿Qué NO hay donde entrenas?',
            'Marca lo que falta y uso otra opción para el mismo músculo.',
          )}
          <OptionList
            label="Equipo que falta"
            columns={2}
            options={stations}
            selected={draft.missingStations ?? []}
            onSelect={(s) =>
              setDraft({ ...draft, missingStations: toggle(draft.missingStations ?? [], s) })
            }
          />
          {nextButton(draft.missingStations?.length ? 'Siguiente' : 'Hay de todo')}
        </>
      )}

      {step === 'tools' && (
        <>
          {heading('¿Con qué te gusta entrenar?', 'Para crecer, máquinas y peso libre rinden parecido.')}
          <OptionList
            label="Preferencia de equipo"
            options={[
              { value: 'mixed', label: 'Un poco de todo' },
              { value: 'free-weights', label: 'Más peso libre', hint: 'Barras y mancuernas' },
              { value: 'machines', label: 'Más máquinas y poleas' },
            ]}
            selected={draft.tools ?? null}
            onSelect={(v) => answer({ tools: v as PlannerAnswers['tools'] })}
          />
        </>
      )}

      {step === 'method' && (
        <>
          {heading(
            '¿Qué forma de entrenar prefieres?',
            'Todas funcionan. Elige la que se te antoje seguir.',
          )}
          <button
            type="button"
            aria-pressed={draft.method === 'auto'}
            onClick={() => answer({ method: 'auto' })}
            className="flex min-h-14 items-center gap-3 rounded-md bg-accent px-4 py-3 text-left text-on-accent"
          >
            <Sparkles aria-hidden="true" className="h-6 w-6 shrink-0" />
            <span>
              <span className="block text-base font-semibold">Elige por mí</span>
              <span className="block text-sm">La que mejor va con tu perfil</span>
            </span>
          </button>
          <ul className="flex flex-col gap-3">
            {METHOD_IDS[draft.goal ?? 'hypertrophy'].map((id) => {
              const method = METHODS[id];
              return (
                <li key={id} className={`${CARD} flex flex-col gap-3`}>
                  <div className="flex flex-col gap-1">
                    <h2 className="text-lg font-bold text-text">{method.name}</h2>
                    <p className="text-base text-text">{method.pitch}</p>
                    <p className="text-sm text-muted">Va bien si: {method.bestFor}</p>
                  </div>
                  <button
                    type="button"
                    aria-pressed={draft.method === id}
                    onClick={() => answer({ method: id })}
                    className={`h-12 rounded-md text-sm font-semibold ${
                      draft.method === id
                        ? 'bg-accent-soft text-accent'
                        : 'bg-surface-muted text-text'
                    }`}
                  >
                    Elegir {method.name.toLowerCase()}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {step === 'split' && (
        <>
          {heading(
            '¿Cómo repartimos la semana?',
            'Con el mismo número de series, el resultado es parecido.',
          )}
          <OptionList
            label="División de la semana"
            options={[
              { value: 'auto' as const, label: 'Elige por mí', Icon: Sparkles },
              ...SPLIT_IDS.filter((id) => SPLITS[id].days.includes(days)).map((id) => ({
                value: id,
                label: SPLITS[id].name,
                hint: SPLITS[id].pitch,
              })),
            ]}
            selected={draft.split ?? null}
            onSelect={(split) => answer({ split })}
          />
        </>
      )}

      {step === 'reps' && (
        <>
          {heading(
            '¿Qué series disfrutas más?',
            powerlifting ? 'Solo cambia tus accesorios.' : 'Cerca del fallo, todas hacen crecer.',
          )}
          <OptionList
            label="Rango de repeticiones"
            options={[
              { value: 'mixed', label: 'Mezcladas', hint: 'Pesadas primero, ligeras al final' },
              { value: 'low', label: 'Pesadas', hint: 'De 5 a 8 repeticiones' },
              { value: 'high', label: 'Largas', hint: 'De 10 a 20, más ligeras para las articulaciones' },
            ]}
            selected={draft.reps ?? null}
            onSelect={(v) => answer({ reps: v as PlannerAnswers['reps'] })}
          />
        </>
      )}

      {step === 'supersets' && (
        <>
          {heading(
            '¿Usamos superseries?',
            'Dos ejercicios seguidos de músculos distintos. Ahorran tiempo y se sienten más duras.',
          )}
          <OptionList
            label="Superseries"
            options={[
              { value: 'yes', label: 'Sí, cuando ahorren tiempo' },
              { value: 'no', label: 'No, prefiero descansar' },
            ]}
            selected={draft.supersets === undefined ? null : draft.supersets ? 'yes' : 'no'}
            onSelect={(v) => answer({ supersets: v === 'yes' })}
          />
        </>
      )}

      {step === 'exercises' && (
        <>
          {heading(
            '¿Ejercicios que amas u odias?',
            'Corazón para conservarlo, prohibido para no verlo. Puedes saltarlo.',
          )}
          <ExercisePicks
            equipment={draft.equipment ?? 'gym'}
            favorites={draft.favorites ?? []}
            excluded={draft.excluded ?? []}
            onChange={(patch) => setDraft({ ...draft, ...patch })}
          />
          {nextButton(
            draft.favorites?.length || draft.excluded?.length ? 'Siguiente' : 'Saltar',
          )}
        </>
      )}

      {step === 'sleep' && (
        <>
          {heading('¿Cuánto duermes?', 'Casi todas las noches.')}
          <OptionList
            label="Horas de sueño"
            options={[
              { value: '7-plus', label: '7 horas o más' },
              { value: '6-7', label: 'Entre 6 y 7' },
              { value: 'less-6', label: 'Menos de 6' },
            ]}
            selected={draft.sleep ?? null}
            onSelect={(v) => answer({ sleep: v as SleepHours })}
          />
        </>
      )}

      {step === 'stress' && (
        <>
          {heading('¿Qué tan cargados son tus días?', 'Trabajo, escuela, casa.')}
          <OptionList
            label="Estrés"
            options={[
              { value: 'low', label: 'Tranquilos' },
              { value: 'medium', label: 'Normales' },
              { value: 'high', label: 'Pesados', hint: 'Mucho estrés o trabajo físico' },
            ]}
            selected={draft.stress ?? null}
            onSelect={(v) => answer({ stress: v as StressLevel })}
          />
        </>
      )}

      {step === 'sport' && (
        <>
          {heading('¿Haces cardio u otro deporte?')}
          <OptionList
            label="Otro deporte"
            options={[
              { value: 'none', label: 'No' },
              { value: 'light', label: 'Poco', hint: 'Camino o hago cardio suave' },
              { value: 'hard', label: 'Bastante', hint: 'Corro, juego o entreno duro 2 veces o más' },
            ]}
            selected={draft.otherSport ?? null}
            onSelect={(v) => answer({ otherSport: v as PlannerAnswers['otherSport'] })}
          />
        </>
      )}

      {step === 'sore' && (
        <>
          {heading(
            '¿Alguna molestia al entrenar?',
            'Evitaré los ejercicios que más cargan esa zona.',
          )}
          <OptionList
            label="Zonas con molestias"
            columns={2}
            options={AREA_OPTIONS}
            selected={draft.soreAreas ?? []}
            onSelect={(a) => setDraft({ ...draft, soreAreas: toggle(draft.soreAreas ?? [], a) })}
          />
          {nextButton(draft.soreAreas?.length ? 'Siguiente' : 'Ninguna')}
        </>
      )}

      {step === 'age' && (
        <>
          {heading('¿Qué edad tienes?')}
          <OptionList
            label="Edad"
            columns={2}
            options={[
              { value: 'under-18', label: 'Menos de 18' },
              { value: '18-39', label: '18 a 39' },
              { value: '40-59', label: '40 a 59' },
              { value: '60-plus', label: '60 o más' },
            ]}
            selected={draft.age ?? null}
            onSelect={(v) => answer({ age: v as PlannerAnswers['age'] })}
          />
        </>
      )}

      {step === 'safety' && (
        <>
          {heading('Por tu seguridad', '¿Tienes algo de esto? No se guarda tu respuesta.')}
          <ul className={`${CARD} flex list-disc flex-col gap-2 pl-8 text-base text-text`}>
            {SAFETY.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          {concern ? (
            <div role="alert" className="flex flex-col gap-3 rounded-lg bg-accent-soft p-4">
              <p className="text-base text-text">
                Habla con un profesional de la salud antes de empezar. Esta app no puede valorar
                tu caso. También puedes contestar el{' '}
                <a
                  href="https://eparmedx.com"
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-accent underline"
                >
                  cuestionario PAR-Q+ oficial
                </a>
                .
              </p>
              {nextButton('Ya tengo su visto bueno')}
            </div>
          ) : (
            <>
              {nextButton('Nada de esto')}
              <button type="button" onClick={() => setConcern(true)} className={SECONDARY}>
                Sí, algo de la lista
              </button>
            </>
          )}
        </>
      )}

      {step === 'plan' && (
        <Proposal
          answers={toAnswers(draft)}
          today={today}
          heading={heading}
          onChange={(patch) => setDraft({ ...draft, ...patch })}
          onDone={(id) => {
            try {
              localStorage.removeItem(DRAFT_KEY);
            } catch {
              // Nada que limpiar.
            }
            router.push(`/programas/${id}`);
          }}
        />
      )}
    </main>
  );
}
