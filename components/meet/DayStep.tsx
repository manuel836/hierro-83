'use client';

import { Check, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { num } from '../../lib/format';
import { LIGHTEST_KG, lighter, planAttempts, withAttempt } from '../../lib/meet/attempts';
import { attemptAt, clockText, EASY_MIN, warmupSets, type WarmSet } from '../../lib/meet/clock';
import {
  ask, contested, isOver, mark, nextAt, stageOf, stopLift, tally, tellFeel, undo, type Stage,
} from '../../lib/meet/day';
import { MEET_EVIDENCE, WARM_REASONS } from '../../lib/meet/evidence';
import { advise } from '../../lib/meet/next';
import { LIFT_NAME, type Feel, type Lift, type LiftDay, type Meet } from '../../lib/meet/types';
import ReasonList from '../planner/ReasonList';
import { PRIMARY, SECONDARY } from '../technique/styles';
import Stepper from './Stepper';

const NTH = ['Primer', 'Segundo', 'Tercer'];
const GOOD: { feel: Feel; label: string }[] = [
  { feel: 'easy', label: 'Me sobró' },
  { feel: 'right', label: 'Como esperaba' },
  { feel: 'hard', label: 'Al límite' },
];
const BAD: { feel: Feel; label: string }[] = [
  { feel: 'strength', label: 'No pude con el peso' },
  { feel: 'technique', label: 'Me lo marcaron nulo' },
];
/** Lo que más se marca, según el reglamento. */
const FAULTS: Record<Lift, string> = {
  squat: 'Baja hasta que la cadera quede debajo de la rodilla, y espera la orden para bajar y para guardar.',
  bench: 'Codos a la altura del hombro o más abajo, pausa quieta, y espera las tres órdenes. No despegues el glúteo.',
  deadlift: 'Termina con rodillas y hombros atrás, sin apoyarte en los muslos, y no la bajes antes de la orden.',
};
const MINUTE_S = 60;
const CARD = 'flex flex-col gap-4 rounded-lg bg-accent-soft p-5';
const LINK = 'flex min-h-12 items-center justify-center px-3 text-sm font-semibold text-accent';

/** Segundos que quedan para pedir el siguiente, contados desde que lo anotó. */
function useMinute(at: string): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  return Math.max(0, Math.min(MINUTE_S, Math.ceil(MINUTE_S - (now - Date.parse(at)) / 1000)));
}

function Dots({ day }: { day: LiftDay }) {
  return (
    <span className="flex justify-center gap-1">
      {[0, 1, 2].map((i) => {
        const one = day.attempts[i];
        if (!one) return <span key={i} className="h-4 w-4 rounded-full border border-border-input" />;
        const Icon = one.good ? Check : X;
        return (
          <span
            key={i}
            className={`flex h-4 w-4 items-center justify-center rounded-full ${one.good ? 'bg-success text-bg' : 'bg-danger text-bg'}`}
          >
            <Icon aria-hidden="true" className="h-3 w-3" strokeWidth={3} />
            <span className="sr-only">{one.good ? 'válido' : 'nulo'}</span>
          </span>
        );
      })}
    </span>
  );
}

interface DayStepProps {
  meet: Meet;
  onChange: (meet: Meet) => void;
  /** Lo mismo, pero ignora un segundo toque pegado al primero: la pantalla cambia bajo el dedo. */
  onTap: (meet: Meet) => void;
  /** Regresar a los intentos. */
  onPlan: () => void;
}

/** El día: calentar, levantar, decir cómo salió y pedir el siguiente. */
export default function DayStep(props: DayStepProps) {
  const stage = stageOf(props.meet);
  return stage.name === 'end' ? null : <Going {...props} stage={stage} />;
}

