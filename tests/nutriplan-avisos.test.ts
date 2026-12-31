/** Mucho cardio, alergia grave y relación con la comida (docs/superpowers/specs/2026-12-31-avisos-informe-design.md). */
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { goalAdvice } from '../lib/nutriplan/body';
import { factsOf } from '../lib/ai/facts';
import { applyCase } from '../lib/ai/understood';
import { asksSevere, fromAnswers, newQuestions, softened, stepsFor, toAnswers, type Draft } from '../lib/nutriplan/draft';
import { activityOf, energyOf } from '../lib/nutriplan/energy';
import { buildNutriPlan, caloriesFor, paceBlock, startError } from '../lib/nutriplan/plan';
import { applyNutriSuggestions } from '../lib/nutriplan/apply';
import { startState } from '../lib/nutriplan/plan';
import { POOL } from '../lib/nutriplan/pool';
import { reviewNutrition, type NutriReviewData } from '../lib/nutriplan/review';
import { SCOFF, SCOFF_CUT } from '../lib/nutriplan/safety';
import type { NutriPlanView } from '../lib/nutriplan/store';
import type { NutriAnswers, Obstacle } from '../lib/nutriplan/types';
import { addDays } from '../lib/stats/calendar';
import { nutriAnswersSchema } from '../lib/validation/nutriplan';
import { TODAY, person, profile, RUNS, allTexts } from './nutriplan-profiles';

const base: Draft = { goal: 'lose', sex: 'male', ageText: '30', heightText: '175', weightText: '85', trainingDays: 4 };
const ids = (draft: Draft) => stepsFor(draft).map((s) => s.id);

describe('más de 10 horas de cardio', () => {
  test('no hay plan para bajar, y recomponer va sin recorte', () => {
    const a = person({ goal: 'lose', cardio: 'extreme', weightKg: 85 });
    expect(startError(a)).toBe('much_cardio');
    expect(startError({ ...a, cardio: 'high' })).toBeNull();
    const recomp: NutriAnswers = { ...a, goal: 'recomp' };
    expect(startError(recomp)).toBeNull();
    expect(caloriesFor(recomp, 3000, 'formula').kcal).toBe(3000);
    const plan = buildNutriPlan(recomp, { today: TODAY });
    expect(plan.weeklyChangeKg).toBe(0);
    expect(allTexts(plan).join(' ')).toContain('con tanto cardio no conviene recortar');
    // Con el mismo cuerpo y menos cardio, sí hay recorte.
    expect(caloriesFor({ ...recomp, cardio: 'high' }, 3000).kcal).toBeLessThan(3000);
  });

  test('desde 5 horas no hay ritmo rápido', () => {
    const pace = (cardio: NutriAnswers['cardio']) => paceBlock(person({ goal: 'lose', weightKg: 95, cardio }), 'fast');
    expect(pace('medium')).toBeNull();
    expect(pace('high')).toMatch(/5 horas de cardio/);
    expect(pace('extreme')).toMatch(/5 horas de cardio/);
    expect(paceBlock(person({ goal: 'lose', weightKg: 95, cardio: 'high' }), 'normal')).toBeNull();
  });

  test('suma más gasto que 5 a 10, y no se le aconseja bajar', () => {
    const pal = (cardio: NutriAnswers['cardio']) => activityOf(person({ cardio })).pal;
    expect(pal('extreme') - pal('high')).toBeCloseTo(0.14, 6);
    expect(energyOf(person({ cardio: 'extreme' })).maintenance).toBeGreaterThan(energyOf(person({ cardio: 'high' })).maintenance);
    const heavy = { goal: 'gain', experience: 'mid', bodyFat: 'high', weightKg: 100 } as const;
    expect(goalAdvice(person({ ...heavy, cardio: 'high' }))).toMatchObject({ goal: 'lose' });
    expect(goalAdvice(person({ ...heavy, cardio: 'extreme' }))).toBeNull();
  });

  test('en miles de perfiles, nunca hay recorte', async () => {
    await fc.assert(
      fc.property(profile, (p) => {
        const a: NutriAnswers = { ...p, cardio: 'extreme', knownMaintenance: null };
        if (a.goal === 'lose') return void expect(startError(a)).not.toBeNull();
        fc.pre(startError(a) === null);
        const plan = buildNutriPlan(a, { today: TODAY });
        expect(plan.targets.default.kcal).toBeGreaterThanOrEqual(plan.energy.maintenance - 25);
      }),
      RUNS,
    );
  });
});

