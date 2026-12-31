/**
 * Cuentas del plan de alimentación: casos calculados a mano, reglas sobre miles
 * de perfiles inventados y personas virtuales para el gasto medido. Sin red.
 */
import { describe, expect, test } from 'vitest';
import * as fc from 'fast-check';
import {
  activityOf,
  energyOf,
  formulaMaintenance,
  measureMaintenance,
} from '../lib/nutriplan/energy';
import {
  buildNutriPlan,
  caloriesFor,
  macrosFor,
  meetForecast,
  paceBlock,
  safePace,
  shiftTargets,
  slotsFor,
  startError,
  targetsFor,
} from '../lib/nutriplan/plan';
import type { NutriAnswers } from '../lib/nutriplan/types';
import { addDays } from '../lib/stats/calendar';
import {
  TODAY,
  FLOOR,
  PACES,
  person,
  LOW,
  ACTIVE,
  VERY,
  profile,
  RUNS,
  forAll,
  losing,
  days,
} from './nutriplan-profiles';

// -------------------------------------------------------- Casos a mano

describe('gasto y calorías calculados a mano', () => {
  test.each<[string, Partial<NutriAnswers>, number, number]>([
    // 753.07 − 324.9 + 1170 + 1128 = 2726.17
    ['hombre inactivo, mantener', { goal: 'maintain' }, 2730, 2730],
    // PAL 1.5845, entre inactiva 2055.8 y algo activa 2217.9: 2201.7; rápido no va (IMC 22): 17 % = 374
    ['mujer algo activa, bajar rápido', { ...LOW, sex: 'female', age: 25, heightCm: 165, weightKg: 60, goal: 'lose', pace: 'fast' }, 2200, 1830],
    // PAL 1.662, entre 2945.4 y 3144.5: 3016.3; tope de 500
    ['hombre activo, bajar', { ...ACTIVE, age: 40, heightCm: 175, weightKg: 90, goal: 'lose' }, 3020, 2520],
    // PAL 1.877, entre 2375.1 y 2596.9: 2488; recomposición: 10 %
    ['mujer muy activa, recomposición', { ...VERY, sex: 'female', age: 35, heightCm: 160, weightKg: 70, goal: 'recomp' }, 2490, 2240],
    // 584.9 − 350.5 + 903.76 + 679.18 = 1817.34; despacio: 10 % = 182
    ['mujer inactiva, bajar despacio', { sex: 'female', age: 50, heightCm: 158, weightKg: 58, goal: 'lose', pace: 'slow' }, 1820, 1640],
    // promedio de 2520.17 y 2166.7 = 2343.4
    ['sin decir el sexo, mantener', { sex: 'unspecified', heightCm: 170, weightKg: 70 }, 2340, 2340],
    // PAL 1.877, entre 3563.8 y 4042.7: 3807.6; avanzado no sube rápido: 5 %
    ['hombre muy activo, subir', { ...VERY, age: 22, heightCm: 185, weightKg: 100, goal: 'gain', pace: 'fast', experience: 'advanced' }, 3810, 4000],
    // PAL 1.5845, entre 2265.8 y 2463.2: 2443.4; desde los 60: 17 % × 0.85 = 353
    ['hombre de 60, bajar', { ...LOW, age: 60, heightCm: 170, weightKg: 75, goal: 'lose' }, 2440, 2090],
    // 2726 × 1.07 = 2921
    ['hombre inactivo, subir con experiencia media', { goal: 'gain', experience: 'mid' }, 2730, 2920],
  ])('%s', (_name, over, maintenance, kcal) => {
    const a = person(over);
    expect(energyOf(a).maintenance).toBe(maintenance);
    expect(caloriesFor(a, maintenance).kcal).toBe(kcal);
  });

  test('sin datos propios, la meta para bajar lleva un margen; el gasto, no', () => {
    // 2730: 17 % = 464 y 6.5 % = 177. Medido o comprobado, solo el recorte.
    const a = person({ goal: 'lose' });
    expect(energyOf(a).maintenance).toBe(2730);
    expect(caloriesFor(a, 2730).kcal).toBe(2270);
    expect(caloriesFor(a, 2730, 'formula').kcal).toBe(2090);
    expect(caloriesFor(a, 2730, 'known').kcal).toBe(2270);
    // A quien conviene ir con cuidado, la mitad: 17 % × 0.85 = 394 y 3.25 % = 89.
    expect(caloriesFor(person({ goal: 'lose', gentle: true }), 2730, 'formula').kcal).toBe(2250);
    for (const goal of ['maintain', 'gain'] as const) {
      const b = person({ goal });
      expect(caloriesFor(b, 2730, 'formula').kcal).toBe(caloriesFor(b, 2730).kcal);
    }
    // Lo que se promete bajar es el recorte, no el margen.
    const plan = (pace: NutriAnswers['pace']) => buildNutriPlan(person({ goal: 'lose', pace }), { today: TODAY });
    expect(plan('normal').weeklyChangeKg).toBeCloseTo(-0.42, 1);
    expect(plan('normal').reasons.map((r) => r.text).join(' ')).toMatch(/margen/);
    // En rápido no cabe: ni se promete de más ni se habla de él.
    expect(plan('fast').weeklyChangeKg).toBeGreaterThan(-0.5);
    expect(plan('fast').reasons.map((r) => r.text).join(' ')).not.toMatch(/margen/);
  });

  test('recorte y margen juntos no pasan de 25 %, 750 kcal ni del tope por peso', async () => {
    await fc.assert(
      fc.asyncProperty(profile, async (p) => {
        const a = { ...p, knownMaintenance: null, goal: p.goal === 'recomp' ? 'recomp' : 'lose' } as NutriAnswers;
        const { formula, source } = energyOf(a);
        const gap = formula - caloriesFor(a, formula, source).kcal;
        expect(gap).toBeLessThanOrEqual(Math.min(formula * 0.25, 750) + 5);
        expect(gap / 1100).toBeLessThanOrEqual(a.weightKg * 0.01 + 0.005);
        expect(gap).toBeGreaterThanOrEqual(formula - caloriesFor(a, formula).kcal);
      }),
      RUNS,
    );
  });

  test('un poco más de actividad nunca suma cientos de calorías de golpe', () => {
    for (const sex of ['male', 'female', 'unspecified'] as const) {
      for (const weightKg of [50, 70, 90, 120]) {
        const at = (pal: number) => formulaMaintenance({ sex, age: 30, heightCm: 170, weightKg }, pal);
        // De 0.01 en 0.01, que es media hora de pesas a la semana.
        for (let pal = 1.4; pal < 2.1; pal += 0.01) expect(at(pal + 0.01) - at(pal)).toBeLessThanOrEqual(40);
      }
    }
  });

  test('los pasos del trabajo no se cuentan dos veces', () => {
    const pal = (over: Partial<NutriAnswers>) => activityOf(person(over)).pal;
    // Mesero con 10 mil pasos: antes 1.66, con los dos completos.
    expect(pal({ job: 'moving', steps: '8-12k' })).toBeCloseTo(1.4 + 0.14 + 0.35 * 0.12, 3);
    expect(pal({ job: 'moving', steps: 'under-5k' })).toBe(1.52);
    expect(pal({ job: 'sitting', steps: '8-12k' })).toBe(1.54);
  });

  test('macros: 90 kg bajando con 2640 kcal dan 180 P, 300 C, 80 G', () => {
    const a = person({ ...ACTIVE, age: 40, heightCm: 175, weightKg: 90, goal: 'lose' });
    expect(macrosFor(a, 2640)).toEqual({ kcal: 2640, proteinG: 180, carbsG: 300, fatG: 80 });
  });

  test('un PAL justo en el corte ya cuenta como el nivel siguiente', () => {
    // En centésimas y ×30, para sumar con enteros.
    const job = { sitting: 0, standing: 8, moving: 12, heavy: 30 } as const;
    const steps = { unknown: 5, 'under-5k': 0, '5-8k': 7, '8-12k': 14, 'over-12k': 22 } as const;
    const cardio = { none: 0, light: 4, medium: 12, high: 20 } as const;
    const wrong: string[] = [];
    for (const j of Object.keys(job) as (keyof typeof job)[])
      for (const s of Object.keys(steps) as (keyof typeof steps)[])
        for (const c of Object.keys(cardio) as (keyof typeof cardio)[])
          for (const trainingDays of [0, 1, 2, 3, 4, 5, 6, 7] as const)
            for (const trainingMinutes of [0, 30, 45, 60, 75, 90, 120] as const) {
              // En milésimas × 60 × 100: del menor entre trabajo y pasos cuenta el 35 %.
              const [more, less] = [Math.max(job[j], steps[s]), Math.min(job[j], steps[s])];
              const n = ((140 + more + cardio[c]) * 100 + less * 35) * 30 + trainingDays * trainingMinutes * 100;
              const level = n < 153 * 3000 ? 'inactive' : n < 168 * 3000 ? 'low' : n < 185 * 3000 ? 'active' : 'very';
              const got = activityOf({ job: j, steps: s, cardio: c, trainingDays, trainingMinutes });
              if (got.level !== level) {
                wrong.push(`${j}/${s}/${c}/${trainingDays}x${trainingMinutes}: ${got.pal} → ${got.level}, era ${level}`);
              }
            }
    expect(wrong.slice(0, 5), `${wrong.length} combinaciones mal`).toEqual([]);
  });

  test('fecha de la meta: 5 kg a 0.45 kg por semana son 78 días', () => {
    const a = person({ ...ACTIVE, age: 40, heightCm: 175, weightKg: 90, goal: 'lose', goalWeightKg: 85 });
    const plan = buildNutriPlan(a, { today: TODAY });
    expect(plan.weeklyChangeKg).toBe(-0.45);
    expect(plan.goalDate).toBe('2027-03-12');
  });

  test.each<[number, number, string, number]>([
    [35, 83, 'on-time', 83], // 4 semanas útiles × 0.5
    [21, 83, 'close', 84], // 84 ≤ 83 × 1.03
    [21, 80, 'too-far', 84],
    [10, 83, 'soon', 84.8],
    [-1, 83, 'past', 85],
    [35, 90, 'under', 83],
  ])('competencia en %i días con límite de %i kg: %s', (inDays, limitKg, status, expectedKg) => {
    const a = person({ weightKg: 85, meet: { date: addDays(TODAY, inDays), limitKg } });
    expect(meetForecast(a, -0.5, TODAY)).toMatchObject({ status, expectedKg });
  });
});

