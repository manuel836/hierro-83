import { CircleX, EyeOff, TriangleAlert } from 'lucide-react';
import type { Rep } from '../../lib/technique/types';

const HEADS = [
  ['Recorrido', 'cm'],
  ['Subida', 'm/s'],
  ['Bajada', 's'],
  ['Pausa', 's'],
  ['Desvío', 'cm'],
] as const;

/** Decimales fijos, para que las cifras de una columna se comparen. */
const value = (n: number | null, decimals: number) =>
  n === null
    ? '—'
    : n.toLocaleString('es-MX', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      });

/** Marcas de una repetición: qué se oye junto a su número y qué se lee bajo la tabla. */
const MARKS = {
  short: { Icon: TriangleAlert, name: 'corta', legend: 'Recorrido corto.' },
  failed: { Icon: CircleX, name: 'no llegó arriba', legend: 'No llegó arriba.' },
  doubt: { Icon: EyeOff, name: 'medida dudosa', legend: 'Medida dudosa: el disco no se vio completo.' },
};
type MarkName = keyof typeof MARKS;

function markOf(rep: Rep, isShort: boolean): MarkName | null {
  if (rep.failed) return 'failed';
  if (rep.doubt) return 'doubt';
  return isShort ? 'short' : null;
}

/** `short`: índices de las repeticiones que se quedaron cortas. */
export default function RepTable({ reps, short }: { reps: Rep[]; short: number[] }) {
  const marks = reps.map((rep, i) => markOf(rep, short.includes(i)));
  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto">
        <table className="w-full text-sm tabular-nums text-text">
          <caption className="sr-only">Medidas de cada repetición</caption>
          <thead>
            <tr className="border-b border-border align-bottom text-xs">
              <th scope="col" className="py-2 text-left font-semibold">
                <span aria-hidden="true">#</span>
                <span className="sr-only">Repetición</span>
              </th>
              {HEADS.map(([name, unit]) => (
                <th key={name} scope="col" className="py-2 pl-1 text-right font-semibold">
                  {name}
                  <span className="block font-normal text-muted">{unit}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {reps.map((rep, i) => {
              const mark = marks[i];
              const Icon = mark && MARKS[mark].Icon;
              const judged = mark === null || mark === 'short';
              return (
                <tr key={i} className={`border-b border-border ${judged ? '' : 'text-muted'}`}>
                  <th scope="row" className="py-2 text-left font-semibold">
                    <span className="flex items-center gap-0.5">
                      {i + 1}
                      {Icon && (
                        <>
                          <Icon aria-hidden="true" className="h-3 w-3 shrink-0 text-warning" />
                          <span className="sr-only">, {MARKS[mark].name}</span>
                        </>
                      )}
                    </span>
                  </th>
                  <td className={`py-2 pl-1 text-right ${mark === 'short' ? 'font-bold text-warning' : ''}`}>
                    {value(rep.rangeCm, 0)}
                  </td>
                  <td className="py-2 pl-1 text-right">{value(rep.speed, 2)}</td>
                  <td className="py-2 pl-1 text-right">{value(rep.downS, 1)}</td>
                  <td className="py-2 pl-1 text-right">{value(rep.pauseS, 1)}</td>
                  <td className="py-2 pl-1 text-right">{value(rep.driftCm, 0)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {(Object.keys(MARKS) as MarkName[])
        .filter((mark) => marks.includes(mark))
        .map((mark) => {
          const { Icon, legend } = MARKS[mark];
          return (
            <p key={mark} className="flex items-start gap-2 text-sm text-muted">
              <Icon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
              {legend}
            </p>
          );
        })}
    </div>
  );
}
