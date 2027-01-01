'use client';

import { useRef, useState } from 'react';
import { count, num } from '../../lib/format';
import { LIGHTEST_KG, oddsOfBest, planAttempts, withAttempt } from '../../lib/meet/attempts';
import { attemptAt, clockText, EASY_MIN, fit, warmupSets } from '../../lib/meet/clock';
import { contested, freshDay, replan } from '../../lib/meet/day';
import { MEET_EVIDENCE, PLAN_REASONS } from '../../lib/meet/evidence';
import { LIFT_NAME, LIFTS, type Clock, type Lift, type Meet, type Style } from '../../lib/meet/types';
import { daysBetween } from '../../lib/stats/calendar';
import ReasonList from '../planner/ReasonList';
import Choices from '../technique/Choices';
import { readKg } from '../technique/PickStep';
import { closeKeyboard, FIELD, LABEL, PRIMARY } from '../technique/styles';
import Stepper from './Stepper';

const STYLES: { value: Style; label: string; text: string }[] = [
  { value: 'safe', label: 'Seguro', text: 'Primero asegurar el total: el tercero queda en tu marca o abajo.' },
  { value: 'normal', label: 'Normal', text: 'El tercero busca tu marca o un poco más.' },
  { value: 'bold', label: 'Arriesgado', text: 'El tercero va por una marca nueva: falla más seguido.' },
];
const NTH = ['1.er', '2.º', '3.er'];

function when(days: number): string {
  if (days === 0) return 'Es hoy.';
  return days < 0 ? 'Esa fecha ya pasó.' : `Faltan ${count(days, 'día', 'días')}.`;
}

