import { ChevronDown } from 'lucide-react';

const MEASURES = [
  'Recorrido: cuánto subió la barra.',
  'Subida: su velocidad promedio al subir.',
  'Bajada y pausa: cuánto tardaste en bajar y cuánto te quedaste abajo.',
  'Desvío: cuánto se movió hacia adelante y atrás.',
];

/** Lo que quiere decir cada columna, guardado hasta que se pida. `detail`: cómo le fue al teléfono. */
export default function MeasureHelp({ detail }: { detail: string }) {
  return (
    <details className="group">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-accent [&::-webkit-details-marker]:hidden">
        Qué significa cada medida
        <ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0 group-open:rotate-180" />
      </summary>
      <div className="flex flex-col gap-2 text-sm text-muted">
        <ul className="flex flex-col gap-1">
          {MEASURES.map((measure) => (
            <li key={measure}>{measure}</li>
          ))}
        </ul>
        <p>
          Entre repeticiones la comparación es muy fina. Los centímetros dependen de qué tan bien
          rodea el anillo al disco.
        </p>
        <p className="text-xs">
          {detail} El video se lee y se escribe con{' '}
          {/* Crédito que pide su licencia (MPL-2.0): no quitar. */}
          <a
            href="https://github.com/Vanilagy/mediabunny"
            target="_blank"
            rel="noreferrer"
            className="font-semibold underline"
          >
            Mediabunny
          </a>
          , código abierto.
        </p>
      </div>
    </details>
  );
}
