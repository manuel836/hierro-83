/**
 * Mide el cuerpo a partir de los puntos que reconoció el modelo. Puro.
 *
 * En sentadilla el disco tapa el hombro y ahí el modelo solo supone: falla unos 11°
 * en la espalda. De la cadera a la barra, que ya se sigue al centímetro, falla unos 4°.
 * Las cifras con «medido» salen de 20 personas de perfil con un disco encima.
 */
import { POINTS, SURE } from './person';
import { buildFrom, USUAL_HEIGHT_CM } from './proportions';
import { steadyFigures } from './skeleton';
import type { Analysis, Athlete, Body, BodyProblem, BodyRep, Box, Dot, Rep, Spot } from './types';

/** Lo que reconoció el modelo en un cuadro. */
export interface Pose {
  /** Cuál punto del recorrido de la barra es. */
  frame: number;
  /** x, y y confianza de cada punto, en pixeles de trabajo. */
  points: ArrayLike<number>;
}

export interface BodyInput {
  poses: Pose[];
  path: Spot[];
  analysis: Analysis;
  box: Box;
  discCm: number;
  athlete: Athlete;
  /** Muslo entre torso en sus videos anteriores. */
  thighs?: number[];
  /** Alto de la imagen de trabajo. */
  height: number;
}

const SIDES = [
  { shoulder: 5, hip: 11, knee: 13, ankle: 15, toe: 20, heel: 24 },
  { shoulder: 6, hip: 12, knee: 14, ankle: 16, toe: 21, heel: 25 },
] as const;
type Joint = keyof (typeof SIDES)[0];
const LEG = ['hip', 'knee', 'ankle'] as const;

/**
 * Con el disco más angosto que esto, la cámara está a casi 60° de lado: los ángulos ya no son de fiar.
 * Un poco más de 0.5, que es lo menos que mide `discWidth` aunque el disco esté de frente.
 */
export const LEAST_WIDE = 0.52;
/** Viendo solo una pierna, lo abierto de la rodilla no se compensa con la otra: hasta 37°. */
const LEAST_WIDE_ONE_LEG = 0.8;
/**
 * Grados del muslo en el paralelo de competencia, según el modelo: la cadera, un poco
 * abajo de la rodilla (medido en 24 fotos). La pierna de este lado está más cerca de la
 * cámara y su rodilla se ve más baja; con las dos piernas eso se compensa.
 */
const PARALLEL = { both: -7, near: -4 };
/** De la cadera al tobillo, entre la estatura, según el modelo (medido). */
const LEGS = 0.446;
/** La barra va detrás del hombro: la línea a la cadera sale menos inclinada que la espalda. */
const BEHIND = 3;
/** De la cadera al hombro a la vista, el modelo se queda corto (medido en 8 arranques de 3 personas). */
const SHORT = 2;
/** Del tobillo al medio pie, entre la estatura. */
const MID_FOOT = 0.035;

/** Con menos confianza, el modelo se equivoca por más de 20 cm una de cada diez veces (medido). */
const GUESS = 0.3;
/** Segundos a cada lado que ayudan a ubicar una articulación. */
const REACH_S = 0.3;
/** Y a cuántos, cuando mucho, debe haberse visto bien. Con la barra quieta se mira 3 veces por segundo. */
const CLOSE_S = 0.17;
/** Una postura a menos de esto es la de ese momento. */
const SAME_S = 0.06;

const degrees = (rad: number) => (rad * 180) / Math.PI;
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

interface Seen extends Dot {
  t: number;
  /** Confianza, de 0 a 1. */
  sure: number;
}

/** El recorrido de una articulación. */
class Track {
  constructor(private readonly seen: Seen[]) {}

