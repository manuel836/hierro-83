import { CircleX, EyeOff, TriangleAlert } from 'lucide-react';
import { gradeDepth } from '../../lib/technique/notes';
import type { Body, Lift, Rep } from '../../lib/technique/types';

/** Decimales fijos, para que las cifras de una columna se comparen. */
const value = (n: number | null, decimals: number) =>
  n === null
    ? '—'
    : n.toLocaleString('es-MX', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      });

/** Desde cuántos segundos parado abajo cuenta como pausa y no como el cambio de sentido. */
const PAUSE_S = 0.3;

/** Columnas que no siempre salen: las del cuerpo, si se midió; la pausa, en banca o si la hubo. */
export function extraColumns(lift: Lift, reps: Rep[], body: Body | null) {
  return {
    depth: body !== null && lift === 'squat',
    pause: lift === 'bench' || reps.some((rep) => (rep.pauseS ?? 0) >= PAUSE_S),
    back: body !== null && lift !== 'bench',
  };
}
export type ExtraColumns = ReturnType<typeof extraColumns>;

/** La palabra dice todo; el color solo acompaña. */
const DEPTHS = {
  good: { word: 'Bien', color: 'text-success' },
  close: { word: 'Justo', color: 'text-warning' },
  high: { word: 'Falta', color: 'text-warning' },
};
const NO_DEPTH = { word: '—', color: '' };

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

interface RepTableProps {
  lift: Lift;
  reps: Rep[];
  /** Índices de las repeticiones que se quedaron cortas. */
  short: number[];
  body: Body | null;
}

export default function RepTable({ lift, reps, short, body }: RepTableProps) {
  const columns = extraColumns(lift, reps, body);
  // Sin unidad, un espacio: así su nombre queda a la altura de los demás.
  const heads = [
    ['Recorrido', 'cm'],
    ...(columns.depth ? [['Fondo', '\u00a0']] : []),
    ['Subida', 'm/s'],
    ['Bajada', 's'],
    ...(columns.pause ? [['Pausa', 's']] : []),
    ['Desvío', 'cm'],
    ...(columns.back ? [['Espalda', '\u00a0']] : []),
  ];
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
              {heads.map(([name, unit]) => (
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
              const { depth: degrees = null, lean = null } = body?.reps[i] ?? {};
              const depth = degrees === null ? NO_DEPTH : DEPTHS[gradeDepth(degrees)];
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
                  {columns.depth && (
                    <td className={`py-2 pl-1 text-right ${judged ? depth.color : ''}`}>{depth.word}</td>
                  )}
                  <td className="py-2 pl-1 text-right">{value(rep.speed, 2)}</td>
                  <td className="py-2 pl-1 text-right">{value(rep.downS, 1)}</td>
                  {columns.pause && <td className="py-2 pl-1 text-right">{value(rep.pauseS, 1)}</td>}
                  <td className="py-2 pl-1 text-right">{value(rep.driftCm, 0)}</td>
                  {columns.back && (
                    <td className="py-2 pl-1 text-right">
                      {lean === null ? '—' : `${value(lean, 0)}°`}
                    </td>
                  )}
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
