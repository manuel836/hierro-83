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

/** Lo que acepta el servidor (lib/validation/technique.ts). */
export const LIMITS = {
  reps: 60,
  cm: [0, 300],
  up: [0, 6],
  seconds: [0, 120],
  drift: [0, 300],
  depth: [-120, 120],
  lean: [-60, 150],
  thigh: [0.3, 1.5],
} as const;
type Range = readonly [number, number];

const round = (value: number, decimals: number, [min, max]: Range) =>
  Number(Math.min(max, Math.max(min, value)).toFixed(decimals));
/** Un ángulo o un tiempo que no puede ser es un error de la medida: no se guarda. */
const maybe = (value: number | null | undefined, decimals: number, range: Range) =>
  value === null || value === undefined || !(value >= range[0] && value <= range[1])
    ? null
    : round(value, decimals, range);

export function toLogged(
  { analysis, body }: Pick<RunResult, 'analysis' | 'body'>,
  about: Pick<LoggedSet, 'clientId' | 'setClientId' | 'kg' | 'day'>,
): LoggedSet {
  const { short } = overview(analysis);
  return {
    ...about,
    lift: analysis.lift,
    thigh: maybe(body?.build?.seen, 3, LIMITS.thigh),
    reps: analysis.reps.slice(0, LIMITS.reps).map((rep, i) => {
      let mark: LoggedRep['mark'] = short.includes(i) ? 'short' : null;
      if (rep.doubt) mark = 'doubt';
      if (rep.failed) mark = 'failed';
      return {
        cm: round(rep.rangeCm, 1, LIMITS.cm),
        up: round(rep.speed, 3, LIMITS.up),
        down: maybe(rep.downS, 2, LIMITS.seconds),
        pause: maybe(rep.pauseS, 2, LIMITS.seconds),
        drift: round(rep.driftCm, 1, LIMITS.drift),
        depth: maybe(body?.reps[i]?.depth, 1, LIMITS.depth),
        lean: maybe(body?.reps[i]?.lean, 1, LIMITS.lean),
        mark,
      };
    }),
  };
}
