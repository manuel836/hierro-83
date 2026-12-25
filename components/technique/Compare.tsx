'use client';

import { num } from '../../lib/format';
import { shortDate } from '../../lib/stats/calendar';
import { progress, similarSets, summary, type Summary } from '../../lib/technique/compare';
import { TECHNIQUE_EVIDENCE } from '../../lib/technique/evidence';
import type { LoggedSet } from '../../lib/technique/log';
import { gradeDepth } from '../../lib/technique/notes';
import type { Lift } from '../../lib/technique/types';
import ReasonList from '../planner/ReasonList';
import { useToday } from '../useToday';
import { DEPTHS } from './RepTable';

const fixed = (value: number | null, decimals: number, unit = '') =>
  value === null
    ? '—'
    : `${value.toLocaleString('es-MX', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}${unit}`;

type Row = [name: string, value: (set: LoggedSet, s: Summary) => string];
const COMMON: Row[] = [
  ['Kilos', (set) => (set.kg === null ? '—' : num(set.kg))],
  ['Reps', (_, { count }) => String(count)],
  ['Subida m/s', (_, { up }) => fixed(up, 2)],
];
const BACK: Row = ['Espalda', (_, { lean }) => fixed(lean, 0, '°')];
const ROWS: Record<Lift, Row[]> = {
  squat: [...COMMON, ['Fondo', (_, { depth }) => (depth === null ? '—' : DEPTHS[gradeDepth(depth)].word)], BACK],
  bench: [...COMMON, ['Bajada s', (_, { down }) => fixed(down, 1)], ['Pausa s', (_, { pause }) => fixed(pause, 1)]],
  deadlift: [...COMMON, BACK],
};
const ANOTHER: Record<Lift, string> = {
  squat: 'otra sentadilla',
  bench: 'otra banca',
  deadlift: 'otro peso muerto',
};

/** Una serie contra las parecidas de otros días: qué cambió y sus cifras, de la más vieja a esta. */
export default function Compare({ now, log }: { now: LoggedSet; log: LoggedSet[] }) {
  const today = useToday();
  const past = similarSets(now, log);
  if (!past.length) {
    return (
      <p className="text-base text-muted">
        {now.kg === null
          ? 'Escribe los kilos para compararla con tus otras series.'
          : `Cuando analices ${ANOTHER[now.lift]} con un peso parecido, aquí verás qué cambió.`}
      </p>
    );
  }
  const changes = progress(now, past);
  const sets = [...past, now].map((set) => ({ set, all: summary(set) }));
  return (
    <div className="flex flex-col gap-2">
      {changes.length > 0 ? (
        <ReasonList reasons={changes} studies={TECHNIQUE_EVIDENCE} />
      ) : (
        <p className="text-base text-muted">Vas parejo: ningún cambio pasa del error de medir en video.</p>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-sm tabular-nums text-text">
          <caption className="sr-only">Series parecidas, de la más vieja a esta</caption>
          <thead>
            <tr className="border-b border-border text-xs">
              <td />
              {sets.map(({ set }) => (
                <th key={set.clientId} scope="col" className="py-2 pl-1 text-right font-semibold">
                  {set.day === today ? 'Hoy' : shortDate(set.day, today)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS[now.lift].map(([name, value]) => (
              <tr key={name} className="border-b border-border">
                <th scope="row" className="py-2 text-left font-normal text-muted">
                  {name}
                </th>
                {sets.map(({ set, all }) => (
                  <td key={set.clientId} className={`py-2 pl-1 text-right ${set === now ? 'font-bold' : ''}`}>
                    {value(set, all)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-muted">
        La velocidad es la de tu mejor repetición. Solo se compara si siempre subes lo más rápido que puedes.
      </p>
    </div>
  );
}
