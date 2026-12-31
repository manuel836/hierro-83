/** Metas del día, reparto por comidas y límites de seguridad. Puro, sin red. */
import type { NutritionTarget, TargetsByDay } from '../foods/store';
import { addDays } from '../stats/calendar';
import { byFat, leanKg, littleFat, noCutFor, tooMuchCardio, tooThinToLose } from './body';
import { activityOf, energyOf, formulaMaintenance, KCAL_PER_KG } from './energy';
import { METHODS, methodBlock } from './methods';
import { planReasons, planTips, planWarnings, supplementAdvice } from './reasons';
import type {
  EatingMethod,
  Energy,
  HandPortions,
  LiftingExperience,
  Measured,
  MealSlot,
  NutriAnswers,
  NutriPlan,
  Pace,
  PlanState,
  SlotId,
} from './types';

export const MIN_AGE = 18;
/** Debajo de esto la app no propone comer (guía AHA/ACC/TOS 2013). */
export const KCAL_FLOOR = { male: 1500, female: 1200, unspecified: 1350 } as const;

const round5 = (n: number) => Math.round(n / 5) * 5;
const round10 = (n: number) => Math.round(n / 10) * 10;

export const bmiOf = (kg: number, cm: number) => kg / (cm / 100) ** 2;

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

// ------------------------------------------------------------- Seguridad

/** Por qué no se puede armar un plan con estas respuestas; null si se puede. */
export function startError(a: NutriAnswers): string | null {
  const bmi = bmiOf(a.weightKg, a.heightCm);
  const losing = a.goal === 'lose' || a.goal === 'recomp';
  if (a.age < MIN_AGE) return 'under_age';
  if (losing && bmi < 18.5) return 'underweight';
  if (a.goal === 'lose' && tooThinToLose(a)) return 'thin';
  if (a.goal === 'lose' && tooMuchCardio(a)) return 'much_cardio';
  if (a.goalWeightKg !== null) {
    if (a.goal === 'lose') {
      if (a.goalWeightKg >= a.weightKg) return 'goal_mismatch';
      if (bmiOf(a.goalWeightKg, a.heightCm) < 20) return 'goal_too_low';
    }
    if (a.goal === 'gain' && a.goalWeightKg <= a.weightKg) return 'goal_mismatch';
  }
  if (methodBlock(a.method, a)) return 'method_blocked';
  return null;
}

/** Por qué no conviene ese ritmo; null si se puede elegir. */
export function paceBlock(a: NutriAnswers, pace: Pace): string | null {
  const bmi = bmiOf(a.weightKg, a.heightCm);
  if (a.goal === 'lose') {
    if (pace !== 'slow' && bmi < 20) return 'Con tu peso actual solo conviene bajar despacio.';
    if (pace !== 'fast') return null;
    if (a.gentle) return 'Por lo que contestaste de tu salud, conviene ir con calma.';
    if (a.cardio === 'high' || a.cardio === 'extreme') {
      return 'Con más de 5 horas de cardio a la semana, ir rápido te dejaría sin energía.';
    }
    if (a.age >= 60) return 'Desde los 60 años conviene cuidar más el músculo.';
    if (littleFat(a) || bmi < 23) return 'Con poca grasa por bajar, ir rápido cuesta músculo.';
    if (a.dietedWeeks >= 12) return 'Ya llevas meses a dieta: apretar más te cansaría.';
    if (a.sleep === 'less-6') return 'Durmiendo poco, una parte menor de lo que bajas es grasa: primero descansa.';
  }
  if (a.goal === 'gain' && pace === 'fast') {
    if (a.gentle) return 'Por lo que contestaste de tu salud, conviene ir con calma.';
    if (a.experience === 'advanced') return 'Con años de pesas, subir rápido añade sobre todo grasa.';
  }
  return null;
}

/** El ritmo elegido o, si no conviene, el más rápido que sí. */
export function safePace(a: NutriAnswers): Pace {
  const order: Pace[] = ['fast', 'normal', 'slow'];
  return order.slice(order.indexOf(a.pace)).find((pace) => !paceBlock(a, pace)) ?? 'slow';
}

// --------------------------------------------------------------- Energía

