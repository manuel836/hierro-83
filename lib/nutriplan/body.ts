/**
 * Grasa corporal: cuánto músculo tiene la persona frente a lo usual en su talla y qué meta le
 * conviene. Los cortes son criterio práctico (docs/evidencia-nutricion.md). Puro.
 */
import { num } from '../format';
import type { FatMeasure, NutriAnswers, NutriEvidenceId, NutriGoal, Sex } from './types';

type Body = Pick<NutriAnswers, 'sex' | 'heightCm' | 'weightKg' | 'fat'>;

/** Porcentajes que se aceptan. */
export const FAT_LIMITS: Record<Sex, readonly [number, number]> = {
  male: [4, 60],
  female: [10, 65],
  unspecified: [4, 65],
};
/** Menos de esto es poca grasa. */
const LEAN_UNDER = { male: 15, female: 23, unspecified: 19 } as const;
/** Desde aquí es bastante. */
const HIGH_FROM = { male: 25, female: 33, unspecified: 29 } as const;
/** La medida falla unos 4 puntos: alrededor de cada corte se pasa poco a poco. */
const BLUR = 3;
/** Con menos de esto ya no conviene bajar. */
const TOO_LEAN = { male: 8, female: 16, unspecified: 12 } as const;

/** Cuánto de la diferencia se cree: medir con cinta o aparato falla más (Potter 2022). */
const TRUST = { scan: 1, device: 0.7, tape: 0.7 } as const;
/** Parte de un cambio de peso que se supone masa magra. */
const LEAN_SHARE_OF_CHANGE = 0.25;
const MAX_LEAN_SHARE = 0.97;

const round1 = (n: number) => Math.round(n * 10) / 10;
const bmi = (a: Pick<NutriAnswers, 'heightCm' | 'weightKg'>) => a.weightKg / (a.heightCm / 100) ** 2;

/** Grasa estimada con cinta, medidas en cm (Foulis 2023); null si no se puede. */
export function tapePct(
  sex: Sex,
  {
    heightCm,
    waistCm,
    neckCm,
    hipCm,
  }: { heightCm: number; waistCm: number; neckCm: number; hipCm: number | null },
): number | null {
  const height = Math.log10(heightCm / 2.54);
  const male = () =>
    waistCm > neckCm
      ? 86.01 * Math.log10((waistCm - neckCm) / 2.54) - 70.041 * height + 36.76
      : null;
  const female = () =>
    hipCm !== null && waistCm + hipCm > neckCm
      ? 163.205 * Math.log10((waistCm + hipCm - neckCm) / 2.54) - 97.684 * height - 78.387
      : null;
  let pct: number | null;
  if (sex === 'male') pct = male();
  else if (sex === 'female') pct = female();
  else {
    const [m, f] = [male(), female()];
    pct = m === null || f === null ? null : (m + f) / 2;
  }
  if (pct === null) return null;
  const rounded = round1(pct);
  const [low, high] = FAT_LIMITS[sex];
  return rounded >= low && rounded <= high ? rounded : null;
}

export function fatLevel(sex: Sex, pct: number): 'lean' | 'average' | 'high' {
  return pct < LEAN_UNDER[sex] ? 'lean' : pct >= HIGH_FROM[sex] ? 'high' : 'average';
}

/** Masa magra usual para su sexo, estatura y peso (Janmahasatian 2005). */
export function usualLeanKg(a: Pick<NutriAnswers, 'sex' | 'heightCm' | 'weightKg'>): number {
  const male = (9270 * a.weightKg) / (6680 + 216 * bmi(a));
  const female = (9270 * a.weightKg) / (8780 + 244 * bmi(a));
  return a.sex === 'male' ? male : a.sex === 'female' ? female : (male + female) / 2;
}

/** Masa magra de hoy: la del día en que se midió más su parte del cambio de peso. */
export function leanKg(a: Pick<NutriAnswers, 'weightKg' | 'fat'>): number | null {
  if (!a.fat) return null;
  const then = a.fat.atKg * (1 - a.fat.pct / 100);
  const now = then + LEAN_SHARE_OF_CHANGE * (a.weightKg - a.fat.atKg);
  return Math.min(now, MAX_LEAN_SHARE * a.weightKg);
}

