/**
 * Da firmeza a lo que reconoce el modelo, que ve cada cuadro por separado. Puro.
 *
 * Cuando el disco tapa una rodilla o un tobillo, el modelo lo pone cada vez en otro lado. Pero en
 * sentadilla y peso muerto los pies no se mueven y los huesos no cambian de largo: con eso, lo que se
 * ve dice dónde está lo que no se ve.
 */
import { SURE } from './person';
import type { Dot } from './types';

export interface Joint extends Dot {
  /** Confianza, de 0 a 1. */
  sure: number;
}

/** Una pierna y la espalda en un momento, sobre el fondo. */
export interface Figure {
  t: number;
  shoulder: Joint;
  hip: Joint;
  knee: Joint;
  ankle: Joint;
}
type Part = Exclude<keyof Figure, 't'>;
const PARTS = ['shoulder', 'hip', 'knee', 'ankle'] as const satisfies readonly Part[];

/** Huesos, y qué tanto se les exige: la espalda se dobla y se ve más corta. */
const BONES = [
  { from: 'shoulder', to: 'hip', hold: 0.25 },
  { from: 'hip', to: 'knee', hold: 1 },
  { from: 'knee', to: 'ankle', hold: 1 },
] as const;

/** Segundos a cada lado en que se busca dónde está plantado el pie. */
const PLANTED_S = 4;
/** Más lejos que esto, contra el largo de la espinilla, ya dio un paso. */
const STEP = 0.25;
/** Lo que pesa saber que el pie no se movió, contra verlo. */
const PLANTED = 1;
/** Lo poco que cuenta un punto que el modelo solo supone. */
const HARDLY = 0.02;
/** Segundos tapado en que su camino entre antes y después todavía orienta, y lo que pesa. */
const BRIDGE_S = 1.5;
const BRIDGED = 0.15;
const ROUNDS = 40;

const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const span = (a: Dot, b: Dot) => Math.hypot(a.x - b.x, a.y - b.y);

/** El largo de cada hueso, de los momentos en que mejor se vieron sus dos puntas. */
function lengths(figures: Figure[]): (number | null)[] {
  return BONES.map(({ from, to }) => {
    const seen = figures
      .map((one) => ({ sure: Math.min(one[from].sure, one[to].sure), length: span(one[from], one[to]) }))
      .filter(({ sure }) => sure >= SURE)
      .sort((a, b) => b.sure - a.sure);
    const best = seen.slice(0, Math.max(5, Math.ceil(seen.length / 2)));
    return best.length >= 3 ? middle(best.map(({ length }) => length)) : null;
  });
}

/** Dónde está plantado el pie en cada momento; null si nunca se vio bien. `shank`: largo de la espinilla. */
function planted(figures: Figure[], shank: number | null): (Dot | null)[] {
  const seen = figures.filter(({ ankle }) => ankle.sure >= SURE);
  const spot = (points: Dot[]) => ({ x: middle(points.map((p) => p.x)), y: middle(points.map((p) => p.y)) });
  return figures.map(({ t }) => {
    const near = seen.filter((one) => Math.abs(one.t - t) <= PLANTED_S);
    if (near.length < 3) return null;
    // Lo que se vio más cerca en el tiempo dice en cuál lugar está: antes pudo venir caminando.
    const last = [...near].sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t)).slice(0, 5);
    const here = spot(last.map(({ ankle }) => ankle));
    const same = near.filter(({ ankle }) => span(ankle, here) <= (shank ?? 60) * STEP);
    // De esos, los mejor vistos: con el disco enfrente, hasta los seguros salen corridos.
    const best = same.sort((a, b) => b.ankle.sure - a.ankle.sure).slice(0, Math.max(3, Math.ceil(same.length / 3)));
    return best.length >= 3 ? spot(best.map(({ ankle }) => ankle)) : here;
  });
}

/**
 * Donde una articulación no se ve, el punto a medio camino entre la última vez que se vio y la
 * siguiente. Sin eso, con la pierna casi recta la rodilla podría cerrarse para el otro lado.
 */
function bridge(figures: Figure[], part: Part): (Dot | null)[] {
  const seen = figures.flatMap((one, i) => (one[part].sure >= SURE ? [i] : []));
  return figures.map((one, i) => {
    if (one[part].sure >= SURE) return null;
    const before = seen.filter((k) => k < i).at(-1);
    const after = seen.find((k) => k > i);
    if (before === undefined || after === undefined) return null;
    const [a, b] = [figures[before], figures[after]];
    if (b.t - a.t > BRIDGE_S) return null;
    const share = (one.t - a.t) / (b.t - a.t);
    return { x: a[part].x + (b[part].x - a[part].x) * share, y: a[part].y + (b[part].y - a[part].y) * share };
  });
}

/**
 * Las mismas figuras con sus huesos del mismo largo y el pie en su lugar. `stretch` corrige lo
 * horizontal cuando la cámara no está justo de lado.
 */
export function steadyFigures(figures: Figure[], stretch: number): Figure[] {
  const wide = figures.map((one) => {
    const out = { ...one };
    for (const part of PARTS) out[part] = { ...one[part], x: one[part].x * stretch };
    return out;
  });
  const bones = lengths(wide);
  const feet = planted(wide, bones[2]);
  const bridges = Object.fromEntries(PARTS.map((part) => [part, bridge(wide, part)])) as Record<Part, (Dot | null)[]>;
  return wide.map((seen, i) => {
    const now = Object.fromEntries(
      PARTS.map((part) => [part, { ...(bridges[part][i] ?? { x: seen[part].x, y: seen[part].y }) }]),
    ) as Record<Part, Dot>;
    const foot = feet[i];
    for (let round = 0; round < ROUNDS; round++) {
      // Cada articulación va a donde la jalan lo que se vio, el pie plantado y el largo de sus huesos.
      for (const part of PARTS) {
        const between = bridges[part][i];
        const point = between ?? seen[part];
        let weight = seen[part].sure >= SURE ? seen[part].sure ** 2 : between ? BRIDGED : HARDLY;
        let x = point.x * weight;
        let y = point.y * weight;
        if (part === 'ankle' && foot) {
          x += foot.x * PLANTED;
          y += foot.y * PLANTED;
          weight += PLANTED;
        }
        BONES.forEach(({ from, to, hold }, b) => {
          const length = bones[b];
          if (length === null || (part !== from && part !== to)) return;
          const other = now[part === from ? to : from];
          const apart = span(now[part], other) || 1;
          x += (other.x + ((now[part].x - other.x) / apart) * length) * hold;
          y += (other.y + ((now[part].y - other.y) / apart) * length) * hold;
          weight += hold;
        });
        now[part] = { x: x / weight, y: y / weight };
      }
    }
    // Con la cadera a la vista y el pie plantado, la rodilla queda donde cierran los dos huesos.
    const closed = foot !== null && bones[1] !== null && bones[2] !== null && seen.hip.sure >= SURE;
    const sure = {
      shoulder: seen.shoulder.sure,
      hip: seen.hip.sure,
      knee: closed ? Math.max(seen.knee.sure, seen.hip.sure) : seen.knee.sure,
      ankle: foot ? Math.max(seen.ankle.sure, SURE) : seen.ankle.sure,
    };
    const out = { t: seen.t } as Figure;
    for (const part of PARTS) out[part] = { x: now[part].x / stretch, y: now[part].y, sure: sure[part] };
    return out;
  });
}
