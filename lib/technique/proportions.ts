/**
 * La postura que le toca a cada cuerpo según el largo de sus huesos. Puro.
 *
 * Para no caerse, el peso del cuerpo y de la barra queda sobre el medio pie. Con
 * el muslo largo y el torso corto, la espalda tiene que inclinarse más: no es error.
 * Medidas de población: 6,068 personas de ANSUR II (dominio público).
 */
import type { Athlete, Build } from './types';

const rad = (degrees: number) => (degrees * Math.PI) / 180;
const deg = (radians: number) => (radians * 180) / Math.PI;

/** Estatura que se supone cuando no se sabe. */
export const USUAL_HEIGHT_CM = 170;

/** Muslo entre torso: promedio y desviación de la población. */
const THIGH = { mean: 0.766, sd: 0.072 };
/** En el video, con el disco encima, la misma razón sale de 0.718 ± 0.051 (20 personas). */
const FROM_VIDEO = THIGH.mean / 0.718;
/** Cuánto creerle a la medida del video; lo demás lo pone el promedio. */
const TRUST = 0.67;
/** Pierna entre torso según el muslo: quien tiene largo uno, tiene largo el otro, pero menos. */
const usualShank = (thigh: number) => 0.779 + 0.59 * (thigh - THIGH.mean);

/** Partes del cuerpo entre la estatura. */
const PART = { legsAndTorso: 0.78, ankle: 0.04, foot: 0.153, neck: 0.04, arm: 0.335 };
/** Del tobillo hacia adelante, dónde queda el medio pie, en largos de pie. */
const MID_FOOT = 0.23;
/** Peso de cada parte entre el del cuerpo (de Leva, 1996): piernas, muslos, y lo de arriba. */
const MASS = { shank: 0.0866, thigh: 0.2832, upper: 0.6028 };
const BODY_MASS_INDEX = 26.5;

interface Lengths {
  shank: number;
  thigh: number;
  torso: number;
  height: number;
}

/** Largos en metros de un cuerpo con esas proporciones y esa estatura. */
function lengths(build: Build, heightCm: number): Lengths {
  const height = heightCm / 100;
  const torso = (PART.legsAndTorso * height) / (1 + build.thigh + build.shank);
  return { torso, thigh: torso * build.thigh, shank: torso * build.shank, height };
}

/** Cuántos videos se juntan: que lo que le toca no brinque de uno a otro. */
const VIDEOS = 8;
/** Una medida mal tomada daría un cuerpo que no existe. */
const real = (thigh: number) => Math.abs(thigh - THIGH.mean) < THIGH.sd * 4;

/**
 * Proporciones: con cinta si están las tres medidas; si no, la mediana de este video y los
 * anteriores (`past`, del más nuevo al más viejo).
 */
export function buildFrom(
  video: { thigh: number; shank: number; torso: number } | null,
  athlete: Athlete,
  past: number[] = [],
): Build | null {
  const ratio = video && video.torso > 0 ? (video.thigh / video.torso) * FROM_VIDEO : null;
  const seen = ratio !== null && real(ratio) ? ratio : null;
  const { kneeCm, hipCm, shoulderCm } = athlete;
  if (kneeCm !== null && hipCm !== null && shoulderCm !== null) {
    const torso = shoulderCm - hipCm;
    const ankle = PART.ankle * (athlete.heightCm ?? shoulderCm / 0.82);
    const build = { thigh: (hipCm - kneeCm) / torso, shank: (kneeCm - ankle) / torso };
    if (torso > 0 && real(build.thigh)) return { ...build, seen, source: 'tape' };
  }
  const all = [...(seen === null ? [] : [seen]), ...past.filter(real)].slice(0, VIDEOS).sort((a, b) => a - b);
  if (!all.length) return null;
  const middle = (all[Math.floor(all.length / 2)] + all[Math.ceil(all.length / 2) - 1]) / 2;
  const thigh = THIGH.mean + TRUST * (middle - THIGH.mean);
  return { thigh, shank: usualShank(thigh), seen, source: 'video' };
}

/** De cada 10 personas, a cuántas les gana el largo de su muslo contra el torso. */
export function longThigh({ thigh }: Build): number {
  const z = (thigh - THIGH.mean) / THIGH.sd;
  // Curva normal acumulada, con la aproximación logística.
  return Math.round(10 / (1 + Math.exp(-1.702 * z)));
}

/** Encuentra dónde cruza cero una función que crece. */
function solve(value: (angle: number) => number, from: number, to: number): number {
  let [low, high] = [from, to];
  for (let i = 0; i < 40; i++) {
    const middle = (low + high) / 2;
    if (value(middle) > 0) high = middle;
    else low = middle;
  }
  return (low + high) / 2;
}

/**
 * Inclinación de la espalda, desde la vertical, para quedar equilibrado en el
 * paralelo con la espinilla inclinada `shin` grados.
 */
export function squatLean(
  build: Build,
  { shin, kg, heightCm }: { shin: number; kg: number | null; heightCm: number | null },
): number {
  const { shank, thigh, torso, height } = lengths(build, heightCm ?? USUAL_HEIGHT_CM);
  const bar = kg ?? 100;
  const body = BODY_MASS_INDEX * height * height;
  const middle = MID_FOOT * PART.foot * height;
  const knee = shank * Math.sin(rad(shin));
  const hip = knee - thigh * Math.cos(rad(5));
  const neck = torso + PART.neck * height;
  const total = body * (MASS.shank + MASS.thigh + MASS.upper) + bar;
  /** Cuánto queda el peso adelante del medio pie. */
  const ahead = (angle: number) => {
    const barX = hip + (neck - 0.04) * Math.sin(angle) - 0.055 * Math.cos(angle);
    const legs = MASS.shank * knee * 0.56 + MASS.thigh * (knee + (hip - knee) * 0.57);
    const upper = MASS.upper * (hip + neck * 0.55 * Math.sin(angle));
    return (bar * barX + body * (legs + upper)) / total - middle;
  };
  return deg(solve(ahead, 0, rad(85)));
}

/**
 * Inclinación de la espalda, desde la vertical, al arrancar un peso muerto
 * convencional: barra sobre el medio pie, espinilla en la barra y hombro un poco adelante.
 */
export function pullLean(build: Build, heightCm: number | null): number {
  const { shank, thigh, torso, height } = lengths(build, heightCm ?? USUAL_HEIGHT_CM);
  const barY = 0.225;
  const barX = MID_FOOT * PART.foot * height;
  const ankle = PART.ankle * height;
  const arm = PART.arm * height + 0.075;
  const front = 0.05;
  const shoulder = { x: barX + front, y: barY + Math.sqrt(arm * arm - front * front) };
  // La espinilla toca la barra.
  const shin = Math.atan2(barX - 0.055, barY - ankle);
  const knee = { x: shank * Math.sin(shin), y: ankle + shank * Math.cos(shin) };
  // La cadera, a un muslo de la rodilla y a un torso del hombro, atrás.
  const dx = shoulder.x - knee.x;
  const dy = shoulder.y - knee.y;
  const far = Math.min(Math.hypot(dx, dy), thigh + torso - 0.001);
  const along = (thigh * thigh - torso * torso + far * far) / (2 * far);
  const off = Math.sqrt(Math.max(0, thigh * thigh - along * along));
  const hip = { x: knee.x + (along * dx - off * dy) / far, y: knee.y + (along * dy + off * dx) / far };
  return deg(Math.atan2(shoulder.x - hip.x, shoulder.y - hip.y));
}