/** Antes de la competencia: marcas, intentos y horario. */
export default function PlanStep({
  meet,
  today,
  estimated,
  onChange,
  onStart,
  onReset,
}: {
  meet: Meet;
  today: string;
  /** Las marcas salieron de su programa y no las ha tocado. */
  estimated: boolean;
  onChange: (meet: Meet) => void;
  onStart: () => void;
  /** Solo si ya cambió algo. */
  onReset?: () => void;
}) {
  /** Lo que ha escrito; lo demás sale del plan, que puede llegar después (su programa). */
  const [texts, setTexts] = useState<Partial<Record<Lift, string>>>({});
  const textOf = (lift: Lift) => texts[lift] ?? String(meet.lifts[lift]?.bestKg ?? '');
  const [picked, setPicked] = useState<{ lift: Lift; at: 0 | 1 | 2 } | null>(null);
  const lifts = contested(meet);
  const bad = LIFTS.filter((lift) => textOf(lift).trim() !== '' && readKg(textOf(lift)) === null);
  /** Qué falta para empezar; vacío si ya se puede. */
  const missing = bad.length
    ? `Para empezar, corrige tu marca de ${bad.map((lift) => LIFT_NAME[lift].toLowerCase()).join(' y de ')}.`
    : lifts.length
      ? ''
      : 'Para empezar, escribe arriba tu mejor marca de al menos un levantamiento.';
  const clock = fit(meet.clock);
  const chosen = picked && meet.lifts[picked.lift] ? { ...picked, day: meet.lifts[picked.lift]! } : null;

  function writeBest(lift: Lift, text: string) {
    setTexts((now) => ({ ...now, [lift]: text }));
    const kg = readKg(text);
    if ((kg === null && text.trim() !== '') || kg === (meet.lifts[lift]?.bestKg ?? null)) return;
    const { [lift]: _, ...others } = meet.lifts;
    onChange({ ...meet, lifts: kg === null ? others : { ...others, [lift]: freshDay(kg, meet.style) } });
  }
  function pickStyle(style: Style) {
    const next = Object.fromEntries(
      lifts.map((lift) => {
        const day = meet.lifts[lift]!;
        return [lift, replan(lift, day, planAttempts(day.bestKg, style))];
      }),
    );
    onChange({ ...meet, style, lifts: next });
  }
  const writeClock = (change: Partial<Clock>) => onChange({ ...meet, clock: { ...meet.clock, ...change } });

  return (
    <>
      <label className={LABEL}>
        ¿Qué día compites?
        <input
          type="date"
          value={meet.date ?? ''}
          onChange={(event) => onChange({ ...meet, date: event.target.value || null })}
          className={FIELD}
        />
        <span className="min-h-5 text-sm font-medium text-muted">
          {meet.date && today && when(daysBetween(today, meet.date))}
        </span>
      </label>

      <fieldset className="min-w-0">
        <legend className="mb-1 text-sm font-semibold text-text">Tu mejor marca, en kg</legend>
        <div className="grid grid-cols-3 gap-2">
          {LIFTS.map((lift) => (
            <label key={lift} className="flex min-w-0 flex-col gap-1 text-xs font-semibold text-muted">
              {LIFT_NAME[lift]}
              <input
                inputMode="decimal"
                enterKeyHint="done"
                value={textOf(lift)}
                aria-invalid={bad.includes(lift)}
                onChange={(event) => writeBest(lift, event.target.value)}
                onKeyDown={closeKeyboard}
                className={`${FIELD} numeric text-center text-lg font-bold`}
              />
            </label>
          ))}
        </div>
        <p className={`mt-1 text-sm ${bad.length ? 'text-danger' : 'text-muted'}`}>
          {bad.length
            ? 'Escribe solo los kilos, por ejemplo 162.5.'
            : estimated
              ? 'Son las estimadas de tu programa. Si tienes una real, con profundidad y pausa, pon esa.'
              : 'La mejor que hayas hecho con reglas: profundidad y pausa. Deja vacío lo que no compites.'}
        </p>
      </fieldset>

      <Choices label="¿Qué tanto quieres arriesgar?" options={STYLES} selected={meet.style} onSelect={pickStyle}>
        <p className="mt-1 text-sm text-muted">{STYLES.find(({ value }) => value === meet.style)!.text}</p>
      </Choices>

      {lifts.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-bold text-text">Tus intentos</h2>
          <div className="grid grid-cols-[minmax(4.75rem,1fr)_repeat(3,minmax(0,1fr))] items-center gap-1.5">
            <span className="text-xs text-muted">Toca para cambiar</span>
            {NTH.map((nth) => (
              <span key={nth} className="text-center text-xs font-semibold text-muted">
                {nth}
              </span>
            ))}
            {lifts.map((lift) => {
              const { plan, bestKg } = meet.lifts[lift]!;
              return [
                <span key={lift} className="text-sm font-semibold text-text">
                  {LIFT_NAME[lift]}
                </span>,
                ...plan.map((kg, i) => {
                  const at = i as 0 | 1 | 2;
                  const on = picked?.lift === lift && picked.at === at;
                  const odds = oddsOfBest(lift, (i + 1) as 1 | 2 | 3, kg, bestKg);
                  return (
                    <button
                      key={`${lift}-${i}`}
                      type="button"
                      aria-pressed={on}
                      aria-label={`${NTH[i]} intento de ${LIFT_NAME[lift].toLowerCase()}: ${num(kg)} kg${odds === null ? '' : `, ${odds} % de éxito`}`}
                      onClick={() => setPicked(on ? null : { lift, at })}
                      className={`flex h-14 min-w-0 flex-col items-center justify-center rounded-md border ${
                        on ? 'border-accent bg-accent-soft' : 'border-border bg-surface'
                      }`}
                    >
                      <span className="numeric text-lg font-bold leading-tight text-text">{num(kg)}</span>
                      <span className="text-xs text-muted">{odds === null ? '—' : `${odds} %`}</span>
                    </button>
                  );
                }),
              ];
            })}
          </div>
          {chosen && (
            <Stepper
              kg={chosen.day.plan[chosen.at]}
              leastKg={LIGHTEST_KG + chosen.at * 2.5}
              what={`${NTH[chosen.at]} intento de ${LIFT_NAME[chosen.lift].toLowerCase()}`}
              onChange={(kg) =>
                onChange({
                  ...meet,
                  lifts: {
                    ...meet.lifts,
                    [chosen.lift]: replan(chosen.lift, chosen.day, withAttempt(chosen.day.plan, chosen.at, kg)),
                  },
                })
              }
            />
          )}
          <p className="text-sm text-muted">
            El porcentaje es cuántos intentos así salieron válidos en competencias de la IPF, contra la mejor marca
            anterior de cada quien. Dice qué pasó con otros, no qué te va a pasar.
          </p>
          <p className="text-base text-text">
            Si salen los terceros:{' '}
            <strong className="numeric">{num(lifts.reduce((sum, lift) => sum + meet.lifts[lift]!.plan[2], 0))} kg</strong>
          </p>
          <ReasonList reasons={PLAN_REASONS} studies={MEET_EVIDENCE} />
        </section>
      )}

      {lifts.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-bold text-text">Tu horario</h2>
          <div className="grid grid-cols-2 gap-3">
            <label className={LABEL}>
              Empieza a las
              <input
                type="time"
                value={clock.startsAt}
                onChange={(event) => event.target.value && writeClock({ startsAt: event.target.value })}
                className={FIELD}
              />
            </label>
            <Count label="Levantadores en tu grupo" value={clock.lifters} least={1} most={40} onChange={(lifters) => writeClock({ lifters })} />
            <Count label="Pasan antes de ti" value={clock.before} least={0} most={clock.lifters - 1} onChange={(before) => writeClock({ before })} />
            <Count label="Grupos en total" value={clock.groups} least={1} most={12} onChange={(groups) => writeClock({ groups })} />
            {clock.groups > 1 && (
              <Count label="Tu grupo es el" value={clock.group} least={1} most={clock.groups} onChange={(group) => writeClock({ group })} />
            )}
          </div>
          <div className="rounded-lg border border-border bg-surface pb-1">
            <table className="w-full text-base text-text">
              <thead>
                <tr className="text-left text-sm font-semibold text-muted">
                  <th className="px-4 pb-1 pt-3 font-semibold">
                    <span className="sr-only">Levantamiento</span>
                  </th>
                  <th className="px-2 pb-1 pt-3 text-right font-semibold">Calientas</th>
                  <th className="px-4 pb-1 pt-3 text-right font-semibold">Pasas</th>
                </tr>
              </thead>
              <tbody>
                {lifts.map((lift, order) => {
                  const first = attemptAt(clock, order, 1);
                  const warm = warmupSets(lift, meet.lifts[lift]!.plan[0])[0]?.before ?? 0;
                  return (
                    <tr key={lift}>
                      <th scope="row" className="px-4 py-2 text-left font-semibold">
                        {LIFT_NAME[lift]}
                      </th>
                      <td className="numeric px-2 py-2 text-right">{clockText(first - warm - (order ? 0 : EASY_MIN))}</td>
                      <td className="numeric px-4 py-2 text-right font-bold">{clockText(first)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-sm text-muted">
            Es un cálculo de 1 minuto por intento. Los datos de tu grupo salen después del pesaje. Ese día, si anotas un
            intento a otra hora, la app te pregunta si van tarde.
          </p>
        </section>
      )}

      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={onStart}
          disabled={missing !== ''}
          aria-describedby={missing ? 'meet-missing' : undefined}
          className={PRIMARY}
        >
          Empezar la competencia
        </button>
        {missing && (
          <p id="meet-missing" className="text-center text-sm text-text">
            {missing}
          </p>
        )}
      </div>
      {onReset && (
        <button
          type="button"
          onClick={() => {
            if (window.confirm('¿Borrar lo que cambiaste en este plan?')) onReset();
          }}
          className="flex min-h-12 items-center justify-center px-3 text-sm font-semibold text-muted"
        >
          Borrar este plan y empezar otro
        </button>
      )}
    </>
  );
}

function Count({
  label,
  value,
  least,
  most,
  onChange,
}: {
  label: string;
  value: number;
  least: number;
  most: number;
  onChange: (value: number) => void;
}) {
  /** Lo que está escribiendo; fuera del campo se ve siempre lo que se usa. */
  const [draft, setDraft] = useState<string | null>(null);
  const before = useRef(value);
  const read = (text: string): number | null => {
    const typed = Number(text);
    return text.trim() !== '' && Number.isInteger(typed) && typed >= least && typed <= most ? typed : null;
  };
  const bad = draft !== null && read(draft) === null;
  return (
    <label className={`${LABEL} justify-end`}>
      {label}
      <input
        inputMode="numeric"
        enterKeyHint="done"
        value={draft ?? String(value)}
        aria-invalid={bad}
        onFocus={() => {
          before.current = value;
        }}
        onChange={(event) => {
          setDraft(event.target.value);
          const next = read(event.target.value);
          if (next !== null) onChange(next);
        }}
        onBlur={() => {
          // Lo dejó vacío o mal: regresa lo que había.
          if (bad) onChange(before.current);
          setDraft(null);
        }}
        onKeyDown={closeKeyboard}
        className={`${FIELD} numeric`}
      />
    </label>
  );
}
