/** Mucho cardio, alergia grave y relación con la comida (docs/superpowers/specs/2026-12-31-avisos-informe-design.md). */
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { goalAdvice } from '../lib/nutriplan/body';
import { asksSevere, fromAnswers, stepsFor, toAnswers, type Draft } from '../lib/nutriplan/draft';
import { activityOf, energyOf } from '../lib/nutriplan/energy';
import { buildNutriPlan, caloriesFor, paceBlock, startError } from '../lib/nutriplan/plan';
import { SCOFF, SCOFF_CUT } from '../lib/nutriplan/safety';
import type { NutriAnswers } from '../lib/nutriplan/types';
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
    expect(toAnswers({ ...severe, noMenu: false })).not.toHaveProperty('noMenu');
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
