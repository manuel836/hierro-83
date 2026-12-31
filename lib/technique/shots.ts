/** Qué cuadros de una serie se le enseñan a la segunda mirada. Puro. */
import type { Moment, Shot } from '../ai/set';
import type { RunResult } from './types';

/** Lo más que recibe la ruta. */
export const MAX_LOOK_REPS = 30;
/** Ya quieto arriba, un poco después de terminar de subir. */
const SETTLE_S = 0.15;

/**
 * Abajo, a media subida y arriba de la primera y la última repetición en las que se puede confiar.
 * `t` es el segundo del video. Vacío si no hay ninguna.
 */
export function shotsOf({ from, analysis }: RunResult): (Shot & { t: number })[] {
  const sure = analysis.reps
    .slice(0, MAX_LOOK_REPS)
    .flatMap((rep, i) => (rep.doubt || rep.failed ? [] : [{ rep, number: i + 1 }]));
  const picked = sure.length > 1 ? [sure[0], sure[sure.length - 1]] : sure;
  /** Hasta donde hay medidas: más allá quizá ya no hay video. */
  const last = (analysis.heightCm.length - 1) / analysis.fps;
  return picked.flatMap(({ rep, number }) => {
    const moments: [Moment, number][] = [
      // En peso muerto la repetición empieza subiendo: abajo es cuando despega.
      ['low', analysis.lift === 'deadlift' ? rep.rise : rep.low],
      ['mid', (rep.rise + rep.end) / 2],
      ['top', Math.max(rep.end, Math.min(rep.end + SETTLE_S, last))],
    ];
    return moments.map(([moment, t]) => ({ rep: number, moment, t: from + t }));
  });
}