export function fatPctNow(a: Pick<NutriAnswers, 'weightKg' | 'fat'>): number | null {
  const lean = leanKg(a);
  return lean === null ? null : round1((1 - lean / a.weightKg) * 100);
}

/** Kilos de masa magra de más (o de menos) que lo usual, ya con la confianza en la medida. */
export function leanShift(a: Body): number {
  const lean = leanKg(a);
  return lean === null ? 0 : TRUST[a.fat!.from] * (lean - usualLeanKg(a));
}

export function tooLeanToLose(a: Pick<NutriAnswers, 'sex' | 'weightKg' | 'fat'>): boolean {
  const pct = fatPctNow(a);
  return pct !== null && pct < TOO_LEAN[a.sex];
}

/** ¿Le queda poca grasa? Con la medida, contando que falla. */
export const littleFat = (a: Pick<NutriAnswers, 'sex' | 'weightKg' | 'fat' | 'bodyFat'>): boolean =>
  a.fat ? fatPctNow(a)! < LEAN_UNDER[a.sex] + BLUR : a.bodyFat === 'lean';

/** Un valor que depende de la grasa: fijo por nivel si es a ojo; medida, sin escalones. */
export function byFat(
  a: Pick<NutriAnswers, 'sex' | 'weightKg' | 'fat' | 'bodyFat'>,
  value: { lean: number; average: number; high: number },
): number {
  const pct = fatPctNow(a);
  if (pct === null) return value[a.bodyFat === 'unknown' ? 'average' : a.bodyFat];
  const between = (from: number, to: number, cut: number) =>
    from + Math.max(0, Math.min(1, (pct - cut + BLUR) / (2 * BLUR))) * (to - from);
  const [low, high] = [LEAN_UNDER[a.sex], HIGH_FROM[a.sex]];
  return pct < (low + high) / 2
    ? between(value.lean, value.average, low)
    : between(value.average, value.high, high);
}

/** Masa magra entre estatura al cuadrado que se cree; con escáner, más. */
const LEAN_INDEX = {
  low: { male: 14, female: 11, unspecified: 12 },
  high: { male: 30, female: 25, unspecified: 27.5 },
  scan: { male: 36, female: 30, unspecified: 33 },
} as const;

/** ¿Ese porcentaje cabe en un cuerpo de esa estatura y ese peso? */
export function fatIsPlausible(
  a: Pick<NutriAnswers, 'sex' | 'heightCm' | 'weightKg'>,
  { pct, from }: Pick<FatMeasure, 'pct' | 'from'>,
): boolean {
  const [low, high] = FAT_LIMITS[a.sex];
  const index = (a.weightKg * (1 - pct / 100)) / (a.heightCm / 100) ** 2;
  return (
    pct >= low &&
    pct <= high &&
    index >= LEAN_INDEX.low[a.sex] &&
    index <= LEAN_INDEX[from === 'scan' ? 'scan' : 'high'][a.sex]
  );
}

/** Las respuestas con otro peso: el nivel de grasa se pone al día con la medida. */
export function atWeight(a: NutriAnswers, weightKg: number): NutriAnswers {
  const now = { ...a, weightKg };
  return a.fat ? { ...now, bodyFat: fatLevel(a.sex, fatPctNow(now)!) } : now;
}

/** Lo que llega al empezar: la medida es de hoy, manda sobre el nivel, y si no cuadra no cuenta. */
export function checkedFat(a: NutriAnswers): NutriAnswers {
  if (!a.fat) return a;
  if (!fatIsPlausible(a, a.fat)) return { ...a, fat: null, bodyFat: 'unknown' };
  return { ...a, fat: { ...a.fat, atKg: a.weightKg }, bodyFat: fatLevel(a.sex, a.fat.pct) };
}

/** El freno para bajar: muy delgada por su índice de masa corporal o por su grasa. */
export const tooThinToLose = (a: Body): boolean => bmi(a) < 20 || tooLeanToLose(a);

