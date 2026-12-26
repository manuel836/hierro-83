import { describe, expect, test } from 'vitest';
import type { Understood } from '../lib/ai/understood';
import {
  fromAnswers,
  missingSteps,
  recoveryOf,
  stepsFor,
  toAnswers,
  type Draft,
} from '../lib/planner/draft';
import { focusFor } from '../lib/planner/focus';
import { mergedWithOld, STEP_ASKS, tellDraft, weekdaysFor } from '../lib/planner/told';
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
    expect(toAnswers(fromAnswers(answers, '2026-12-26')).powerlifting).toEqual(answers.powerlifting);
  });

  test('la competencia de antes se conserva solo si todavía da tiempo de prepararla', () => {
    const before = toAnswers({
      goal: 'powerlifting',
      maxes: { squat: '160', 'bench-press': '120', deadlift: '170' },
      meetDate: '2027-03-14',
    });
    const inherits = (today: string) => toAnswers(fromAnswers(before, today)).powerlifting!.meetDate;
    expect(inherits('2026-12-26')).toBe('2027-03-14');
    expect(inherits('2027-02-28')).toBe('2027-03-14');
    expect(inherits('2027-03-01')).toBeNull();
    expect(inherits('2027-04-01')).toBeNull();
  });
});

describe('lo que falta preguntar', () => {
  const full: Draft = {
    goal: 'hypertrophy', experience: 'early', daysPerWeek: 4, minutes: 60, equipment: 'gym', soreAreas: [], age: '18-39',
  };

  test('sin nada, lo indispensable y nada más; con todo, nada', () => {
    expect(missingSteps({})).toEqual(['goal', 'experience', 'days', 'minutes', 'equipment', 'sore', 'age']);
    expect(missingSteps(full)).toEqual([]);
    // «Ninguna molestia» ya es una respuesta.
    expect(missingSteps({ ...full, soreAreas: undefined })).toEqual(['sore']);
  });

  test('quien ya hizo una rutina no contesta nada de nuevo', () => {
    expect(missingSteps(fromAnswers(toAnswers(full), '2026-12-26'))).toEqual([]);
  });

  test('powerlifting pide sus máximos y barra', () => {
    const lifts: Draft = { ...full, goal: 'powerlifting', equipment: 'dumbbells' };
    expect(missingSteps(lifts)).toEqual(['maxes', 'equipment']);
    const maxes = { squat: '100', 'bench-press': '80', deadlift: '120' };
    expect(missingSteps({ ...lifts, equipment: 'gym', maxes })).toEqual([]);
    expect(missingSteps({ ...lifts, equipment: 'gym', maxes: { ...maxes, squat: '1000' } })).toEqual(['maxes']);
  });

  test('si repartió sus días, hay que saber cuáles son', () => {
    const shared: Draft = { ...full, dayFocus: [{ day: 0, groups: ['pecho'] }] };
    expect(missingSteps(shared)).toEqual(['weekdays']);
    expect(missingSteps({ ...shared, weekdays: [0, 1, 3, 4] })).toEqual([]);
    // Son cuatro, pero falta justo el que repartió.
    expect(missingSteps({ ...shared, weekdays: [1, 2, 3, 4] })).toEqual(['weekdays']);
    // Días a medias también se terminan de elegir; «cambian cada semana» es respuesta.
    expect(missingSteps({ ...full, weekdays: [0, 1] })).toEqual(['weekdays']);
    expect(missingSteps({ ...full, weekdays: [] })).toEqual([]);
  });

  test('todo lo que puede faltar tiene cómo pedirse', () => {
    const all = new Set([
      ...missingSteps({ dayFocus: [{ day: 0, groups: ['pecho'] }] }),
      ...missingSteps({ goal: 'powerlifting' }),
    ]);
    for (const id of all) expect(STEP_ASKS[id], id).toBeTruthy();
  });
});