function Going({ meet, stage, onChange, onTap, onPlan }: DayStepProps & { stage: Exclude<Stage, { name: 'end' }> }) {
  const lifts = contested(meet);
  const { best, noTotal } = tally(meet);
  const { lift } = stage;
  const day = meet.lifts[lift]!;
  const waiting = lifts.filter((one) => one !== lift && !isOver(meet.lifts[one]!));
  const soFar = Object.values(best).reduce((sum, kg) => sum + kg, 0);
  const untouched = undo(meet) === meet;
  const sets = warmupSets(lift, day.plan[0]);
  // Un paso por pantalla: calentar primero, y después solo el intento.
  const warming = stage.name === 'lift' && stage.number === 1 && day.warm < sets.length;
  // Lo que sigue se ve sin buscarlo, aunque el botón de antes estuviera hasta abajo.
  useEffect(() => {
    // Con llaves: en Chrome nuevo devuelve una promesa, y React la tomaría por la limpieza.
    window.scrollTo(0, 0);
  }, [lift, stage.name, stage.number, warming]);
  const shift = (minutes: number) =>
    onChange({ ...meet, clock: { ...meet.clock, late: meet.clock.late + minutes } });

  return (
    <>
      <ol className="grid auto-cols-fr grid-flow-col gap-2">
        {lifts.map((one) => (
          <li
            key={one}
            aria-current={one === lift ? 'step' : undefined}
            className={`flex min-w-0 flex-col gap-1 rounded-md border px-1 py-2 text-center text-xs font-semibold ${
              one === lift ? 'border-accent text-text' : 'border-border text-muted'
            }`}
          >
            {LIFT_NAME[one]}
            <Dots day={meet.lifts[one]!} />
            <span className="numeric min-h-4">{best[one] ? `${num(best[one])} kg` : noTotal.includes(one) ? 'nulo' : ''}</span>
          </li>
        ))}
      </ol>

      {warming ? (
        <Warmup meet={meet} lift={lift} day={day} sets={sets} onChange={onChange} onTap={onTap} />
      ) : (
        <section className={CARD}>
          {stage.name === 'lift' && (
            <>
              <div role="status">
                <p className="text-sm font-semibold text-accent">
                  {NTH[stage.number - 1]} intento de {LIFT_NAME[lift].toLowerCase()} · cerca de las{' '}
                  {clockText(nextAt(meet, lift))}
                </p>
                <h2 className="numeric text-5xl font-extrabold text-text">
                  {num(stage.kg)} <span className="text-xl font-semibold text-muted">kg</span>
                </h2>
              </div>
              <p className="text-base text-text">¿Cómo te lo marcaron los jueces?</p>
              <div className="grid grid-cols-2 gap-3">
                <button type="button" onClick={() => onTap(mark(meet, true, new Date()))} className={`${PRIMARY} h-20 text-lg`}>
                  <Check aria-hidden="true" className="h-6 w-6" />
                  Válido
                </button>
                <button
                  type="button"
                  onClick={() => onTap(mark(meet, false, new Date()))}
                  className={`${SECONDARY} h-20 border border-border-input text-lg`}
                >
                  <X aria-hidden="true" className="h-6 w-6" />
                  Nulo
                </button>
              </div>
            </>
          )}

          {stage.name === 'feel' && (
            <>
              <div role="status">
                <p className="text-sm font-semibold text-accent">
                  {NTH[stage.number - 1]} intento: {num(day.attempts.at(-1)!.kg)} kg, {day.attempts.at(-1)!.good ? 'válido' : 'nulo'}
                </p>
                <h2 className="text-2xl font-bold text-text">{day.attempts.at(-1)!.good ? '¿Cómo lo sentiste?' : '¿Qué pasó?'}</h2>
              </div>
              <div className="flex flex-col gap-2">
                {(day.attempts.at(-1)!.good ? GOOD : BAD).map(({ feel, label }) => (
                  <button
                    key={feel}
                    type="button"
                    onClick={() => onTap(tellFeel(meet, feel))}
                    className="flex h-14 items-center justify-center rounded-md border border-border-input bg-surface px-4 text-base font-semibold text-text"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </>
          )}

          {stage.name === 'ask' && <AskFor key={`${lift}-${stage.number}`} meet={meet} lift={lift} day={day} onTap={onTap} />}
        </section>
      )}
      {!warming && stage.name === 'lift' && stage.number === 1 && (
        <Opener meet={meet} lift={lift} day={day} onChange={onChange} onTap={onTap} />
      )}

      {noTotal.length > 0 && (
        <p role="status" className="text-base text-text">
          Con tres nulos ya no hay total. Pregunta a los jueces si puedes seguir para tus otras marcas.
        </p>
      )}

      <section aria-label="Horario" className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4">
        {soFar > 0 && (
          <p className="text-base text-text">
            Llevas <strong className="numeric">{num(soFar)} kg</strong>
          </p>
        )}
        {waiting.map((one) => (
          <p key={one} className="flex justify-between text-base text-text">
            {LIFT_NAME[one]} <span className="numeric">cerca de las {clockText(nextAt(meet, one))}</span>
          </p>
        ))}
        <div role="group" aria-label="Corregir las horas" className="flex items-center gap-2">
          <span className="min-w-0 flex-1 text-sm text-muted">¿Van antes o tarde?</span>
          {[-5, 5].map((minutes) => (
            <button
              key={minutes}
              type="button"
              onClick={() => shift(minutes)}
              className="h-12 shrink-0 rounded-md bg-surface-muted px-3 text-sm font-semibold text-text"
            >
              {minutes < 0 ? '−5 min' : '+5 min'}
            </button>
          ))}
        </div>
      </section>

      <div className="flex flex-col">
        {untouched ? (
          <button type="button" onClick={onPlan} className={LINK}>
            Cambiar mis intentos o mi horario
          </button>
        ) : (
          <button type="button" onClick={() => onTap(undo(meet))} className={LINK}>
            Corregir lo último que anoté
          </button>
        )}
        {stage.name === 'lift' && (
          <button type="button" onClick={() => onTap(stopLift(meet))} className="flex min-h-12 items-center justify-center px-3 text-sm font-semibold text-muted">
            Ya no hago más intentos de {LIFT_NAME[lift].toLowerCase()}
          </button>
        )}
      </div>
    </>
  );
}

/** Qué pedir, con el minuto corriendo. */
function AskFor({ meet, lift, day, onTap }: { meet: Meet; lift: Lift; day: LiftDay; onTap: (meet: Meet) => void }) {
  const last = day.attempts.at(-1)!;
  const advice = advise(lift, day)!;
  const [kg, setKg] = useState(advice.kg);
  const left = useMinute(last.at);
  const number = day.attempts.length + 1;
  return (
    <>
      <div>
        <p className="text-sm font-semibold text-accent">
          {NTH[number - 1]} intento de {LIFT_NAME[lift].toLowerCase()}
        </p>
        <h2 className="text-2xl font-bold text-text">Pide este peso</h2>
      </div>
      <Stepper kg={kg} leastKg={advice.leastKg} what={`${NTH[number - 1]} intento`} big onChange={setKg} />
      <p role="timer" className={`numeric min-h-12 text-center text-base font-semibold ${left ? 'text-text' : 'text-danger'}`}>
        {left
          ? `Te quedan ${left === MINUTE_S ? '1:00' : `0:${String(left).padStart(2, '0')}`} para pedirlo`
          : `Se acabó el minuto: si no lo pediste, te ponen ${num(advice.defaultKg)} kg`}
      </p>
      <button type="button" onClick={() => onTap(ask(meet, kg))} className={PRIMARY}>
        Ya lo pedí
      </button>
      <div className="text-base text-text">
        <p>{advice.why}</p>
        {last.feel === 'technique' && <p className="mt-2">{FAULTS[lift]}</p>}
        {advice.past && <p className="mt-2 text-sm text-muted">{advice.past} Son datos de la IPF desde 2015.</p>}
        {lift === 'deadlift' && number === 3 && (
          <p className="mt-2 text-sm text-muted">Este lo puedes cambiar hasta dos veces, mientras no te llamen.</p>
        )}
      </div>
      <button type="button" onClick={() => onTap(stopLift(meet))} className={LINK}>
        No hacer más intentos aquí
      </button>
    </>
  );
}

/** La lista con su hora. Se palomean en orden; al terminar, la pantalla pasa al intento. */
function Warmup({
  meet,
  lift,
  day,
  sets,
  onChange,
  onTap,
}: {
  meet: Meet;
  lift: Lift;
  day: LiftDay;
  sets: WarmSet[];
  onChange: (meet: Meet) => void;
  onTap: (meet: Meet) => void;
}) {
  const order = contested(meet).indexOf(lift);
  const first = attemptAt(meet.clock, order, 1);
  const warm = (done: number): Meet => ({ ...meet, lifts: { ...meet.lifts, [lift]: { ...day, warm: done } } });
  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-2xl font-bold text-text">Calienta</h2>
        <p className="text-base text-muted">
          Abres con <b className="numeric text-text">{num(day.plan[0])} kg</b> cerca de las{' '}
          <b className="numeric text-text">{clockText(first)}</b>
        </p>
      </div>
      <ol className="flex flex-col rounded-lg border border-border bg-surface px-4">
        {order === 0 && (
          <li className="flex min-h-12 items-center gap-3 py-2 text-base text-text">
            <span className="numeric w-12 shrink-0 text-sm text-muted">{clockText(first - sets[0].before - EASY_MIN)}</span>
            Camina o pedalea suave, {EASY_MIN} min
          </li>
        )}
        {sets.map(({ kg, reps, before }, i) => {
          const done = i < day.warm;
          const last = i === sets.length - 1;
          return (
            <li key={kg} className="border-t border-border first:border-t-0">
              <button
                type="button"
                aria-pressed={done}
                // Con la última cambia la pantalla: un segundo toque no debe caer en «Válido».
                onClick={() => (last ? onTap : onChange)(warm(done ? i : i + 1))}
                className="flex min-h-12 w-full items-center gap-3 py-2 text-left text-base text-text"
              >
                <span className="numeric w-12 shrink-0 text-sm text-muted">{clockText(first - before)}</span>
                <span className={`numeric flex-1 font-semibold ${done ? 'text-muted line-through' : ''}`}>
                  {kg === 20 ? 'Barra sola' : `${num(kg)} kg`} × {reps}
                </span>
                <span
                  aria-hidden="true"
                  className={`flex h-6 w-6 items-center justify-center rounded-full border ${
                    done ? 'border-success bg-success text-bg' : 'border-border-input'
                  }`}
                >
                  {done && <Check className="h-4 w-4" strokeWidth={3} />}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <button type="button" onClick={() => onTap(warm(sets.length))} className={PRIMARY}>
        Ya calenté
      </button>
      <ReasonList reasons={WARM_REASONS} studies={MEET_EVIDENCE} />
    </section>
  );
}

/** Todavía puede cambiar con cuánto abre. */
function Opener({
  meet,
  lift,
  day,
  onChange,
  onTap,
}: {
  meet: Meet;
  lift: Lift;
  day: LiftDay;
  onChange: (meet: Meet) => void;
  onTap: (meet: Meet) => void;
}) {
  const put = (change: Partial<LiftDay>): Meet => ({ ...meet, lifts: { ...meet.lifts, [lift]: { ...day, ...change } } });
  const down = lighter(day.plan);
  // Una sola vez: si ya abre más ligero, lo que falte se ajusta a mano.
  const heavy = down[0] < day.plan[0] && day.plan[0] >= planAttempts(day.bestKg, meet.style)[0];
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-base font-bold text-text">¿Cambias con cuánto abres?</h2>
      <Stepper
        kg={day.plan[0]}
        leastKg={LIGHTEST_KG}
        what={`Primer intento de ${LIFT_NAME[lift].toLowerCase()}`}
        onChange={(kg) => onChange(put({ plan: withAttempt(day.plan, 0, kg) }))}
      />
      {heavy && (
        <button type="button" onClick={() => onTap(put({ plan: down }))} className={SECONDARY}>
          El calentamiento salió pesado: abrir con {num(down[0])} kg
        </button>
      )}
      <p className="text-sm text-muted">
        Se puede cambiar una vez, hasta 3 minutos antes de que empiece la primera ronda.
      </p>
      <button type="button" onClick={() => onTap(put({ warm: 0 }))} className={LINK}>
        Ver el calentamiento otra vez
      </button>
    </section>
  );
}