  /**
   * Dónde está en el segundo `t`, según una curva ajustada a lo cercano. null si no se vio ahí.
   * `turning`: en ese momento cambia de sentido, y solo vale con puntos a los dos lados.
   */
  at(t: number, turning = false): Dot | null {
    const near = this.seen.filter((point) => point.sure >= GUESS && Math.abs(point.t - t) < REACH_S);
    // Sin verla casi en ese momento, la curva inventaría: abajo todo cambia muy rápido.
    const sure = near.filter((point) => point.sure >= SURE && Math.abs(point.t - t) <= CLOSE_S);
    if (!sure.length) return null;
    const closest = sure.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
    const same = Math.abs(closest.t - t) <= SAME_S;
    if (turning && !same && !(sure.some((point) => point.t < t) && sure.some((point) => point.t > t))) return null;
    /** Suma con peso: cuenta más lo cercano y lo seguro. */
    const sum = (value: (point: Seen, u: number) => number) =>
      near.reduce((all, point) => {
        const u = (point.t - t) / REACH_S;
        return all + (1 - Math.abs(u)) * point.sure ** 2 * value(point, u);
      }, 0);
    const [s0, s1, s2, s3, s4] = [0, 1, 2, 3, 4].map((power) => sum((_, u) => u ** power));
    /** Valor en `t` de la curva ajustada: la suma de cada punto con estos factores. */
    const fit = (a: number, b: number, c: number): Dot => ({
      x: sum((point, u) => (a + b * u + c * u * u) * point.x),
      y: sum((point, u) => (a + b * u + c * u * u) * point.y),
    });
    const before = near.filter((point) => point.t <= t).length;
    if (before >= 2 && near.length - before >= 2) {
      // Parábola: una recta se comería el punto más bajo, más entre más rápido se baje.
      const [a, b, c] = [s2 * s4 - s3 * s3, s2 * s3 - s1 * s4, s1 * s3 - s2 * s2];
      const all = s0 * a + s1 * b + s2 * c;
      return fit(a / all, b / all, c / all);
    }
    // Al cambiar de sentido, una recta o un promedio se quedan cortos.
    if (turning) return same ? { x: closest.x, y: closest.y } : null;
    const spread = s0 * s2 - s1 * s1;
    // Con puntos de un solo lado la recta se dispararía: basta el promedio.
    return spread < s0 * s0 * 0.022 ? fit(1 / s0, 0, 0) : fit(s2 / spread, -s1 / spread, 0);
  }

  /** Lugar de algo que no se mueve en toda la serie. */
  still(): Dot | null {
    const sure = this.seen.filter((point) => point.sure >= SURE);
    if (sure.length < 3) return null;
    return { x: median(sure.map((p) => p.x)), y: median(sure.map((p) => p.y)) };
  }
}