describe('el mínimo de calorías no se puede saltar', () => {
  const small = { sex: 'female', age: 65, heightCm: 150, weightKg: 50 } as const;
  const low = (maintenance: number) => ({
    maintenance,
    meanKcal: maintenance,
    weeklyChangeKg: 0,
    errorKcal: 100,
    days: 28,
    loggedDays: 28,
    weighIns: 28,
  });

  test.each<[string, Partial<NutriAnswers>, number | null, number]>([
    ['anotó 950 al día y rehace el plan', { ...small, goal: 'lose' }, 950, 1200],
    ['dice que se mantiene con 1,100', { ...small, goal: 'lose', knownMaintenance: 1100 }, null, 1200],
    ['hombre de 60 que anotó 1,260', { sex: 'male', age: 60, heightCm: 165, weightKg: 62, goal: 'lose' }, 1260, 1500],
    ['mantener con 1,100', { ...small, goal: 'maintain', knownMaintenance: 1100 }, null, 1200],
    ['más comida al entrenar', { ...small, goal: 'maintain', knownMaintenance: 1300, trainingDays: 5, dayPattern: 'training-more' }, null, 1200],
  ])('%s', (_name, over, measured, floor) => {
    const plan = buildNutriPlan(person(over), {
      today: TODAY,
      measured: measured === null ? null : low(measured),
    });
    for (const day of days(plan)) expect(day.kcal).toBeGreaterThanOrEqual(floor);
    // Sin margen no se promete bajar ni se habla de un recorte que no existe.
    expect(plan.weeklyChangeKg).toBeLessThanOrEqual(0);
    expect(JSON.stringify(plan.reasons)).not.toMatch(/Son (-|0 )/);
  });
});