describe('de lo que contó al borrador', () => {
  const said = (field: string, value: unknown): Understood => ({ field, step: field, label: '', said: '', value, always: false });
  const chest = { day: 0, groups: ['pecho' as const] };
  const legs = { day: 6, groups: ['isquiotibiales' as const] };

  test('qué toca cada día llega a la rutina, y sobrevive al guardarse', () => {
    const draft = tellDraft({}, [said('daysPerWeek', 3), said('weekdays', [0, 2, 6]), said('dayFocus', [legs, chest])]);
    const answers = toAnswers(draft);
    expect(answers.dayFocus).toEqual([chest, legs]);
    expect(plannerAnswersSchema.parse(answers).dayFocus).toEqual([chest, legs]);
    expect(toAnswers(fromAnswers(answers, '2026-12-26')).dayFocus).toEqual([chest, legs]);
  });

  test('un músculo repetido cuenta una vez, y los días van en orden', () => {
    const focus = focusFor([legs, { day: 0, groups: ['pecho', 'pecho', 'tríceps'] }], [6, 0]);
    expect(focus).toEqual([{ day: 0, groups: ['pecho', 'tríceps'] }, legs]);
  });

  test('sin días fijos, o en uno que no entrena, no se manda nada a medias', () => {
    expect(toAnswers({ daysPerWeek: 3, dayFocus: [chest] })).not.toHaveProperty('dayFocus');
    expect(toAnswers({ daysPerWeek: 3, weekdays: [0, 2], dayFocus: [chest] })).not.toHaveProperty('dayFocus');
    expect(toAnswers({ daysPerWeek: 2, weekdays: [1, 3], dayFocus: [chest] })).not.toHaveProperty('dayFocus');
    const bad = { ...toAnswers({ daysPerWeek: 2, weekdays: [1, 3] }), dayFocus: [chest] };
    expect(plannerAnswersSchema.safeParse(bad).success).toBe(false);
    const twice = { ...toAnswers({ daysPerWeek: 2, weekdays: [0, 3] }), dayFocus: [chest, chest] };
    expect(plannerAnswersSchema.safeParse(twice).success).toBe(false);
  });

  test('el reparto de una rutina vieja no manda sobre los días que acaba de decir', () => {
    const old: Draft = { daysPerWeek: 2, weekdays: [0, 6], dayFocus: [chest, legs] };
    const more = tellDraft(old, [said('daysPerWeek', 4)]);
    expect(more).toMatchObject({ weekdays: [0, 6], dayFocus: undefined });
    // Sus dos días quedan puestos y se le preguntan los otros dos.
    expect(missingSteps(more)).toContain('weekdays');
    expect(tellDraft({ ...old, daysPerWeek: 3, weekdays: [0, 2, 6] }, [said('daysPerWeek', 2)]).weekdays).toEqual([]);
    // Si habló de otra cosa, se conserva.
    expect(tellDraft(old, [said('minutes', 60)])).toMatchObject({ weekdays: [0, 6], dayFocus: [chest, legs] });
  });

  test('dijo cuántos días y repartió menos: quedan puestos los que dijo', () => {
    const draft = tellDraft({}, [said('daysPerWeek', 5), said('weekdays', [0, 2, 6]), said('dayFocus', [chest, legs])]);
    expect(draft.weekdays).toEqual([0, 2, 6]);
    expect(missingSteps(draft)).toContain('weekdays');
    const without = tellDraft({ weekdays: [1, 2] }, [said('daysPerWeek', 5), said('dayFocus', [chest, legs])]);
    expect(without.weekdays).toEqual([0, 6]);
  });

  test('un día que repartió no se pierde porque la rutina anterior no lo tenía', () => {
    const old: Draft = { ...{ daysPerWeek: 4 as const }, weekdays: [0, 1, 2, 6] };
    // «Los jueves pecho»: ese día queda puesto y se le preguntan los otros tres.
    const draft = tellDraft(old, [said('dayFocus', [{ day: 3, groups: ['pecho'] }])]);
    expect(draft.weekdays).toEqual([3]);
    expect(missingSteps({ goal: 'hypertrophy', ...draft })).toContain('weekdays');
    // Si los que ya tenía lo incluyen, no hay nada que preguntar.
    const fits = tellDraft(old, [said('dayFocus', [{ day: 2, groups: ['pecho'] }])]);
    expect(fits.weekdays).toEqual([0, 1, 2, 6]);
    expect(missingSteps({ goal: 'hypertrophy', ...fits })).not.toContain('weekdays');
  });

  test('lo que se juntó con lo de antes se enseña', () => {
    const old: Draft = { soreAreas: ['shoulder'] };
    const knee = said('soreAreas', ['knee']);
    const draft = tellDraft(old, [knee]);
    expect(draft.soreAreas).toEqual(['shoulder', 'knee']);
    expect(mergedWithOld(draft, knee)).toBe(true);
    expect(mergedWithOld(tellDraft({}, [knee]), knee)).toBe(false);
    // Un máximo dicho no son los tres.
    const squat = { ...said('squat', '160'), step: 'maxes' };
    expect(mergedWithOld(tellDraft({}, [squat]), squat)).toBe(true);
  });

  test('al elegir cuántos días se conservan los que caben', () => {
    const draft: Draft = { weekdays: [0, 1, 6], dayFocus: [chest, legs] };
    expect(weekdaysFor(draft, 3)).toEqual([0, 1, 6]);
    expect(weekdaysFor(draft, 4)).toEqual([0, 6]);
    expect(weekdaysFor({ weekdays: [0, 1, 6] }, 4)).toEqual([0, 1, 6]);
    expect(weekdaysFor({ weekdays: [0, 1, 6] }, 2)).toEqual([]);
  });

  test('powerlifting sin barra vuelve a preguntar dónde', () => {
    const draft = tellDraft({ equipment: 'dumbbells' }, [said('goal', 'powerlifting')]);
    expect(draft.equipment).toBeUndefined();
  });
});