/** Los puntos sobre el fondo: si la cámara se mueve, el cuerpo se corre con ella. */
function follow({ poses, path }: BodyInput, stretch: number) {
  const read = (pose: Pose, index: number): Seen => {
    const { t, camX = 0, camY = 0 } = path[pose.frame];
    const [x, y, sure] = [0, 1, 2].map((k) => pose.points[index * 3 + k]);
    return { t, x: x - camX, y: y - camY, sure };
  };
  const trust = (side: number) =>
    mean(poses.flatMap((pose) => LEG.map((joint) => read(pose, SIDES[side][joint]).sure)));
  const near = trust(0) >= trust(1) ? 0 : 1;
  // El otro lado cuenta igual solo si se ve casi igual de bien en toda la serie.
  const both = trust(1 - near) >= Math.max(SURE, trust(near) * 0.75);

  /**
   * Una articulación en cada postura. Entre un lado y otro hay siempre la misma distancia: si se
   * promediaran tal cual, el punto se iría a la otra pierna cada vez que una se ve peor.
   * `mixed`: a la mitad entre los dos lados; si no, del lado cercano.
   */
  const joint = (name: Joint, mixed = both): Seen[] => {
    const pairs = poses.map((pose) => [read(pose, SIDES[near][name]), read(pose, SIDES[1 - near][name])] as const);
    const seen = pairs.filter(([a, b]) => a.sure >= SURE && b.sure >= SURE);
    if (seen.length < 3) return pairs.map(([a, b]) => (mixed && b.sure > a.sure ? b : a));
    const gap = { x: median(seen.map(([a, b]) => b.x - a.x)), y: median(seen.map(([a, b]) => b.y - a.y)) };
    const part = mixed ? 0.5 : 0;
    return pairs.map(([a, b]) => {
      // Lo que apenas se ve no opina si el otro lado está a la vista.
      const [wa, wb] = [a, b].map(({ sure }) => (sure >= SURE ? sure : sure * 0.1));
      const sum = wa + wb || 1;
      const mix = (p: number, q: number) => (p * wa + q * wb) / sum;
      return {
        t: a.t,
        x: mix(a.x + gap.x * part, b.x - gap.x * (1 - part)),
        y: mix(a.y + gap.y * part, b.y - gap.y * (1 - part)),
        sure: Math.max(a.sure, b.sure),
      };
    });
  };
  const [shoulder, hip, knee, ankle] = [joint('shoulder', true), joint('hip'), joint('knee'), joint('ankle')];
  const firm = steadyFigures(
    poses.map((_, i) => ({ t: hip[i].t, shoulder: shoulder[i], hip: hip[i], knee: knee[i], ankle: ankle[i] })),
    stretch,
  );
  const drawn = (name: 'shoulder' | 'hip' | 'knee' | 'ankle') => new Track(firm.map((figure) => ({ t: figure.t, ...figure[name] })));
  const joints = {
    // Se mide con lo que se vio, tal cual: así se calibró con 20 personas (24 dic 2026).
    shoulder: new Track(shoulder),
    hip: new Track(hip),
    knee: new Track(knee),
    ankle: new Track(ankle),
    toe: new Track(joint('toe')),
    // La barra queda entre los dos pies: el medio pie sale de ambos.
    feet: { toe: new Track(joint('toe', true)), heel: new Track(joint('heel', true)) },
    // Con los huesos firmes se dibuja lo tapado y se toman los largos, que no cambian.
    drawn: { shoulder: drawn('shoulder'), hip: drawn('hip'), knee: drawn('knee'), ankle: drawn('ankle') },
  };
  return { joints, both };
}

/** La barra, también sobre el fondo. */
function barAt(path: Spot[], t: number): Dot {
  let i = 0;
  while (i < path.length - 1 && path[i + 1].t <= t) i++;
  const next = path[Math.min(i + 1, path.length - 1)];
  const span = next.t - path[i].t;
  const part = span > 0 ? clamp((t - path[i].t) / span, 0, 1) : 0;
  const place = (spot: Spot) => ({ x: spot.x - (spot.camX ?? 0), y: spot.y - (spot.camY ?? 0) });
  const [a, b] = [place(path[i]), place(next)];
  return { x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part };
}

const known = <T,>(values: (T | null)[]): T[] => values.filter((value): value is T => value !== null);

class Measurer {
  private readonly joints: ReturnType<typeof follow>['joints'];
  /** Se miden las dos piernas juntas. */
  readonly both: boolean;
  /** Hacia dónde mira; 0 si no se vio. */
  readonly facing: 1 | -1 | 0;
  /** Con la cámara un poco de lado, lo horizontal se ve más corto. */
  private readonly stretch: number;
  /** Segundos en que está de pie. */
  private readonly standing: number[];
  /** Inclinación de la espalda desde la vertical, en el segundo `t`. */
  readonly lean: (t: number, turning?: boolean) => number | null;

  constructor(private readonly input: BodyInput) {
    const { analysis, box } = input;
    this.stretch = 1 / clamp(box.rx / box.ry, LEAST_WIDE, 1);
    ({ joints: this.joints, both: this.both } = follow(input, this.stretch));
    this.standing = analysis.reps.flatMap((rep) => (analysis.lift === 'squat' ? [rep.start, rep.end] : [rep.end]));
    this.facing = this.look();
    this.lean = analysis.lift === 'squat' ? this.leanToBar() : (t) => this.leanToShoulder(t);
  }