/** Parte del gasto que se quita y tope en kcal al día. */
const DEFICIT: Record<Pace, { share: number; cap: number }> = {
  slow: { share: 0.1, cap: 300 },
  normal: { share: 0.17, cap: 500 },
  fast: { share: 0.25, cap: 750 },
};
/** Lo más que se baja por semana, como parte del peso. */
const MAX_WEEKLY_LOSS = { lean: 0.005, average: 0.008, high: 0.01 };
const RECOMP_DEFICIT = { lean: 0.05, average: 0.1, high: 0.15 };
/** Parte del gasto que se suma para ganar músculo. */
const SURPLUS: Record<LiftingExperience, Record<Pace, number>> = {
  none: { slow: 0.05, normal: 0.1, fast: 0.15 },
  new: { slow: 0.05, normal: 0.1, fast: 0.15 },
  mid: { slow: 0.04, normal: 0.07, fast: 0.1 },
  advanced: { slow: 0.03, normal: 0.05, fast: 0.05 },
};

/**
 * Mientras no hay datos propios, la meta para bajar lleva un margen: casi todos anotamos de menos
 * y el gasto cae algo a dieta. Sin él, cerca de 1 de cada 3 no bajaría nada aunque la ecuación
 * acierte de promedio (docs/evidencia-nutricion.md). El gasto no se toca: con él se descansa, se
 * mantiene y se para. A quien conviene ir con cuidado le toca la mitad.
 */
const MARGIN = 0.065;
/** Recorte y margen juntos nunca pasan de esto contra el gasto, ni del tope por peso. */
const MOST = { share: 0.25, cap: 750 };

const carefulShare = (a: NutriAnswers) => (a.age >= 60 || a.gentle ? 0.85 : 1);
const leanShare = (a: NutriAnswers) => byFat(a, { lean: 0.6, average: 1, high: 1 });
const marginOf = (a: NutriAnswers, maintenance: number) =>
  maintenance * MARGIN * (carefulShare(a) < 1 ? 0.5 : byFat(a, { lean: 0.5, average: 1, high: 1 }));

/** Calorías para el objetivo a partir del gasto, nunca bajo el mínimo. Sin `source`, sin margen. */
export function caloriesFor(
  a: NutriAnswers,
  maintenance: number,
  source: Energy['source'] = 'measured',
): { kcal: number; atFloor: boolean } {
  const floor = KCAL_FLOOR[a.sex];
  // Manda aunque el gasto calculado sea menor: uno tan bajo casi siempre sale
  // de un registro incompleto.
  const safe = (kcal: number) => ({
    kcal: Math.max(floor, round10(kcal)),
    atFloor: round10(kcal) < floor,
  });
  // Muy delgada o con mucho cardio, recomponer va sin recorte ni margen.
  if (a.goal === 'maintain' || (a.goal === 'recomp' && noCutFor(a))) return safe(maintenance);
  const pace = safePace(a);
  if (a.goal === 'gain') return safe(maintenance * (1 + SURPLUS[a.experience][pace]));
  const careful = carefulShare(a);
  const lean = leanShare(a);
  const deficit =
    a.goal === 'recomp'
      ? Math.min(maintenance * byFat(a, RECOMP_DEFICIT), 400) * careful
      : Math.min(
          maintenance * DEFICIT[pace].share * careful * lean,
          DEFICIT[pace].cap * careful * lean,
          (byFat(a, MAX_WEEKLY_LOSS) * a.weightKg * KCAL_PER_KG) / 7,
        );
  if (source !== 'formula') return safe(maintenance - deficit);
  const most = Math.min(
    maintenance * MOST.share,
    MOST.cap,
    (byFat(a, MAX_WEEKLY_LOSS) * a.weightKg * KCAL_PER_KG) / 7,
  );
  return safe(maintenance - Math.max(deficit, Math.min(deficit + marginOf(a, maintenance), most)));
}

/** Kilocalorías de margen que ya trae una meta para bajar; 0 si no lleva. */
export function marginIn(a: NutriAnswers, energy: Pick<Energy, 'maintenance' | 'source'>, kcal: number): number {
  const plain = caloriesFor(a, energy.maintenance).kcal;
  const most = plain - caloriesFor(a, energy.maintenance, energy.source).kcal;
  return Math.max(0, Math.min(most, plain - kcal));
}

/**
 * Calorías con las que se espera el cambio de peso: la meta más lo que suele quedar sin anotar. En
 * ritmo rápido el tope no deja sitio al margen, así que se promete menos en vez de recortar más.
 */
export function expectedKcal(a: NutriAnswers, energy: Pick<Energy, 'maintenance' | 'source'>, kcal: number): number {
  if (energy.source !== 'formula' || (a.goal !== 'lose' && a.goal !== 'recomp')) return kcal;
  const planned = caloriesFor(a, energy.maintenance, 'formula').kcal;
  // Una meta de antes del margen o movida a mano se cuenta como está.
  if (kcal > planned + 30) return kcal + marginIn(a, energy, kcal);
  return Math.min(energy.maintenance, kcal + marginOf(a, energy.maintenance));
}

