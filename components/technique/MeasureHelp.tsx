import { ChevronDown } from 'lucide-react';
import type { ExtraColumns } from './RepTable';

/** En el orden de la tabla. */
const measuresOf = ({ depth, pause, back }: ExtraColumns) => [
  'Recorrido: cuánto subió la barra.',
  ...(depth
    ? ['Fondo: si la cadera bajó más que la rodilla. Es una estimación, no el fallo de un juez.']
    : []),
  'Subida: su velocidad promedio al subir.',
  'Bajada: cuánto tardaste en bajar.',
  ...(pause ? ['Pausa: cuánto te quedaste abajo.'] : []),
  'Desvío: cuánto se movió hacia adelante y atrás.',
  ...(back ? ['Espalda: cuánto se inclina desde la vertical; en peso muerto, al arrancar.'] : []),
];

const CREDIT = 'font-semibold underline';

/** Lo que quiere decir cada columna, guardado hasta que se pida. `detail`: cómo le fue al teléfono. */
export default function MeasureHelp({ detail, columns }: { detail: string; columns: ExtraColumns }) {
  return (
    <details className="group">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-accent [&::-webkit-details-marker]:hidden">
        Qué significa cada medida
        <ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0 group-open:rotate-180" />
      </summary>
      <div className="flex flex-col gap-2 text-sm text-muted">
        <ul className="flex flex-col gap-1">
          {measuresOf(columns).map((measure) => (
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
            className={CREDIT}
          >
            Mediabunny
          </a>
          , código abierto. El cuerpo se reconoce con{' '}
          <a href="https://github.com/open-mmlab/mmpose" target="_blank" rel="noreferrer" className={CREDIT}>
            RTMPose
          </a>{' '}
          y{' '}
          <a href="https://github.com/google-ai-edge/LiteRT" target="_blank" rel="noreferrer" className={CREDIT}>
            LiteRT
          </a>
          , código abierto.
        </p>
      </div>
    </details>
  );
}
