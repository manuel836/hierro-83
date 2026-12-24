import { describe, expect, test } from 'vitest';
import { fromAnswers, recoveryOf, stepsFor, toAnswers, type Draft } from '../lib/planner/draft';
import { plannerAnswersSchema } from '../lib/validation/planner';

const ids = (draft: Draft) => stepsFor(draft).map((s) => s.id);

describe('preguntas del cuestionario', () => {
  test('cada objetivo tiene las suyas y termina en la rutina', () => {
    const muscle = ids({ goal: 'hypertrophy' });
    const lifts = ids({ goal: 'powerlifting', focus: 'squat' });
    expect(muscle).toEqual(expect.arrayContaining(['priorities', 'volume', 'split']));
    expect(muscle).not.toContain('maxes');
    expect(lifts).toEqual(expect.arrayContaining(['maxes', 'sticking', 'meet']));
    expect(lifts).not.toContain('priorities');
    expect(muscle.at(-1)).toBe('plan');
    expect(muscle.length).toBeGreaterThanOrEqual(20);
  });

  test('sin levantamiento prioritario no pregunta dónde se atora', () => {
    expect(ids({ goal: 'powerlifting', focus: null })).not.toContain('sticking');
  });

  test('las secciones no se repiten salteadas', () => {
    const sections = stepsFor({ goal: 'hypertrophy' }).map((s) => s.section);
    const changes = sections.filter((s, i) => s !== sections[i - 1]);
    expect(new Set(changes).size).toBe(changes.length);
  });
});

describe('borrador a perfil', () => {
  test('un borrador casi vacío da un perfil válido', () => {
    expect(plannerAnswersSchema.safeParse(toAnswers({ goal: 'hypertrophy' })).success).toBe(true);
  });

  test('al cambiar de objetivo se descarta la metodología del otro', () => {
    expect(toAnswers({ goal: 'powerlifting', method: 'high-volume' }).method).toBe('auto');
    expect(toAnswers({ goal: 'hypertrophy', method: 'undulating' }).method).toBe('auto');
    expect(toAnswers({ goal: 'powerlifting', method: 'block' }).method).toBe('block');
  });

  test('los días fijos solo cuentan si coinciden con la cantidad', () => {
    expect(toAnswers({ daysPerWeek: 3, weekdays: [4, 0, 2] }).weekdays).toEqual([0, 2, 4]);
    expect(toAnswers({ daysPerWeek: 3, weekdays: [0, 2] }).weekdays).toEqual([]);
  });

  test('un favorito que no hay o no quiere deja de ser favorito', () => {
    const answers = toAnswers({ favorites: ['a', 'b', 'c'], excluded: ['a'], unavailable: ['b'] });
    expect(answers.favorites).toEqual(['c']);
  });

  test('sueño y estrés: manda el peor', () => {
    expect(recoveryOf('7-plus', 'low')).toBe('good');
    expect(recoveryOf('7-plus', 'high')).toBe('fair');
    expect(recoveryOf('6-7', 'high')).toBe('poor');
    expect(recoveryOf('less-6', 'low')).toBe('poor');
  });

  test('ida y vuelta conserva el perfil de powerlifting', () => {
    const answers = toAnswers({
      goal: 'powerlifting',
      maxes: { squat: '160', 'bench-press': '120', deadlift: '170' },
      deadliftStyle: 'sumo',
      focus: 'bench-press',
      stickingPoint: 'lockout',
    });
    expect(toAnswers(fromAnswers(answers)).powerlifting).toEqual(answers.powerlifting);
  });
});
