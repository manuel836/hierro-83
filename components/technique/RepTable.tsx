import { EyeOff, TriangleAlert } from 'lucide-react';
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

/** `short`: índices de las repeticiones que se quedaron cortas. */
export default function RepTable({ reps, short }: { reps: Rep[]; short: number[] }) {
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
              const isShort = short.includes(i);
              return (
                <tr key={i} className={`border-b border-border ${rep.hidden ? 'text-muted' : ''}`}>
                  <th scope="row" className="py-2 text-left font-semibold">
                    <span className="flex items-center gap-0.5">
                      {i + 1}
                      {isShort && (
                        <>
                          <TriangleAlert aria-hidden="true" className="h-3 w-3 shrink-0 text-warning" />
                          <span className="sr-only">, corta</span>
                        </>
                      )}
                      {rep.hidden && (
                        <>
                          <EyeOff aria-hidden="true" className="h-3 w-3 shrink-0 text-warning" />
                          <span className="sr-only">, medida dudosa</span>
                        </>
                      )}
                    </span>
                  </th>
                  <td className={`py-2 pl-1 text-right ${isShort ? 'font-bold text-warning' : ''}`}>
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
      {short.length > 0 && (
        <p className="flex items-start gap-2 text-sm text-muted">
          <TriangleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          Recorrido corto.
        </p>
      )}
      {reps.some((rep) => rep.hidden) && (
        <p className="flex items-start gap-2 text-sm text-muted">
          <EyeOff aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          Algo tapó el disco: medida dudosa.
        </p>
      )}
    </div>
  );
}