/** Cambio de peso que se espera con esas calorías, en kg por semana. */
export const weeklyChange = (kcal: number, maintenance: number) =>
  Math.round((((kcal - maintenance) * 7) / KCAL_PER_KG) * 100) / 100;

/** Un ritmo previsto no es exacto: se dice de 50 en 50 gramos y sin signo. */
export const aboutKg = (kg: number) => Math.round(Math.abs(kg) * 20) / 20;

// ---------------------------------------------------------------- Macros

/** Masa magra como parte del peso de referencia, con la grasa medida. */
const REFERENCE_LEAN = { male: 0.75, female: 0.68, unspecified: 0.715 } as const;

/**
 * Peso para calcular proteína y grasa. Con mucho sobrepeso, el peso total
 * infla la cuenta: con la grasa medida sale de la masa magra; sin ella, se usa
 * el que tendría con un índice de masa corporal de 30.
 */
export function referenceWeight(
  a: Pick<NutriAnswers, 'sex' | 'weightKg' | 'heightCm' | 'fat'>,
): number {
  const lean = leanKg(a);
  const cap = lean === null ? 30 * (a.heightCm / 100) ** 2 : lean / REFERENCE_LEAN[a.sex];
  return Math.min(a.weightKg, cap);
}

/** Gramos de proteína por kilo del peso de referencia. */
export function proteinPerKg(a: NutriAnswers): number {
  if (a.trainingDays === 0) {
    return { lose: 1.6, recomp: 1.8, gain: 1.6, maintain: 1.2 }[a.goal];
  }
  if (a.goal === 'lose') return byFat(a, { lean: 2.4, average: 2, high: 2 }) + (safePace(a) === 'fast' ? 0.2 : 0);
  if (a.goal === 'recomp') return byFat(a, { lean: 2.2, average: 2, high: 2 });
  return a.goal === 'gain' ? 1.8 : 1.6;
}

/** Parte de las calorías que va a la grasa; el resto, a carbohidrato. */
const FAT_SHARE: Record<EatingMethod, number> = {
  flexible: 0.28,
  structured: 0.28,
  mexican: 0.28,
  'time-restricted': 0.28,
  mediterranean: 0.35,
  dash: 0.27,
  'high-carb': 0.22,
  // En estas dos manda el carbohidrato y la grasa completa.
  'low-carb': 0,
  keto: 0,
};
const KETO_CARBS_G = 40;
const LOW_CARBS_G = 130;

/** Reparte unas calorías en macros; las kcal son la suma exacta de los macros. */
export function macrosFor(a: NutriAnswers, kcal: number): NutritionTarget {
  const reference = referenceWeight(a);
  // El tope se redondea hacia abajo: hacia arriba, con pocas calorías, pasaba del 40 %.
  const proteinG = Math.min(round5(proteinPerKg(a) * reference), Math.floor((kcal * 0.4) / 20) * 5);
  const left = kcal - proteinG * 4;
  let carbsG: number;
  let fatG: number;
  if (a.method === 'keto' || a.method === 'low-carb') {
    carbsG =
      a.method === 'keto' ? KETO_CARBS_G : round5(Math.min(LOW_CARBS_G, (kcal * 0.25) / 4));
    fatG = round5((left - carbsG * 4) / 9);
  } else {
    const wanted = Math.max((kcal * FAT_SHARE[a.method]) / 9, 0.6 * reference, (kcal * 0.2) / 9);
    // Que quede al menos un cuarto de las calorías para carbohidrato.
    fatG = round5(Math.min(wanted, (left - kcal * 0.25) / 9));
    carbsG = round5((left - fatG * 9) / 4);
  }
  return { kcal: proteinG * 4 + carbsG * 4 + fatG * 9, proteinG, carbsG, fatG };
}

const withCarbs = (t: NutritionTarget, carbsG: number): NutritionTarget => ({
  ...t,
  carbsG,
  kcal: t.proteinG * 4 + carbsG * 4 + t.fatG * 9,
});

/**
 * Metas por tipo de día. Con más comida al entrenar, la semana suma lo mismo:
 * lo que se añade al día de entreno se quita del de descanso, en carbohidrato.
 */
