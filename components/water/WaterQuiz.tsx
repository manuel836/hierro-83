'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { num } from '../../lib/format';
import type { Rest } from '../../lib/wellbeing/rest';
import { waterFor, waterGoalOf, type WaterAnswers, type WaterBasics, type WaterGoal } from '../../lib/wellbeing/water';
import Field, { PRIMARY, SECONDARY } from '../nutriplan/Field';
import { CARDIO, JOBS, QUESTIONS, SEXES, STEPS, TRAINING_DAYS, TRAINING_MINUTES } from '../nutriplan/options';
import OptionList, { type Option } from '../planner/OptionList';
import SweatTest from './SweatTest';
import {
  ageOk,
  AIRS,
  ALTITUDES,
  answersOf,
  draftOf,
  FOODS,
  HEALTH,
  HEATS,
  litersOk,
  previewOf,
  SWEATS,
  trains,
  type Draft,
} from './form';

/** Lo que contesta GET /api/water/goal. */
export interface WaterProfile {
  answers: WaterAnswers | null;
  plan: WaterBasics | null;
  weightKg: number | null;
  goal: WaterGoal;
}

const NOT_SAVED = 'No se guardó. Revisa tu conexión.';
const NOT_READY = 'Todavía no se puede guardar. Inténtalo más tarde.';
const LINK = 'inline-flex min-h-11 items-center font-semibold text-accent underline';

/** Para que Hoy no enseñe la meta vieja si la red tarda y abre la copia del teléfono. */
function updateCopy({ source, baseMl, trainingMl }: WaterGoal) {
  try {
    const copy = JSON.parse(localStorage.getItem('h83-copia:/api/rest') ?? 'null') as { rest: Rest } | null;
    if (!copy) return;
    Object.assign(copy.rest.water, { source, goalMl: baseMl, trainingMl, stale: false });
    localStorage.setItem('h83-copia:/api/rest', JSON.stringify(copy));
  } catch {
    // Sin copia que corregir.
  }
}