  /** En sentadilla la rodilla va adelante de la cadera; en peso muerto, el hombro. */
  private look(): 1 | -1 | 0 {
    const { lift, reps } = this.input.analysis;
    const { hip, knee, shoulder, feet } = this.joints;
    const gaps = known(
      reps.map((rep) => {
        const back = hip.at(lift === 'squat' ? rep.low : rep.start);
        const front = lift === 'squat' ? knee.at(rep.low) : shoulder.at(rep.start);
        return back && front ? front.x - back.x : null;
      }),
    );
    const foot = [feet.toe.still(), feet.heel.still()];
    if (!gaps.length && foot[0] && foot[1]) gaps.push(foot[0].x - foot[1].x);
    if (!gaps.length) return 0;
    return median(gaps) >= 0 ? 1 : -1;
  }

  /** Grados desde la vertical, positivos hacia adelante, de `from` a `to`. */
  private tilt(from: Dot, to: Dot): number {
    return degrees(Math.atan2(this.facing * (to.x - from.x) * this.stretch, from.y - to.y));
  }

  private length(a: Dot, b: Dot): number {
    return Math.hypot((a.x - b.x) * this.stretch, a.y - b.y);
  }

  private leanToShoulder(t: number): number | null {
    const hip = this.joints.hip.at(t);
    const shoulder = this.joints.shoulder.at(t);
    return hip && shoulder ? this.tilt(hip, shoulder) + SHORT : null;
  }

  /** Pixeles por centímetro a la distancia del cuerpo. */
  private bodyScale(): number | null {
    const { hip, knee, ankle } = this.joints.drawn;
    const legs = known(
      this.standing.map((t) => {
        const [h, k, a] = [hip.at(t), knee.at(t), ankle.at(t)];
        if (!h || !a) return null;
        // De pie la pierna va casi recta: sin ver la rodilla también se puede.
        return k ? this.length(h, k) + this.length(k, a) : this.length(h, a);
      }),
    );
    const height = this.input.athlete.heightCm ?? USUAL_HEIGHT_CM;
    return legs.length ? median(legs) / (LEGS * height) : null;
  }

  /**
   * De la cadera a la barra. El disco está más cerca de la cámara que el cuerpo, así que
   * se lleva a la distancia del cuerpo; y de pie, para no caerse, la barra está sobre el
   * medio pie: eso dice dónde va, aunque la cámara no esté derecha.
   */
  private leanToBar(): (t: number, turning?: boolean) => number | null {
    const { path, box, discCm, height } = this.input;
    const scale = this.bodyScale();
    const foot = this.midFoot(scale);
    if (scale === null || foot === null) return () => null;
    const nearer = clamp((2 * box.ry) / discCm / scale, 1, 1.6);
    const rest = median(this.standing.map((t) => barAt(path, t).x));
    const lean = (t: number, turning = false) => {
      const hip = this.joints.hip.at(t, turning);
      if (!hip) return null;
      const seen = barAt(path, t);
      const bar = { x: foot + (seen.x - rest) / nearer, y: height / 2 + (seen.y - height / 2) / nearer };
      return this.tilt(hip, bar) + BEHIND;
    };
    // De pie la espalda va casi derecha: si no sale así, algo se vio mal.
    const upright = known(this.standing.map((t) => lean(t)));
    const usable = upright.length > 0 && Math.abs(median(upright) - 8) < 22;
    return usable ? lean : () => null;
  }

  private midFoot(scale: number | null): number | null {
    const toe = this.joints.feet.toe.still();
    const heel = this.joints.feet.heel.still();
    if (toe && heel) return (toe.x + heel.x) / 2;
    const ankle = this.joints.ankle.still();
    const height = this.input.athlete.heightCm ?? USUAL_HEIGHT_CM;
    return ankle && scale ? ankle.x + this.facing * MID_FOOT * height * scale : null;
  }

  rep(rep: Rep): BodyRep {
    const squat = this.input.analysis.lift === 'squat';
    // Con pausa se queda ahí; sin ella, abajo cambia de sentido.
    const turning = (rep.pauseS ?? 0) < 0.3;
    const lean = squat ? this.lean(rep.low, turning) : this.lean(rep.start);
    const hip = this.joints.hip.at(rep.low, turning);
    const knee = this.joints.knee.at(rep.low, turning);
    const ankle = this.joints.ankle.still() ?? this.joints.ankle.at(rep.low);
    // Cuánto queda la cadera arriba de la rodilla, en grados del muslo.
    const thigh =
      squat && hip && knee
        ? degrees(Math.atan2(knee.y - hip.y, Math.abs(knee.x - hip.x) * this.stretch))
        : null;
    return {
      depth: thigh === null ? null : (this.both ? PARALLEL.both : PARALLEL.near) - thigh,
      lean,
      shin: squat && knee && ankle ? this.tilt(ankle, knee) : null,
      tip: lean === null ? null : this.tip(rep, lean),
      forwardCm: this.forward(rep),
    };
  }