/** Con más de 10 horas de cardio no se recorta comida sin un profesional. */
export const tooMuchCardio = (a: Pick<NutriAnswers, 'cardio'>): boolean => a.cardio === 'extreme';

/** Ni al empezar ni en las revisiones se le propone comer menos. */
export const neverCut = (a: Pick<NutriAnswers, 'cardio' | 'noCut'>): boolean => tooMuchCardio(a) || Boolean(a.noCut);

/** Recomponer va sin recorte. */
export const noCutFor = (a: Body & Pick<NutriAnswers, 'cardio' | 'noCut'>): boolean => tooThinToLose(a) || neverCut(a);

export interface GoalAdvice {
  goal: NutriGoal;
  title: string;
  text: string;
  evidence: NutriEvidenceId[];
  /** Por salud no puede quedarse con la que eligió. */
  required: boolean;
}

/** La meta que le conviene más que la que eligió; null si la suya va o no hay con qué juzgar. */
export function goalAdvice(a: NutriAnswers): GoalAdvice | null {
  if (!a.heightCm || !a.weightKg || a.goal === 'maintain') return null;
  const pct = fatPctNow(a);
  const level = pct !== null ? fatLevel(a.sex, pct) : a.bodyFat === 'unknown' ? null : a.bodyFat;
  const novice = a.experience === 'none' || a.experience === 'new';
  const cited = pct === null ? '' : ` (${num(pct, 1)} %)`;

  if (a.goal === 'gain') {
    // Con IMC bajo 20 no se ofrece bajar, tenga la grasa que tenga.
    if (level !== 'high' || bmi(a) < 20 || tooMuchCardio(a)) return null;
    // Con un peso normal no se propone bajar: le quedaría poco para el freno.
    const slim = bmi(a) < 23;
    return novice || slim
      ? {
          goal: 'recomp',
          title: 'Mejor las dos cosas a la vez',
          text: `Tienes bastante grasa${cited}${slim ? ', aunque tu peso va con tu estatura' : ' y llevas poco o nada con las pesas'}: te conviene más ganar músculo mientras bajas grasa que subir de peso.`,
          evidence: ['naddafha-2026'],
          required: false,
        }
      : {
          goal: 'lose',
          title: 'Mejor bajar primero',
          text: `Tienes bastante grasa${cited}: te conviene más bajar primero y subir de peso después.`,
          evidence: ['murphy-2022', 'garthe-2011'],
          required: false,
        };
  }

  if (tooThinToLose(a)) {
    const cause = tooLeanToLose(a) ? `Tienes muy poca grasa${cited}` : 'Pesas poco para tu estatura';
    return {
      goal: 'gain',
      title: 'Mejor ganar músculo',
      text: `${cause}. Comer de menos puede afectar tu salud y tu fuerza: te conviene más ganar músculo.`,
      evidence: ['reds-2023'],
      required: a.goal === 'lose',
    };
  }
  if (level === 'lean') {
    // A ojo no se sabe si su peso es músculo.
    const heavy = pct !== null && bmi(a) >= 25;
    return {
      goal: 'gain',
      title: 'Mejor ganar músculo',
      text: `Ya tienes poca grasa${cited}: te conviene más ganar músculo que bajar. ${
        heavy
          ? 'En las tablas tu peso sale «alto», pero por esa medida es músculo y no grasa.'
          : 'Con poca grasa, bajar suele costar músculo.'
      }`,
      evidence: [
        'murphy-2022',
        'garthe-2011',
        ...(heavy ? (['ode-2007'] as const) : []),
      ],
      required: false,
    };
  }
  if (a.goal === 'lose' && level === 'average' && novice) {
    return {
      goal: 'recomp',
      title: 'Mejor las dos cosas a la vez',
      text: `No te sobra tanta grasa${cited} y llevas poco o nada con las pesas: te conviene más bajar grasa y ganar músculo a la vez.`,
      evidence: ['naddafha-2026'],
      required: false,
    };
  }
  return null;
}
