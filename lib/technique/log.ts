/** Las medidas de un análisis, como se guardan: solo números. Puro. */
import { overview } from './reps';
import type { Lift, RunResult } from './types';

/** Una repetición. null: no se midió o no aplica en ese levantamiento. */
export interface LoggedRep {
  /** Recorrido, en centímetros. */
  cm: number;
  /** Velocidad media al subir, en m/s. */
  up: number;
  /** Segundos de bajada y de pausa. */
  down: number | null;
  pause: number | null;
  /** Desvío de la barra, en centímetros. */
  drift: number;
  /** Grados bajo el paralelo; negativos, lo que faltó. */
  depth: number | null;
  /** Inclinación de la espalda, en grados. */
  lean: number | null;
  /** Corta contra la mejor, no llegó arriba o medida dudosa. Las dos últimas no cuentan. */
  mark: 'short' | 'failed' | 'doubt' | null;
}

export interface LoggedSet {
  /** Lo genera la pantalla, uno por video: repetir el análisis reemplaza lo anterior. */
  clientId: string;
  /** `client_id` de la serie del entreno; null si se analizó suelta. */
  setClientId: string | null;
  lift: Lift;
  kg: number | null;
  /** AAAA-MM-DD. */
  day: string;
  reps: LoggedRep[];
  /** Muslo entre torso, como se vio en este video. */
  thigh: number | null;
}

const round = (value: number, decimals: number) => Number(value.toFixed(decimals));
const maybe = (value: number | null | undefined, decimals: number) =>
  value === null || value === undefined ? null : round(value, decimals);

export function toLogged(
  { analysis, body }: Pick<RunResult, 'analysis' | 'body'>,
  about: Pick<LoggedSet, 'clientId' | 'setClientId' | 'kg' | 'day'>,
): LoggedSet {
  const { short } = overview(analysis);
  return {
    ...about,
    lift: analysis.lift,
    thigh: maybe(body?.build?.seen, 3),
    reps: analysis.reps.map((rep, i) => {
      let mark: LoggedRep['mark'] = short.includes(i) ? 'short' : null;
      if (rep.doubt) mark = 'doubt';
      if (rep.failed) mark = 'failed';
      return {
        cm: round(rep.rangeCm, 1),
        up: round(rep.speed, 3),
        down: maybe(rep.downS, 2),
        pause: maybe(rep.pauseS, 2),
        drift: round(rep.driftCm, 1),
        depth: maybe(body?.reps[i]?.depth, 1),
        lean: maybe(body?.reps[i]?.lean, 1),
        mark,
      };
    }),
  };
}