  /** Cuánto más se inclina en la primera mitad de la subida. */
  private tip(rep: Rep, before: number): number | null {
    const steps = 6;
    const leans = known(
      Array.from({ length: steps }, (_, i) => this.lean(rep.rise + ((rep.end - rep.rise) * 0.5 * (i + 1)) / steps)),
    );
    // El segundo más alto: uno solo puede ser un error.
    return leans.length < steps / 2 ? null : leans.sort((a, b) => b - a)[1] - before;
  }

  /** Lo más que se fue la barra hacia adelante al subir. */
  private forward(rep: Rep): number {
    const { sideCm, fps, lift } = this.input.analysis;
    const index = (t: number) => clamp(Math.round(t * fps), 0, sideCm.length - 1);
    const from = sideCm[index(lift === 'squat' ? rep.start : rep.rise)];
    const way = sideCm.slice(index(rep.rise), index(rep.end) + 1).map((side) => this.facing * (side - from));
    return Math.max(0, ...way) * this.stretch;
  }

  build() {
    const { shoulder, hip, knee, ankle } = this.joints.drawn;
    const seen = known(
      this.standing.map((t) => {
        const [s, h, k, a] = [shoulder.at(t), hip.at(t), knee.at(t), ankle.at(t)];
        return s && h && k && a
          ? { torso: this.length(s, h), thigh: this.length(h, k), shank: this.length(k, a) }
          : null;
      }),
    );
    const middle = (part: 'torso' | 'thigh' | 'shank') => median(seen.map((one) => one[part]));
    const video = seen.length
      ? { torso: middle('torso'), thigh: middle('thigh'), shank: middle('shank') }
      : null;
    return buildFrom(video, this.input.athlete, this.input.thighs);
  }

  skeleton(): Body['skeleton'] {
    const { path, poses, analysis } = this.input;
    const { shoulder, toe } = this.joints;
    const { hip, knee, ankle } = this.joints.drawn;
    return poses.map(({ frame }) => {
      const { t } = path[frame];
      return {
        t,
        // En sentadilla el hombro va detrás del disco: la espalda se dibuja hasta la barra.
        shoulder: analysis.lift === 'squat' ? barAt(path, t) : shoulder.at(t),
        hip: hip.at(t),
        knee: knee.at(t),
        ankle: ankle.at(t),
        toe: toe.at(t),
      };
    });
  }
}

export function measureBody(input: BodyInput): { body: Body | null; problem: BodyProblem | null } {
  const { analysis, box, poses } = input;
  if (analysis.lift === 'bench' || !analysis.reps.length) return { body: null, problem: null };
  if (box.rx / box.ry < LEAST_WIDE) return { body: null, problem: 'angle' };
  const usable = poses.filter(({ points }) => points.length === POINTS * 3);
  if (usable.length < 5) return { body: null, problem: 'hidden' };
  const measurer = new Measurer({ ...input, poses: usable });
  if (!measurer.both && box.rx / box.ry < LEAST_WIDE_ONE_LEG) return { body: null, problem: 'angle' };
  const { facing } = measurer;
  // Sin saber de qué lado está el frente, los ángulos saldrían al revés.
  if (facing === 0) return { body: null, problem: 'hidden' };
  const reps = analysis.reps.map((rep) => measurer.rep(rep));
  if (reps.every(({ depth, lean }) => depth === null && lean === null)) return { body: null, problem: 'hidden' };
  return {
    body: { facing, build: measurer.build(), reps, skeleton: measurer.skeleton() },
    problem: null,
  };
}