// ------------------------------------------------------------ Propiedades

describe('propiedades del plan', () => {
  test('cada meta suma 4P + 4C + 9G, sin negativos ni NaN', async () => {
    await forAll((_a, plan) => {
      for (const t of days(plan)) {
        expect(t.kcal).toBe(t.proteinG * 4 + t.carbsG * 4 + t.fatG * 9);
        for (const n of Object.values(t)) expect(Number.isFinite(n) && n >= 0).toBe(true);
      }
    });
  });

  test('calorías: entre el mínimo y el gasto al bajar, nunca bajo el gasto al subir', async () => {
    await forAll((a, plan) => {
      const m = plan.energy.maintenance;
      const floor = FLOOR[a.sex];
      const t = plan.targets.default;
      const { kcal } = caloriesFor(a, m);
      for (const day of days(plan)) expect(day.kcal).toBeGreaterThanOrEqual(floor);
      if (losing(a)) {
        expect(kcal).toBeLessThanOrEqual(Math.max(m, floor));
        expect(kcal).toBeGreaterThanOrEqual(floor);
        // 25 kcal de holgura por redondear los macros.
        expect(t.kcal).toBeLessThanOrEqual(Math.max(m, floor) + 25);
        const cap = a.goal === 'lose' && safePace(a) === 'fast' ? 750 : 500;
        expect(m - kcal).toBeLessThanOrEqual(cap);
        // Con el margen de quien aún no tiene datos propios: 25 %, 750 kcal y 1 % del peso.
        const most = plan.energy.source === 'formula' ? Math.max(m - kcal, Math.min(m * 0.25, 750)) : cap;
        expect(m - t.kcal).toBeLessThanOrEqual(most + 25);
        expect((m - t.kcal - 25) / 1100).toBeLessThanOrEqual(a.weightKg * 0.01 + 0.005);
        expect((m - kcal) / 1100).toBeLessThanOrEqual(a.weightKg * 0.01 + 0.005);
        expect(plan.weeklyChangeKg).toBeLessThanOrEqual(0.02);
      }
      if (a.goal === 'gain') {
        expect(kcal).toBeGreaterThanOrEqual(m);
        expect(t.kcal).toBeGreaterThanOrEqual(m - 25);
        expect(plan.weeklyChangeKg).toBeGreaterThanOrEqual(-0.02);
      }
      if (a.goal === 'maintain') expect(plan.weeklyChangeKg).toBe(0);
    });
  });

  test('el día de descanso tampoco queda bajo el mínimo de calorías', async () => {
    await forAll(
      (a, plan) => {
        const floor = FLOOR[a.sex];
        expect(
          plan.targets.rest.kcal,
          `${a.goal} ${a.sex} ${a.age} años ${a.heightCm} cm ${a.weightKg} kg, ${a.trainingDays} días`,
        ).toBeGreaterThanOrEqual(floor);
      },
      (a) => a.dayPattern === 'training-more',
    );
  });

  test('proteína entre 1.0 y 2.6 g/kg, ≤ 40 % en la meta normal; cetogénica ≤ 50 g de carbohidrato', async () => {
    await forAll((a, plan) => {
      const reference = Math.min(a.weightKg, 30 * (a.heightCm / 100) ** 2);
      for (const t of days(plan)) {
        expect(t.proteinG).toBeGreaterThanOrEqual(reference - 2.5);
        expect(t.proteinG).toBeLessThanOrEqual(2.6 * reference + 2.5);
        if (a.method === 'keto') expect(t.carbsG).toBeLessThanOrEqual(50);
      }
      const t = plan.targets.default;
      expect(t.proteinG * 4).toBeLessThanOrEqual(0.4 * t.kcal + 10);
    });
  });

  test('la proteína tampoco pasa del 40 % de las kcal el día de descanso', async () => {
    await forAll(
      (a, plan) => {
        const t = plan.targets.rest;
        expect(t.proteinG * 4, `${a.goal}: ${t.proteinG} g de ${t.kcal} kcal`).toBeLessThanOrEqual(0.4 * t.kcal + 10);
      },
      (a) => a.dayPattern === 'training-more',
    );
  });

  test('ritmo rápido ≥ normal ≥ lento, en déficit y en superávit', async () => {
    await forAll(
      (a, plan) => {
        const m = plan.energy.maintenance;
        const [slow, normal, fast] = PACES.map((pace) => Math.abs(caloriesFor({ ...a, pace }, m).kcal - m));
        expect(normal).toBeGreaterThanOrEqual(slow);
        expect(fast).toBeGreaterThanOrEqual(normal);
      },
      (a) => a.goal === 'lose' || a.goal === 'gain',
    );
  });

  test('el gasto no baja con más actividad, peso o estatura, ni sube con la edad', async () => {
    const order = {
      job: ['sitting', 'standing', 'moving', 'heavy'],
      steps: ['under-5k', 'unknown', '5-8k', '8-12k', 'over-12k'],
      cardio: ['none', 'light', 'medium', 'high', 'extreme'],
      trainingDays: [0, 1, 2, 3, 4, 5, 6, 7],
      trainingMinutes: [0, 30, 45, 60, 75, 90, 120],
    } as const;
    await fc.assert(
      fc.asyncProperty(profile, async (p) => {
        const a = { ...p, knownMaintenance: null };
        const spend = (over: Partial<NutriAnswers>) => energyOf({ ...a, ...over }).maintenance;
        const base = spend({});
        for (const [key, values] of Object.entries(order)) {
          const next = values[(values as readonly unknown[]).indexOf(a[key as keyof typeof order]) + 1];
          if (next !== undefined) expect(spend({ [key]: next })).toBeGreaterThanOrEqual(base);
        }
        expect(spend({ weightKg: a.weightKg + 5 })).toBeGreaterThanOrEqual(base);
        expect(spend({ heightCm: a.heightCm + 5 })).toBeGreaterThanOrEqual(base);
        expect(spend({ age: a.age + 5 })).toBeLessThanOrEqual(base);
        expect(formulaMaintenance(a, 2)).toBeGreaterThanOrEqual(formulaMaintenance(a, 1.4));
      }),
      RUNS,
    );
  });

  test('con más comida al entrenar la semana suma lo mismo', async () => {
    await forAll(
      (a, plan) => {
        const { default: base, training, rest } = plan.targets;
        const week = (training.kcal * a.trainingDays + rest.kcal * (7 - a.trainingDays)) / 7;
        expect(Math.abs(week - base.kcal)).toBeLessThanOrEqual(25);
        expect(rest.kcal).toBeLessThanOrEqual(base.kcal);
        expect(training.kcal).toBeGreaterThanOrEqual(base.kcal);
        expect(training.proteinG).toBe(base.proteinG);
        expect(rest.fatG).toBe(base.fatG);
      },
      (a) => a.dayPattern === 'training-more',
    );
  });

  test('las partes de cada macro suman 1 y el horario restringido da 3 o 4 comidas', async () => {
    await forAll((a) => {
      const slots = slotsFor(a);
      for (const key of ['protein', 'carbs', 'fat'] as const) {
        expect(slots.reduce((sum, s) => sum + s[key], 0)).toBeCloseTo(1, 9);
        for (const s of slots) expect(s[key]).toBeGreaterThan(0);
      }
      expect(new Set(slots.map((s) => s.id)).size).toBe(slots.length);
      if (a.method === 'time-restricted') {
        expect(slots.length).toBe(a.meals === 3 ? 3 : 4);
        const ids = slots.map((s) => s.id);
        expect(ids.includes('desayuno') && ids.includes('cena')).toBe(false);
      } else {
        expect(slots.length).toBe(a.meals);
      }
    });
  });

  test('safePace nunca da un ritmo bloqueado', async () => {
    await forAll((a) => expect(paceBlock(a, safePace(a))).toBeNull());
  });

  test('la fecha de la meta solo aparece si el ritmo va hacia ella', async () => {
    await forAll(
      (a, plan) => {
        const diff = a.goalWeightKg! - a.weightKg;
        const exact = (diff / plan.weeklyChangeKg) * 7;
        if (plan.weeklyChangeKg * diff <= 0 || exact > 728) {
          expect(plan.goalDate).toBeNull();
          return;
        }
        const got = (Date.parse(plan.goalDate!) - Date.parse(TODAY)) / 86_400_000;
        expect(Math.abs(got - exact)).toBeLessThanOrEqual(1);
      },
      (a) => a.goalWeightKg !== null,
    );
  });

  test('startError rechaza lo que no se debe planear', () => {
    expect(startError(person({ age: 17 }))).toBe('under_age');
    // 56 kg con 1.75 m: IMC 18.3
    expect(startError(person({ heightCm: 175, weightKg: 56, goal: 'lose' }))).toBe('underweight');
    expect(startError(person({ heightCm: 175, weightKg: 56, goal: 'recomp' }))).toBe('underweight');
    expect(startError(person({ goal: 'lose', goalWeightKg: 80 }))).toBe('goal_mismatch');
    expect(startError(person({ goal: 'gain', goalWeightKg: 79 }))).toBe('goal_mismatch');
    expect(startError(person({ goal: 'lose', goalWeightKg: 59 }))).toBe('goal_too_low'); // IMC 18.2
    expect(startError(person({ method: 'keto', diet: 'vegan' }))).toBe('method_blocked');
    expect(startError(person({ method: 'keto', diet: 'vegetarian' }))).toBe('method_blocked');
    expect(startError(person({ method: 'low-carb', diet: 'vegan' }))).toBe('method_blocked');
    for (const method of ['keto', 'low-carb', 'time-restricted'] as const) {
      expect(startError(person({ method, gentle: true }))).toBe('method_blocked');
    }
    expect(() => buildNutriPlan(person({ age: 17 }), { today: TODAY })).toThrow('under_age');
  });
});