export function targetsFor(a: NutriAnswers, kcal: number): TargetsByDay {
  const floor = KCAL_FLOOR[a.sex];
  /** Al redondear los macros, ningún día debe quedar bajo el mínimo. */
  const atLeast = (t: NutritionTarget): NutritionTarget =>
    t.kcal < floor ? atLeast(withCarbs(t, t.carbsG + 5)) : t;
  const base = atLeast(macrosFor(a, Math.max(kcal, floor)));
  const days = a.trainingDays;
  const fixedCarbs = a.method === 'keto' || a.method === 'low-carb';
  if (a.dayPattern === 'same' || fixedCarbs || days === 0 || days === 7) {
    return { default: base, training: base, rest: base };
  }
  const room = Math.max(0, base.kcal - floor) / 4;
  const gap = Math.min(
    (base.kcal * 0.12) / 4,
    (base.carbsG * 0.4 * 7) / days,
    // Al descansar, la proteína tampoco pasa del 40 % de las calorías.
    (Math.max(0, base.kcal - base.proteinG * 10) * 7) / (4 * days),
    (room * 7) / days,
  );
  return {
    default: base,
    training: withCarbs(base, round5(base.carbsG + (gap * (7 - days)) / 7)),
    rest: atLeast(withCarbs(base, round5(base.carbsG - (gap * days) / 7))),
  };
}

/**
 * Mueve las calorías de las metas vigentes sin tocar la proteína: salen del
 * carbohidrato, o de la grasa en las formas de comer que limitan el
 * carbohidrato. Lo que no cabe en uno pasa al otro.
 */
export function shiftTargets(
  targets: TargetsByDay,
  deltaKcal: number,
  method: EatingMethod,
): TargetsByDay {
  const fatFirst = method === 'keto' || method === 'low-carb';
  const move = (t: NutritionTarget): NutritionTarget => {
    const minFat = Math.min(40, t.fatG);
    const minCarbs = Math.min(20, t.carbsG);
    let fatG: number;
    let carbsG: number;
    if (fatFirst) {
      fatG = Math.max(minFat, t.fatG + Math.round(deltaKcal / 9));
      const missing = deltaKcal - (fatG - t.fatG) * 9;
      carbsG = fatG === minFat ? Math.max(minCarbs, t.carbsG + Math.round(missing / 4)) : t.carbsG;
    } else {
      // Un gramo de grasa son 9 kcal: con 0 a 3 g la cuenta sale exacta.
      const spare = Math.sign(deltaKcal) * (Math.abs(deltaKcal) % 4);
      fatG = Math.max(minFat, t.fatG + spare);
      carbsG = Math.max(minCarbs, t.carbsG + Math.round((deltaKcal - (fatG - t.fatG) * 9) / 4));
      const missing = deltaKcal - (fatG - t.fatG) * 9 - (carbsG - t.carbsG) * 4;
      fatG = Math.max(minFat, fatG + Math.round(missing / 9));
    }
    return {
      proteinG: t.proteinG,
      carbsG,
      fatG,
      // Suma el cambio real: unas metas escritas a mano pueden no cuadrar.
      kcal: Math.round(t.kcal + (carbsG - t.carbsG) * 4 + (fatG - t.fatG) * 9),
    };
  };
  return {
    default: move(targets.default),
    training: move(targets.training),
    rest: move(targets.rest),
  };
}

/** Fibra al día: 14 g por cada 1,000 kcal, entre 25 y 30 g; la cetogénica no llega. */
export const fiberFor = (kcal: number, method: EatingMethod) =>
  method === 'keto' ? 20 : Math.round(Math.min(30, Math.max(25, (kcal * 14) / 1000)));

// --------------------------------------------------------------- Comidas

const SLOTS: Record<3 | 4 | 5 | 6, SlotId[]> = {
  3: ['desayuno', 'comida', 'cena'],
  4: ['desayuno', 'comida', 'tarde', 'cena'],
  5: ['desayuno', 'media-manana', 'comida', 'tarde', 'cena'],
  6: ['desayuno', 'media-manana', 'comida', 'tarde', 'cena', 'noche'],
};
const EARLY: Record<3 | 4, SlotId[]> = {
  3: ['desayuno', 'comida', 'tarde'],
  4: ['desayuno', 'media-manana', 'comida', 'tarde'],
};
const LATE: Record<3 | 4, SlotId[]> = {
  3: ['comida', 'tarde', 'cena'],
  4: ['media-manana', 'comida', 'tarde', 'cena'],
};
const LABELS: Record<SlotId, string> = {
  desayuno: 'Desayuno',
  'media-manana': 'Media mañana',
  comida: 'Comida',
  tarde: 'Media tarde',
  cena: 'Cena',
  noche: 'Antes de dormir',
};
const isMain = (id: SlotId) => id === 'desayuno' || id === 'comida' || id === 'cena';