describe('alergia grave', () => {
  test('solo se pregunta con una alergia; la lactosa sola no cuenta', () => {
    expect(asksSevere([])).toBe(false);
    expect(asksSevere(undefined)).toBe(false);
    expect(asksSevere(['lactose'])).toBe(false);
    expect(asksSevere(['lactose', 'peanut'])).toBe(true);
  });

  test('sin menú: no se preguntan gustos, cocina ni presupuesto, y se guarda solo el efecto', () => {
    const severe: Draft = { ...base, allergens: ['peanut'], noMenu: true };
    for (const step of ['foods', 'cooking', 'budget'] as const) {
      expect(ids(severe)).not.toContain(step);
      expect(ids({ ...severe, noMenu: false })).toContain(step);
    }
    const answers = toAnswers(severe);
    expect(answers.noMenu).toBe(true);
    expect(nutriAnswersSchema.safeParse(answers).success).toBe(true);
    expect(toAnswers(fromAnswers(answers)).noMenu).toBe(true);
    // Si quita la alergia, vuelve el menú.
    expect(toAnswers({ ...severe, allergens: ['lactose'] })).not.toHaveProperty('noMenu');
    // El «No» también se guarda: así no se le vuelve a avisar.
    expect(toAnswers({ ...severe, noMenu: false }).noMenu).toBe(false);
    expect(toAnswers({ ...severe, noMenu: undefined })).not.toHaveProperty('noMenu');
    const texts = allTexts(buildNutriPlan(answers, { today: TODAY })).join(' ');
    expect(texts).toContain('Tu plan va sin menú');
    expect(texts).not.toContain('Quité del menú');
  });
});

describe('relación con la comida', () => {
  test('nada malo o nunca: sigue igual', () => {
    for (const counting of ['no', 'never'] as const) {
      expect(toAnswers({ ...base, counting })).toMatchObject({ tracking: 'macros', gentle: false, goal: 'lose' });
      expect(ids({ ...base, counting })).toContain('tracking');
    }
  });

  test('con culpa a veces: porciones y calma, y puede bajar despacio', () => {
    const a = toAnswers({ ...base, counting: 'sometimes', pace: 'fast', knownText: '2500', tracking: 'macros' });
    expect(a).toMatchObject({ tracking: 'portions', gentle: true, goal: 'lose', knownMaintenance: null });
    expect(paceBlock(a, 'fast')).not.toBeNull();
    expect(ids({ ...base, counting: 'sometimes' })).not.toContain('tracking');
    expect(ids({ ...base, counting: 'sometimes' })).not.toContain('known');
  });

  test('si prefiere no decirlo, no se recorta ni se le aconseja bajar', () => {
    for (const goal of ['lose', 'recomp'] as const) {
      expect(toAnswers({ ...base, goal, counting: 'private' })).toMatchObject({ goal: 'maintain', tracking: 'portions', gentle: true });
    }
    expect(ids({ ...base, goal: 'gain', bodyFat: 'high', experience: 'mid', counting: 'private' })).not.toContain('goal-advice');
    expect(toAnswers({ ...base, goal: 'gain', counting: 'private' }).goal).toBe('gain');
  });

  test('lo que siente no viaja', () => {
    for (const counting of ['sometimes', 'private'] as const) {
      const sent = JSON.stringify(toAnswers({ ...base, counting }));
      expect(sent).not.toMatch(/counting|sometimes|private|scoff/i);
    }
  });

  test('las cinco preguntas van tal cual', () => {
    expect(SCOFF).toEqual([
      '¿Usted se provoca el vómito porque se siente lleno(a)?',
      '¿Le preocupa que haya perdido el control sobre la cantidad de comida que ingiere?',
      '¿Cree que está gordo(a) aunque los demás digan que está demasiado delgado(a)?',
      '¿Ha perdido recientemente más de 7 kg en un periodo de 3 meses?',
      '¿Usted diría que la comida domina su vida?',
    ]);
    expect(SCOFF_CUT).toBe(2);
  });
});