// ---------------------------------------------------------- Gasto medido

/** Generador con semilla (mulberry32) para que la simulación sea repetible. */
function random(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Persona virtual; la ventana empieza el 1 de octubre. */
function simulate(seed: number, length: number, M: number, meanIntake: number, share = 1) {
  const next = random(seed);
  const gauss = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  const noise = 0.4 + 0.2 * next();
  let kg = 60 + 40 * next();
  const intake = [];
  const weights = [];
  for (let d = 0; d < length; d++) {
    const date = addDays('2026-10-01', d);
    weights.push({ logDate: date, weightKg: kg + noise * gauss() });
    const kcal = meanIntake + 200 * gauss();
    intake.push({ date, kcal: kcal * share, proteinG: 120 });
    kg += (kcal - M) / 7700;
  }
  return { intake, weights, from: '2026-10-01', to: addDays('2026-10-01', length - 1), targetKcal: 2000 * share };
}

describe('gasto medido', () => {
  const people = Array.from({ length: 1000 }, (_, i) => {
    const M = 1900 + (i % 12) * 100;
    return { seed: i + 1, M, intake: M - 500 + (i % 7) * 120 };
  });

  test('con 28 días se equivoca menos que con 14 y ±2 errorKcal cubre ≥ 90 %', () => {
    const run = (length: number) => {
      let error = 0;
      let inside = 0;
      for (const p of people) {
        const got = measureMaintenance(simulate(p.seed, length, p.M, p.intake))!;
        error += Math.abs(got.maintenance - p.M);
        if (Math.abs(got.maintenance - p.M) <= 2 * got.errorKcal) inside += 1;
      }
      return { error: error / people.length, coverage: inside / people.length };
    };
    const [two, four] = [run(14), run(28)];
    expect(four.error).toBeLessThan(two.error);
    expect(two.coverage).toBeGreaterThanOrEqual(0.9);
    expect(four.coverage).toBeGreaterThanOrEqual(0.9);
  });

  test('cuando la ecuación falla por 300 kcal o más, el dato medido acerca', () => {
    const a = person(); // ecuación: 2730
    for (const off of [-500, -300, 300, 500]) {
      const M = 2730 + off;
      let error = 0;
      for (let seed = 1; seed <= 300; seed++) {
        const measured = measureMaintenance(simulate(seed, 28, M, M - 300))!;
        error += Math.abs(energyOf(a, measured).maintenance - M);
      }
      expect(error / 300).toBeLessThan(Math.abs(off) * 0.7);
    }
  });

  test('registrar siempre 20 % de menos deja la meta en «calorías registradas»', () => {
    // Pesos sin ruido; come 2500 (su gasto) y anota 2000 cada día.
    const length = 28;
    const list = Array.from({ length }, (_, d) => addDays('2026-10-01', d));
    const got = measureMaintenance({
      intake: list.map((date) => ({ date, kcal: 2000, proteinG: 100 })),
      weights: list.map((logDate) => ({ logDate, weightKg: 80 })),
      from: list[0],
      to: list[length - 1],
      targetKcal: 2000,
    });
    expect(got?.maintenance).toBe(2000);
  });

  test('sin datos suficientes no inventa nada', () => {
    const full = simulate(1, 28, 2500, 2200);
    expect(measureMaintenance(full)).not.toBeNull();
    expect(measureMaintenance(simulate(1, 13, 2500, 2200))).toBeNull();
    // 9 días con registro
    expect(measureMaintenance({ ...simulate(1, 14, 2500, 2200), intake: full.intake.slice(0, 9) })).toBeNull();
    // menos de la mitad de los días
    expect(measureMaintenance({ ...full, intake: full.intake.slice(0, 13) })).toBeNull();
    // días a medias: menos del 60 % de la meta
    expect(measureMaintenance({ ...full, intake: full.intake.map((d) => ({ ...d, kcal: 1100 })) })).toBeNull();
    // 5 pesajes
    expect(measureMaintenance({ ...full, weights: full.weights.filter((_w, i) => i % 6 === 0) })).toBeNull();
    // 9 pesajes en 9 días seguidos
    expect(measureMaintenance({ ...full, weights: full.weights.slice(0, 9) })).toBeNull();
  });
});

// ------------------------------------------------------------ shiftTargets

describe('mover las metas', () => {
  test('mueve justo lo pedido sin tocar la proteína', async () => {
    let exact = 0;
    await fc.assert(
      fc.asyncProperty(profile, fc.integer({ min: -30, max: 30 }), async (a, step) => {
        const delta = step * 10;
        const before = buildNutriPlan(a, { today: TODAY }).targets;
        const after = shiftTargets(before, delta, a.method);
        for (const key of ['default', 'training', 'rest'] as const) {
          const [from, to] = [before[key], after[key]];
          expect(to.proteinG).toBe(from.proteinG);
          expect(to.kcal).toBe(to.proteinG * 4 + to.carbsG * 4 + to.fatG * 9);
          expect(to.carbsG).toBeGreaterThanOrEqual(0);
          expect(to.fatG).toBeGreaterThanOrEqual(Math.min(40, from.fatG));
          // Solo puede quedarse corto si ya no hay de dónde quitar.
          const stuck = delta < 0 && to.carbsG <= 20 && to.fatG <= Math.max(40, Math.min(40, from.fatG));
          if (!stuck) {
            exact += 1;
            expect(Math.abs(to.kcal - from.kcal - delta)).toBeLessThanOrEqual(5);
          }
        }
      }),
      RUNS,
    );
    expect(exact).toBeGreaterThan(1000);
  });

  test('−200 repetido en cetogénica no da negativos ni baja la grasa de 40 g', () => {
    let targets = targetsFor(person({ sex: 'female', method: 'keto', weightKg: 60, heightCm: 165 }), 1600);
    for (let i = 0; i < 8; i++) {
      targets = shiftTargets(targets, -200, 'keto');
      expect(targets.default.carbsG).toBeGreaterThanOrEqual(20);
      expect(targets.default.fatG).toBeGreaterThanOrEqual(40);
    }
  });

  test('subir 200 kcal en cetogénica no la saca de los 50 g de carbohidrato', () => {
    // 80 kg, 2400 kcal: 40 g de carbohidrato de partida.
    const targets = targetsFor(person({ method: 'keto' }), 2400);
    expect(targets.default.carbsG).toBe(40);
    expect(shiftTargets(targets, 200, 'keto').default.carbsG).toBeLessThanOrEqual(50);
  });
});