/** ¿La ventana de 8 a 10 horas empieza temprano? */
export const eatsEarly = (a: Pick<NutriAnswers, 'trainTime' | 'trainingDays'>) =>
  a.trainingDays > 0 && (a.trainTime === 'fasted' || a.trainTime === 'morning');

function workoutSlots(a: NutriAnswers, ids: SlotId[]): { before?: SlotId; after?: SlotId } {
  if (a.trainingDays === 0 || a.trainTime === 'varies') return {};
  const first = (...options: SlotId[]) => options.find((id) => ids.includes(id));
  switch (a.trainTime) {
    case 'fasted':
      return { after: ids[0] };
    case 'morning':
      return { before: first('desayuno'), after: first('media-manana', 'comida') };
    case 'midday':
      return { before: first('media-manana', 'desayuno'), after: first('comida') };
    default:
      return { before: first('tarde', 'comida'), after: first('cena', 'noche', 'tarde') };
  }
}

/** Comidas del día y qué parte de cada macro lleva cada una. */
export function slotsFor(a: NutriAnswers): MealSlot[] {
  const ids =
    a.method === 'time-restricted'
      ? (eatsEarly(a) ? EARLY : LATE)[a.meals === 3 ? 3 : 4]
      : SLOTS[a.meals];
  const workout = workoutSlots(a, ids);
  const hungry: Partial<Record<SlotId, number>> = {
    morning: { desayuno: 1.25, 'media-manana': 1.15 },
    afternoon: { comida: 1.15, tarde: 1.25 },
    night: { cena: 1.25, noche: 1.2 },
    even: {},
  }[a.hungry];
  const weights = ids.map((id) => {
    const size = (isMain(id) ? (id === 'comida' ? 1.15 : 1) : 0.45) * (hungry[id] ?? 1);
    const before = workout.before === id;
    const after = workout.after === id && !before;
    return {
      id,
      workout: before ? ('before' as const) : after ? ('after' as const) : null,
      protein: isMain(id) ? 1 : 0.55,
      carbs: size * (before ? 1.25 : after ? 1.3 : 1),
      fat: size * (before ? 0.75 : 1),
    };
  });
  const total = (key: 'protein' | 'carbs' | 'fat') =>
    weights.reduce((sum, w) => sum + w[key], 0);
  const [protein, carbs, fat] = [total('protein'), total('carbs'), total('fat')];
  return weights.map((w) => ({
    id: w.id,
    meal: isMain(w.id)
      ? (w.id as 'desayuno' | 'comida' | 'cena')
      : w.workout === 'before'
        ? 'pre-entreno'
        : 'snack',
    label: !isMain(w.id) && w.workout === 'before' ? 'Antes de entrenar' : LABELS[w.id],
    protein: w.protein / protein,
    carbs: w.carbs / carbs,
    fat: w.fat / fat,
    workout: w.workout,
  }));
}

/** Porciones de mano que equivalen a la meta. */
export function handPortions(target: NutritionTarget, method: EatingMethod): HandPortions {
  return {
    protein: Math.max(1, Math.round(target.proteinG / 25)),
    carbs: Math.max(1, Math.round(target.carbsG / 30)),
    // Cerca de 4 de cada 10 g de grasa ya vienen en la carne, el huevo o la leche.
    fat: Math.max(1, Math.round((target.fatG * 0.6) / 10)),
    vegetables: method === 'keto' || method === 'low-carb' || method === 'dash' ? 5 : 4,
  };
}

// ----------------------------------------------------------- Competencia

export interface MeetForecast {
  status: 'past' | 'soon' | 'on-time' | 'close' | 'too-far' | 'under';
  /** Peso esperado una semana antes de competir. */
  expectedKg: number;
  limitKg: number;
  date: string;
}

/** ¿Llega a su categoría a este ritmo, sin cortes de agua? */
export function meetForecast(
  a: NutriAnswers,
  weeklyKg: number,
  today: string,
): MeetForecast | null {
  if (!a.meet) return null;
  const { date, limitKg } = a.meet;
  const days = daysBetween(today, date);
  // La última semana se come normal.
  const weeks = Math.max(0, (days - 7) / 7);
  const expectedKg = Math.round((a.weightKg + weeklyKg * weeks) * 10) / 10;
  const status =
    days < 0
      ? 'past'
      : a.weightKg <= limitKg && expectedKg <= limitKg
        ? 'under'
        : days < 14
          ? 'soon'
          : expectedKg <= limitKg
            ? 'on-time'
            : expectedKg <= limitKg * 1.03
              ? 'close'
              : 'too-far';
  return { status, expectedKg, limitKg, date };
}