/** Cinco semanas de plan, anotando solo una parte de lo que come y sin que cambie su peso. */
function underlogged(a: NutriAnswers, share: number, gainPerWeek = 0): NutriReviewData {
  const plan = buildNutriPlan(a, { today: TODAY });
  const start = addDays(TODAY, -35);
  const days = Array.from({ length: 28 }, (_, i) => i + 1);
  return {
    week: 5, today: TODAY, startedOn: start, answers: a, state: startState(plan, start), targets: plan.targets,
    intake: days.map((i) => ({ date: addDays(TODAY, -i), kcal: plan.targets.default.kcal * share, proteinG: 60 })),
    weights: [0, ...days].map((i) => ({ logDate: addDays(TODAY, -i), weightKg: a.weightKg - (gainPerWeek * i) / 7 })),
    current: { adherence: 'most', hunger: 'ok', energy: 'good', strength: 'same', obstacle: 'none', waterShift: false, signs: [] },
    previous: null, lastOn: addDays(TODAY, -7),
  };
}
const cutsIn = (data: NutriReviewData) =>
  reviewNutrition(data).filter((s) => 'toKcal' in s && s.toKcal < data.targets.default.kcal);

describe('lo que pasa después de empezar', () => {
  const base85 = { heightCm: 175, weightKg: 85, trainingDays: 4, trainingMinutes: 60 } as const;

  test('anotar de menos nunca acaba en un recorte para quien no debe recortar', () => {
    for (const goal of ['maintain', 'recomp', 'gain'] as const) {
      const a = person({ ...base85, goal, cardio: 'extreme' });
      let data = underlogged(a, 0.75);
      const from = data.targets.default.kcal;
      for (let i = 0; i < 6; i += 1) {
        expect(cutsIn(data)).toEqual([]);
        const list = reviewNutrition(data);
        data = { ...data, ...applyNutriSuggestions(data, list, list.map((s) => s.id)) };
      }
      expect(data.targets.default.kcal).toBeGreaterThanOrEqual(from);
    }
    // El mismo registro, con menos cardio, sí lo propone: la prueba no pasa en vacío.
    expect(cutsIn(underlogged(person({ ...base85, goal: 'maintain', cardio: 'high' }), 0.75))).toHaveLength(1);
  });

  test('a quien prefirió no decirlo tampoco, aunque suba de peso', () => {
    const a = toAnswers({ ...base, counting: 'private', trainingMinutes: 60 });
    expect(a.noCut).toBe(true);
    expect(cutsIn(underlogged(a, 1, 0.3))).toEqual([]);
    expect(cutsIn(underlogged({ ...a, noCut: false }, 1, 0.3))).toHaveLength(1);
    // Al rehacer se vuelve a preguntar.
    expect(fromAnswers(a)).not.toHaveProperty('noCut');
  });

  test('el descanso termina, y al llegar a su peso meta se mantiene', () => {
    const recomp = underlogged(person({ ...base85, goal: 'recomp', cardio: 'extreme' }), 1);
    const low = { ...recomp.targets, default: { ...recomp.targets.default, kcal: recomp.targets.default.kcal - 100 } };
    const resting = { ...recomp, state: { ...recomp.state, break: { until: TODAY, resume: low } } };
    expect(reviewNutrition(resting).map((s) => s.kind)).toContain('resume');
    const there = underlogged(person({ ...base85, goal: 'gain', goalWeightKg: 85.1, cardio: 'extreme' }), 1);
    const found = reviewNutrition(there).find((s) => s.kind === 'maintain')!;
    expect('toKcal' in found && found.toKcal).toBe(there.state.maintenance);
  });

  test('con porciones no se le habla en gramos', () => {
    const a = person({ ...base85, goal: 'maintain', tracking: 'portions' });
    expect(reviewNutrition(underlogged(a, 1)).map((s) => s.id)).not.toContain('protein');
    expect(reviewNutrition(underlogged({ ...a, tracking: 'macros' }, 1)).map((s) => s.id)).toContain('protein');
  });
});

