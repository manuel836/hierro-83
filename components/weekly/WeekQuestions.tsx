'use client';

import { Check, Dumbbell, GlassWater, HeartPulse, Moon, Scale, Utensils, Video, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import type { MuscleGroup } from '../../lib/exercises/muscles';
import type { NutriWeekAnswers, WarningSign } from '../../lib/nutriplan/types';
import { AREA_OPTIONS } from '../../lib/planner/labels';
import type { Recovery, SoreArea, WeeklyAnswers } from '../../lib/planner/types';
import { hadTrouble, missing } from '../../lib/weekly/ask';
import type { FactLine, QuestionId, WeekAnswers, WeekReview } from '../../lib/weekly/types';
import { OBSTACLES } from '../nutriplan/options';
import type { Option } from '../planner/OptionList';

const HOW: Option<Recovery>[] = [
  { value: 'good', label: 'Bien' },
  { value: 'fair', label: 'Regular' },
  { value: 'poor', label: 'Mal' },
];
const MOTIVATION: Option<WeeklyAnswers['motivation']>[] = [
  { value: 'high', label: 'Muchas' },
  { value: 'medium', label: 'Normales' },
  { value: 'low', label: 'Pocas' },
];
const STRENGTH: Option<NutriWeekAnswers['strength']>[] = [
  { value: 'up', label: 'Subió' },
  { value: 'same', label: 'Igual' },
  { value: 'down', label: 'Bajó' },
  { value: 'no-training', label: 'No entrené' },
];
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

const PARTS: { title: string; ids: QuestionId[] }[] = [
  { title: 'Cómo te sentiste', ids: ['energy', 'sleep', 'motivation'] },
  { title: 'Tu entreno', ids: ['strength', 'sore', 'pain', 'time'] },
  { title: 'Tu comida', ids: ['adherence', 'hunger', 'obstacle', 'scale'] },
  { title: 'Tu salud', ids: ['signs'] },
];

const ICONS: Record<FactLine['id'], LucideIcon> = {
  training: Dumbbell,
  food: Utensils,
  weight: Scale,
  videos: Video,
  sleep: Moon,
  water: GlassWater,
  cardio: HeartPulse,
};

const yesNo = (value: boolean | undefined) => (value === undefined ? undefined : value ? 'yes' : 'no');
const idOf = (id: QuestionId) => `pregunta-${id}`;

interface WeekQuestionsProps {
  review: WeekReview;
  form: Partial<WeekAnswers>;
  onChange: (form: Partial<WeekAnswers>) => void;
  onSend: (answers: WeekAnswers) => void;
  busy: boolean;
}

/** El cuestionario de la semana: solo lo que la app no sabe ya. */
export default function WeekQuestions({ review, form, onChange, onSend, busy }: WeekQuestionsProps) {
  /** Ya quiso seguir con algo sin contestar. */
  const [marked, setMarked] = useState(false);
  const left = missing(review.ask, form);
  const set = (patch: Partial<WeekAnswers>) => onChange({ ...form, ...patch });

  function send() {
    if (left.length === 0) {
      onSend(form as WeekAnswers);
      return;
    }
    setMarked(true);
    const first = document.getElementById(idOf(left[0]));
    first?.scrollIntoView({ block: 'center' });
    first?.focus({ preventScroll: true });
  }

  const questions: Record<QuestionId, React.ReactNode> = {
    energy: (
      <Choices
        id="energy"
        title="¿Cómo anduviste de energía?"
        help="En el día y al entrenar."
        options={HOW}
        value={form.energy}
        onSelect={(energy) => set({ energy })}
      />
    ),
    sleep: (
      <Choices id="sleep" title="¿Cómo dormiste?" options={HOW} value={form.sleep} onSelect={(sleep) => set({ sleep })} />
    ),
    motivation: (
      <Choices
        id="motivation"
        title="¿Ganas de entrenar?"
        options={MOTIVATION}
        value={form.motivation}
        onSelect={(motivation) => set({ motivation })}
      />
    ),
    strength: (
      <Choices
        id="strength"
        title="¿Cómo va tu fuerza?"
        options={STRENGTH}
        value={form.strength}
        onSelect={(strength) => set({ strength })}
      />
    ),
    sore: (
      <Which
        id="sore"
        title="¿Algún músculo seguía adolorido al volver a entrenarlo?"
        help="El músculo, no una articulación."
        options={GROUPS.map((group) => ({ value: group, label: group }))}
        chosen={form.stillSore}
        onChange={(stillSore) => set({ stillSore })}
      />
    ),
    pain: (
      <Which
        id="pain"
        title="¿Alguna molestia en una articulación?"
        options={AREA_OPTIONS}
        chosen={form.pain?.map((p) => p.area)}
        onChange={(areas) =>
          set({
            pain: areas?.map((area) => form.pain?.find((p) => p.area === area) ?? { area, level: 3 }),
          })
        }
      >
        {form.pain?.map(({ area, level }) => (
          <PainLevel
            key={area}
            area={area}
            level={level}
            onChange={(next) =>
              set({ pain: form.pain!.map((p) => (p.area === area ? { area, level: next } : p)) })
            }
          />
        ))}
      </Which>
    ),
    time: (
      <Choices
        id="time"
        title="¿Te alcanzó el tiempo para entrenar?"
        options={YES_NO}
        value={yesNo(form.timeOk)}
        onSelect={(value) => set({ timeOk: value === 'yes' })}
      />
    ),
    adherence: (
      <Choices
        id="adherence"
        title="¿Qué tanto seguiste tu plan de comida?"
        options={ADHERENCE}
        value={form.adherence}
        onSelect={(adherence) => set({ adherence })}
      />
    ),
    hunger: (
      <Choices id="hunger" title="¿Cuánta hambre tuviste?" options={HUNGER} value={form.hunger} onSelect={(hunger) => set({ hunger })} />
    ),
    obstacle: hadTrouble(form) && (
      <Choices
        id="obstacle"
        title="¿Qué te estorbó más?"
        options={OBSTACLE}
        value={form.obstacle}
        onSelect={(obstacle) => set({ obstacle })}
      />
    ),
    scale: (
      <Choices
        id="scale"
        title="¿Algo movió tu báscula?"
        help="Empezaste creatina, estás en tus días, viajaste o comiste mucha sal."
        options={YES_NO}
        value={yesNo(form.waterShift)}
        onSelect={(value) => set({ waterShift: value === 'yes' })}
      />
    ),
    signs: (
      <Signs
        signs={form.signs}
        options={SIGNS.filter((s) => s.value !== 'no-period' || review.periods)}
        onChange={(signs) => set({ signs })}
      />
    ),
  };

  return (
    <>
      <div>
        <h1 className="text-3xl font-extrabold text-text">¿Cómo te fue esta semana?</h1>
        <p className="text-base text-muted">
          {review.areas.length > 1
            ? 'Con esto y tus datos ajusto tu rutina y tu comida, juntas.'
            : review.areas[0] === 'training'
              ? 'Con esto y tus series ajusto tu rutina.'
              : 'Con esto y tus datos ajusto tu plan de comida.'}
        </p>
      </div>

      {review.facts.length > 0 && (
        <section aria-label="Lo que ya sé" className="rounded-lg border border-border bg-surface p-4">
          <h2 className="text-base font-bold text-text">Lo que ya sé</h2>
          <ul className="mt-2 flex flex-col gap-2">
            {review.facts.map(({ id, text }) => {
              const Icon = ICONS[id];
              return (
                <li key={id} className="flex gap-3 text-sm text-text">
                  <Icon aria-hidden="true" className="h-5 w-5 shrink-0 text-accent" />
                  <span className="min-w-0">{text}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {PARTS.map(({ title, ids }) => {
        const own = ids.filter((id) => review.ask.includes(id));
        if (own.length === 0) return null;
        return (
          <section key={title} aria-label={title} className="flex flex-col gap-5">
            <h2 className="border-t border-border pt-5 text-xl font-bold text-text">{title}</h2>
            {own.map((id) => (
              <div key={id} className="empty:hidden">
                {questions[id]}
                {marked && left.includes(id) && (
                  <p className="mt-2 text-sm font-semibold text-danger">Te falta contestar esta.</p>
                )}
              </div>
            ))}
          </section>
        );
      })}

      <div className="flex flex-col gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={send}
          className="flex h-14 w-full items-center justify-center rounded-md bg-accent px-5 text-base font-semibold text-on-accent disabled:opacity-50"
        >
          {busy ? 'Revisando…' : 'Ver mis ajustes'}
        </button>
        {left.length > 0 && (
          <p role="status" className="text-center text-sm text-muted">
            {left.length === 1 ? 'Falta 1 pregunta' : `Faltan ${left.length} preguntas`}
          </p>
        )}
      </div>
    </>
  );
}

function Question({
  id,
  title,
  help,
  children,
}: {
  id: QuestionId;
  title: string;
  help?: string;
  children: React.ReactNode;
}) {
  return (
    <fieldset id={idOf(id)} tabIndex={-1} className="min-w-0 scroll-mt-4 outline-none">
      <legend className="text-base font-bold text-text">{title}</legend>
      {help && <p className="text-sm text-muted">{help}</p>}
      <div className="mt-2 flex flex-col gap-3">{children}</div>
    </fieldset>
  );
}

interface SegmentsProps<T extends string> {
  options: Option<T>[];
  value: T | undefined;
  onSelect: (value: T) => void;
}

/** Una sola opción; con muchas, en dos columnas. */
function Segments<T extends string>({ options, value, onSelect }: SegmentsProps<T>) {
  return (
    <div className={`grid gap-2 ${options.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
      {options.map((option) => {
        const on = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            onClick={() => onSelect(option.value)}
            className={`min-h-12 rounded-md border px-2 py-1 text-sm font-semibold ${
              on ? 'border-accent bg-accent-soft text-accent' : 'border-border bg-surface text-text'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function Choices<T extends string>({
  options,
  value,
  onSelect,
  ...question
}: SegmentsProps<T> & { id: QuestionId; title: string; help?: string }) {
  return (
    <Question {...question}>
      <Segments options={options} value={value} onSelect={onSelect} />
    </Question>
  );
}

/** «No» contesta de un toque; con «Sí» aparecen las opciones y hay que marcar al menos una. */
function Which<T extends string>({
  options,
  chosen,
  onChange,
  children,
  ...question
}: {
  id: QuestionId;
  title: string;
  help?: string;
  options: { value: T; label: string }[];
  /** Vacío es «no»; undefined, sin contestar. */
  chosen: T[] | undefined;
  onChange: (chosen: T[] | undefined) => void;
  children?: React.ReactNode;
}) {
  const [yes, setYes] = useState((chosen?.length ?? 0) > 0);
  const now = chosen ?? [];
  function toggle(value: T) {
    const next = now.includes(value) ? now.filter((one) => one !== value) : [...now, value];
    // Sin nada marcado la pregunta vuelve a quedar sin contestar.
    onChange(next.length === 0 ? undefined : next);
  }
  return (
    <Question {...question}>
      <Segments
        options={YES_NO}
        value={yes ? 'yes' : chosen ? 'no' : undefined}
        onSelect={(value) => {
          setYes(value === 'yes');
          onChange(value === 'no' ? [] : now.length > 0 ? now : undefined);
        }}
      />
      {yes && (
        <div className="flex flex-wrap gap-2">
          {options.map(({ value, label }) => (
            <Chip key={value} label={label} on={now.includes(value)} onClick={() => toggle(value)} />
          ))}
        </div>
      )}
      {children}
    </Question>
  );
}

function PainLevel({
  area,
  level,
  onChange,
}: {
  area: SoreArea;
  level: number;
  onChange: (level: number) => void;
}) {
  const label = AREA_OPTIONS.find((a) => a.value === area)!.label;
  return (
    <label className="flex flex-col gap-2 rounded-md bg-surface-muted p-3">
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
        aria-valuetext={`${level} de 10`}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-11 w-full accent-[var(--color-accent)]"
      />
    </label>
  );
}

function Signs({
  signs,
  options,
  onChange,
}: {
  signs: WarningSign[] | undefined;
  options: Option<WarningSign>[];
  onChange: (signs: WarningSign[] | undefined) => void;
}) {
  function toggle(sign: WarningSign) {
    const now = signs ?? [];
    const next = now.includes(sign) ? now.filter((s) => s !== sign) : [...now, sign];
    // Sin nada marcado la pregunta vuelve a quedar sin contestar.
    onChange(next.length === 0 ? undefined : next);
  }
  return (
    <Question id="signs" title="¿Te pasó algo de esto?" help="Puedes marcar varias.">
      <div className="flex flex-col gap-2">
        {options.map(({ value, label }) => (
          <Toggle key={value} label={label} on={signs?.includes(value) ?? false} onClick={() => toggle(value)} />
        ))}
        <Toggle label="Nada de esto" on={signs?.length === 0} onClick={() => onChange([])} />
      </div>
      {signs?.includes('no-period') && (
        <p role="status" className="text-sm text-muted">
          Al continuar, tu plan deja de recortar comida.
        </p>
      )}
    </Question>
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