// ------------------------------------------------------------------ Plan

const GOAL_NAMES = {
  lose: 'Bajar grasa',
  recomp: 'Bajar grasa y ganar músculo',
  maintain: 'Mantenerte',
  gain: 'Ganar músculo',
} as const;

function goalDateFor(a: NutriAnswers, weeklyKg: number, today: string): string | null {
  if (a.goalWeightKg === null || weeklyKg === 0) return null;
  const weeks = (a.goalWeightKg - a.weightKg) / weeklyKg;
  // Más de dos años no es un pronóstico.
  if (weeks <= 0 || weeks > 104) return null;
  return addDays(today, Math.ceil(weeks * 7));
}

function compose(
  a: NutriAnswers,
  energy: Energy,
  targets: TargetsByDay,
  context: { today: string; atFloor: boolean; measured: Measured | null },
): NutriPlan {
  const base = targets.default;
  const change = a.goal === 'maintain' ? 0 : weeklyChange(expectedKcal(a, energy, base.kcal), energy.maintenance);
  // En el mínimo puede no quedar nada que recortar: no se promete bajar.
  const weeklyChangeKg = a.goal === 'gain' ? change : Math.min(0, change);
  const slots = slotsFor(a);
  const mainSlot = slots.find((s) => isMain(s.id));
  const snackSlot = slots.find((s) => !isMain(s.id));
  const facts = {
    energy,
    targets,
    weeklyChangeKg,
    margin: marginIn(a, energy, base.kcal),
    atFloor: context.atFloor,
    proteinPerKg: base.proteinG / referenceWeight(a),
    proteinPerMeal: {
      main: mainSlot ? round5(base.proteinG * mainSlot.protein) : 0,
      snack: snackSlot ? round5(base.proteinG * snackSlot.protein) : 0,
    },
    fiberG: fiberFor(base.kcal, a.method),
    slots,
    meet: meetForecast(a, weeklyChangeKg, context.today),
    measured: context.measured,
  };
  return {
    name: `${GOAL_NAMES[a.goal]} · ${METHODS[a.method].name}`,
    energy,
    targets,
    weeklyChangeKg,
    goalDate: goalDateFor(a, weeklyChangeKg, context.today),
    proteinPerKg: facts.proteinPerKg,
    proteinPerMeal: facts.proteinPerMeal,
    fiberG: facts.fiberG,
    portions: handPortions(base, a.method),
    slots,
    reasons: planReasons(a, facts),
    tips: planTips(a),
    supplements: supplementAdvice(a, base),
    warnings: planWarnings(a, facts),
  };
}

/** Arma un plan nuevo. Lanza el código de startError si no se puede. */
export function buildNutriPlan(
  a: NutriAnswers,
  context: { today: string; measured?: Measured | null },
): NutriPlan {
  const error = startError(a);
  if (error) throw new Error(error);
  const measured = context.measured ?? null;
  const energy = energyOf(a, measured);
  const { kcal, atFloor } = caloriesFor(a, energy.maintenance, energy.source);
  return compose(a, energy, targetsFor(a, kcal), { today: context.today, atFloor, measured });
}

/** Explica un plan en marcha con sus metas vigentes, ajustadas o no. */
export function describePlan(
  a: NutriAnswers,
  state: PlanState,
  targets: TargetsByDay,
  today: string,
): NutriPlan {
  const { level, pal } = activityOf(a);
  const energy: Energy = {
    maintenance: state.maintenance,
    source: state.source,
    level,
    formula: formulaMaintenance(a, pal),
  };
  const atFloor =
    (a.goal === 'lose' || a.goal === 'recomp') &&
    state.break === null &&
    targets.default.kcal <= KCAL_FLOOR[a.sex] + 10;
  return compose(a, energy, targets, { today, atFloor, measured: null });
}

/** Estado con el que arranca un plan recién aceptado. */
export function startState(plan: NutriPlan, today: string): PlanState {
  return {
    maintenance: plan.energy.maintenance,
    source: plan.energy.source,
    caloriesSince: today,
    dietSince: today,
    break: null,
  };
}