describe('sin menú no se nombra ningún alimento', () => {
  const OBSTACLES: Obstacle[] = ['hunger', 'cravings', 'weekends', 'time', 'eating-out', 'protein', 'money'];
  const FOODS = /huevo|at[uú]n|sardina|yogur|leche|queso|frijol|lenteja|soya|tofu|pescado|tilapia|pollo|carne|cerdo|arroz|avena|cacahuate|nuez|almendra|fruta|verdura|caldo/i;

  test('ni en los consejos del plan ni en los de la revisión', () => {
    expect(POOL.length).toBeGreaterThan(50);
    for (const tracking of ['macros', 'portions'] as const) {
      for (const obstacle of OBSTACLES) {
        const a = person({ noMenu: true, allergens: ['egg', 'fish', 'milk'], obstacles: [obstacle], eatingOut: 'often', tracking });
        const tips = buildNutriPlan(a, { today: TODAY }).tips.map((t) => `${t.title} ${t.text}`).join(' ');
        expect(tips).not.toMatch(FOODS);
        const data = underlogged(a, 1);
        const list = reviewNutrition({ ...data, current: { ...data.current, obstacle } });
        expect(list.map((s) => `${s.title} ${s.reason.text}`).join(' ')).not.toMatch(FOODS);
      }
    }
  });

  test('ni en el porqué de la dieta vegana; con alergia a la soya, no se le manda a comerla', () => {
    const text = (over: Partial<NutriAnswers>) =>
      buildNutriPlan(person({ diet: 'vegan', trainingDays: 4, trainingMinutes: 60, ...over }), { today: TODAY }).reasons.map((r) => r.text).join(' ');
    expect(text({})).toContain('Combina soya, frijol');
    expect(text({ allergens: ['soy'] })).toContain('Combina frijol, lenteja y garbanzo');
    expect(text({ allergens: ['soy'], noMenu: true })).toContain('las fuentes de proteína que ya sabes seguras');
  });

  test('la IA lo sabe, sin saber por qué', () => {
    const answers = toAnswers({ ...base, allergens: ['peanut'], noMenu: true });
    const plan = { answers, targets: buildNutriPlan(answers, { today: TODAY }).targets } as NutriPlanView;
    const facts = factsOf(plan, null).join(' ');
    expect(facts).toContain('va sin menú');
    expect(facts).not.toMatch(/alergi|cacahuate|reacci/i);
  });

  test('con otra alergia, el «No» de antes ya no vale; el «Sí», sí', () => {
    const more = { field: 'allergens', step: 'allergens', label: '', said: '', value: ['peanut'], always: true };
    expect(applyCase<Draft>({ allergens: ['egg'], noMenu: false }, [more])).not.toHaveProperty('noMenu');
    expect(applyCase<Draft>({ allergens: ['egg'], noMenu: true }, [more]).noMenu).toBe(true);
    expect(applyCase<Draft>({ allergens: ['peanut'], noMenu: false }, [more]).noMenu).toBe(false);
  });
});

const LOW_LOG = { maintenance: 0, errorKcal: 60, meanKcal: 1500, weeklyChangeKg: 0, days: 28, loggedDays: 26, weighIns: 20 };

describe('planes que ya estaban', () => {
  test('se les quita el recorte y los números', async () => {
    await fc.assert(
      fc.property(profile, (a) => {
        const soft = softened(a);
        if (!soft) return;
        expect(startError(soft)).toBeNull();
        expect(nutriAnswersSchema.safeParse(soft).success).toBe(true);
        // Aunque haya anotado la mitad de lo que come, no baja de lo que gasta según la ecuación.
        const { formula } = energyOf(soft);
        const low = { ...LOW_LOG, maintenance: Math.round(formula * 0.65) };
        const plan = buildNutriPlan(soft, { today: TODAY, measured: low });
        expect(plan.targets.default.kcal).toBeGreaterThanOrEqual(formula - 25);
        expect(soft).toMatchObject({ tracking: 'portions', gentle: true, noCut: true });
        expect(soft.goal).toBe(a.goal === 'gain' ? 'gain' : 'maintain');
        // Ya no hay nada más que quitar.
        expect(softened(soft)).toBeNull();
      }),
      RUNS,
    );
  });

  test('se les avisa de la pregunta nueva, una sola vez contestada', () => {
    const old = '2026-12-20';
    const asked = (over: Partial<NutriAnswers>, on = old) => newQuestions(person(over), on);
    expect(asked({ allergens: ['egg'] })).toEqual(['allergy']);
    expect(asked({ allergens: ['egg'], noMenu: false })).toEqual([]);
    expect(asked({ allergens: ['lactose'] })).toEqual([]);
    expect(asked({ goal: 'lose', cardio: 'high' })).toEqual(['cardio']);
    expect(asked({ goal: 'gain', cardio: 'high' })).toEqual([]);
    expect(asked({ goal: 'lose', cardio: 'high' }, '2027-01-05')).toEqual([]);
    expect(asked({ goal: 'lose', cardio: 'medium' })).toEqual([]);
    // Una no tapa a la otra.
    expect(asked({ goal: 'lose', cardio: 'high', allergens: ['egg'] })).toEqual(['allergy', 'cardio']);
  });
});