export default function WaterQuiz({ profile: { answers, plan, weightKg } }: { profile: WaterProfile }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(() => draftOf(answers));
  const [busy, setBusy] = useState<'' | 'save' | 'delete'>('');
  const [error, setError] = useState('');
  const [leftAge, setLeftAge] = useState(false);
  const set = (patch: Partial<Draft>) => setDraft((now) => ({ ...now, ...patch }));

  const preview = previewOf(draft, plan);
  const goal = preview && waterGoalOf(weightKg, plan, preview);
  const send = answersOf(draft, plan);

  async function save(method: 'PUT' | 'DELETE') {
    setError('');
    setBusy(method === 'PUT' ? 'save' : 'delete');
    try {
      const response = await fetch('/api/water/goal', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: method === 'PUT' ? JSON.stringify(send) : undefined,
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) {
        setError(response.status === 503 ? NOT_READY : NOT_SAVED);
        setBusy('');
        return;
      }
      updateCopy(((await response.json()) as { goal: WaterGoal }).goal);
      router.push('/hoy');
    } catch {
      setError(NOT_SAVED);
      setBusy('');
    }
  }

  function reset() {
    const doctor = answers?.doctor !== null;
    const warning = doctor
      ? '¿Volver a la meta automática? La app calculará una meta y dejará de usar lo que contestaste de tu médico.'
      : '¿Volver a la meta automática? Se borra lo que contestaste.';
    if (window.confirm(warning)) void save('DELETE');
  }

  return (
    <>
      <Question
        title="¿Tu médico cuida cuánto líquido tomas, o tienes alguna de estas situaciones?"
        options={HEALTH}
        selected={draft.health}
        onSelect={(health) => set({ health })}
        help={
          <>
            <ul className="list-disc pl-5">
              <li>Enfermedad del riñón, del corazón o del hígado</li>
              <li>Embarazo o lactancia</li>
              <li>Tomas diuréticos o litio</li>
            </ul>
            <p className="mt-2">Se guarda solo la cantidad o que no llevas meta, no el motivo.</p>
          </>
        }
      />
      {draft.health === 'amount' && (
        <Field
          label="Litros al día que te dieron"
          unit="L"
          inputMode="decimal"
          value={draft.liters}
          error={draft.liters.length > 0 && !litersOk(draft.liters) ? 'Escribe de 0.5 a 6 litros.' : undefined}
          onChange={(liters) => set({ liters })}
        />
      )}
      {draft.health === 'none' && (
        <p role="status" className="text-base text-text">
          Entonces no te pongo meta. Pregúntale a quien te atiende cuánto tomar; aquí puedes anotar lo que bebes.
        </p>
      )}

      {draft.health === 'no' && (
        <>
          {weightKg === null && (
            <p className="rounded-md bg-surface-muted px-4 pt-3 text-sm text-text">
              Sin tu peso la meta es general.{' '}
              <Link href="/progreso" className={LINK}>
                Anotar mi peso
              </Link>
            </p>
          )}
          {plan ? (
            <p className="text-sm text-muted">Uso tu sexo, edad, actividad y entreno de tu plan de comida.</p>
          ) : (
            <>
              <Question title={QUESTIONS.sex.title} options={SEXES} selected={draft.sex} onSelect={(sex) => set({ sex })} />
              <div onBlur={() => setLeftAge(true)}>
                <Field
                  label="Edad"
                  unit="años"
                  inputMode="numeric"
                  value={draft.age}
                  error={leftAge && draft.age.length > 0 && !ageOk(draft.age) ? 'Escribe de 18 a 100 años.' : undefined}
                  onChange={(age) => set({ age })}
                />
              </div>
              <Question {...QUESTIONS.job} options={JOBS} selected={draft.job} onSelect={(job) => set({ job })} />
              <Question {...QUESTIONS.steps} options={STEPS} selected={draft.steps} onSelect={(steps) => set({ steps })} />
              <Question {...QUESTIONS.cardio} options={CARDIO} selected={draft.cardio} onSelect={(cardio) => set({ cardio })} />
              <Question
                {...QUESTIONS['training-days']}
                options={TRAINING_DAYS}
                selected={draft.days}
                onSelect={(days) => set({ days })}
                columns={2}
              />
              {trains(draft, plan) && (
                <Question
                  {...QUESTIONS['training-minutes']}
                  options={TRAINING_MINUTES}
                  selected={draft.minutes}
                  onSelect={(minutes) => set({ minutes })}
                  columns={2}
                />
              )}
            </>
          )}
          <Question
            title="¿Cómo se siente donde pasas la mayor parte del día?"
            options={HEATS}
            selected={draft.heat}
            onSelect={(heat) => set({ heat })}
          />
          <Question title="¿Y el aire?" options={AIRS} selected={draft.air} onSelect={(air) => set({ air })} />
          <Question
            title="¿Vives en un lugar alto?"
            options={ALTITUDES}
            selected={draft.altitude}
            onSelect={(altitude) => set({ altitude })}
          />
          <Question
            title="¿Cuánta fruta, verdura, caldos y guisos comes?"
            options={FOODS}
            selected={draft.food}
            onSelect={(food) => set({ food })}
          />
          {trains(draft, plan) && (
            <>
              <Question
                title="¿Cuánto sudas al entrenar?"
                options={SWEATS}
                selected={draft.sweat}
                onSelect={(sweat) => set({ sweat })}
              />
              <SweatTest test={draft.test} onChange={(test) => set({ test })} />
            </>
          )}
        </>
      )}

      {goal && (
        <div className="sticky bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-[11] flex flex-col gap-2 border-t border-border bg-bg py-3">
          <Result goal={goal} />
          {!send && <p className="text-sm text-muted">Contesta lo que falta para guardarla.</p>}
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          {/* Hasta que se pueda guardar no ocupa lugar: en pantallas chicas taparía las preguntas. */}
          {send && (
            <button type="button" disabled={busy !== ''} onClick={() => void save('PUT')} className={PRIMARY}>
              {busy === 'save' ? 'Guardando…' : 'Guardar mi meta'}
            </button>
          )}
        </div>
      )}

      {/* Con la cantidad de su médico no: «toma más» la contradiría. */}
      {draft.health === 'no' && (
        <div className="flex flex-col gap-2 text-sm text-muted">
          <p>Es un punto de partida. Si tienes sed o tu orina sale oscura, toma más. No tomes más de un litro por hora.</p>
          <p>Cuenta todo lo que bebes, también el café.</p>
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-accent">¿De dónde sale?</summary>
            <p>
              De una ecuación que usa peso, sexo, edad, actividad, clima y altitud. Le quito el agua que ya trae tu comida
              y le sumo lo que sudas al entrenar.
            </p>
            <a href="https://doi.org/10.1126/science.abm8668" target="_blank" rel="noreferrer" className={LINK}>
              Yamada y otros, 2022: 5,604 personas
            </a>
          </details>
        </div>
      )}

      {/* Sin la barra del resultado, el error de borrar tiene que verse aquí. */}
      {!goal && error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {answers && (
        <button type="button" disabled={busy !== ''} onClick={reset} className={`${SECONDARY} shrink-0 disabled:opacity-50`}>
          {busy === 'delete' ? 'Borrando…' : 'Volver a la meta automática'}
        </button>
      )}
    </>
  );
}

function Result({ goal }: { goal: WaterGoal }) {
  const usual = waterFor(goal, false);
  return (
    <div role="status" aria-label="Resultado" className="text-text">
      {usual === null ? (
        <p className="text-base font-bold">Sin meta: solo anotas lo que bebes.</p>
      ) : (
        <>
          <p className="numeric text-xl">Tu meta: {num(usual / 1000)} L al día</p>
          {goal.trainingMl > 0 && (
            <p className="text-sm font-semibold">Los días que entrenas: {num(waterFor(goal, true)! / 1000)} L</p>
          )}
        </>
      )}
    </div>
  );
}

interface QuestionProps<T extends string | number> {
  title: string;
  help?: React.ReactNode;
  options: Option<T>[];
  selected: T | null;
  onSelect: (value: T) => void;
  columns?: 1 | 2;
}

function Question<T extends string | number>({ title, help, ...list }: QuestionProps<T>) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-base font-bold text-text">{title}</h2>
      {help && <div className="text-sm text-muted">{help}</div>}
      <OptionList label={title} {...list} />
    </section>
  );
}
