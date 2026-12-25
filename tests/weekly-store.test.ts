/** La revisión única contra una base falsa, con los dos motores de verdad. */
import { describe, expect, test } from 'vitest';
import { getToday } from '../lib/today/store';
import { weekDecideSchema, weekSubmitSchema } from '../lib/validation/weekly';
import type { Half, WeekAnswers, WeekReview } from '../lib/weekly/types';
import { briefWeek, decideWeek, getWeek, submitWeek } from '../lib/weekly/store';
import type { Row } from './fake-db';
import { ago, db, NOW, PLAN, PROGRAM, seed, TODAY, USER, type Setup } from './weekly-seed';

const fine: WeekAnswers = {
  energy: 'good', sleep: 'good', motivation: 'high', stillSore: [], pain: [], timeOk: true,
  adherence: 'most', hunger: 'ok', waterShift: false, signs: [],
};
const tired: WeekAnswers = { ...fine, energy: 'poor', sleep: 'poor' };
const sent = (half: Half | null) => half && { id: half.id, week: half.week };
const submit = (client: ReturnType<typeof db>['client'], view: WeekReview, answers: WeekAnswers) =>
  submitWeek(client, USER, { training: sent(view.training), nutrition: sent(view.nutrition), answers }, NOW);
const idsOf = (view: WeekReview, area: 'training' | 'nutrition') =>
  view.suggestions.filter((one) => one.area === area).map((one) => one.suggestion.id);
const choose = (view: WeekReview, training: string[], nutrition: string[]) => ({
  training: view.training && { ...view.training, accepted: training },
  nutrition: view.nutrition && { ...view.nutrition, accepted: nutrition },
});

describe('preguntar', () => {
  test('juntas, con lo que ya se sabe y sin preguntar la fuerza', async () => {
    const { client } = db(seed({ gain: 5, feedback: [
      { session_id: 'sd3-1', feedback: { pain: { area: 'knee', level: 2 } } },
      { session_id: 'sd3-2', feedback: { pain: { area: 'knee', level: 5 } } },
      { session_id: 'sd2-1', feedback: { pain: { area: 'elbow', level: 9 } } },
    ] }));
    const view = await getWeek(client, USER, NOW);
    expect(view).toMatchObject({
      status: 'questions',
      areas: ['training', 'nutrition'],
      training: { id: PROGRAM, week: 3 },
      nutrition: { id: PLAN, week: 5 },
      reported: [{ area: 'knee', level: 5 }],
      periods: false,
    });
    expect(view.ask).toEqual(['energy', 'sleep', 'motivation', 'sore', 'pain', 'time', 'adherence', 'hunger', 'obstacle', 'scale', 'signs']);
    expect(view.facts.map((f) => f.text)).toEqual([
      'Hiciste 2 de 2 entrenos. Tu fuerza subió en 2 ejercicios.',
      expect.stringMatching(/^7 días anotados: 2,\d+\skcal/),
      '13 pesajes en 2 semanas: tu promedio casi no cambió.',
    ]);
  });

  test('con solo una parte, su mitad', async () => {
    const routineOnly = await getWeek(db(seed({ food: null })).client, USER, NOW);
    expect(routineOnly).toMatchObject({ status: 'questions', areas: ['training'], nutrition: null });
    expect(routineOnly.ask).not.toContain('adherence');
    const foodOnly = await getWeek(db(seed({ weeks: 0, weighs: false })).client, USER, NOW);
    expect(foodOnly).toMatchObject({ status: 'questions', areas: ['nutrition'], training: null });
    expect(foodOnly.ask).toEqual(['energy', 'strength', 'adherence', 'hunger', 'obstacle', 'signs']);
    const nothing = await getWeek(db({}).client, USER, NOW);
    expect(nothing).toMatchObject({ status: 'none', areas: [], next: { routine: false, date: null } });
  });

  test('la de comida espera al entreno y luego sale sola', async () => {
    // La semana 4 de entreno apenas va: a la comida le tocaba hace dos días.
    const waiting = seed({ food: 37 });
    waiting.program_days = waiting.program_days.filter((d) => d.week !== 3 || d.day === 1).concat({ ...waiting.program_days[0], id: 'extra', week: 3, day: 2 });
    waiting.workout_sessions = waiting.workout_sessions.filter((s) => s.id !== 'sd3-2');
    const reviews: Row[] = [1, 2].map((week) => ({ id: `t${week}`, program_id: PROGRAM, week, answers: {}, suggestions: [], accepted: [], decided_at: 'antes' }));
    const { client } = db({ ...waiting, program_reviews: reviews });
    const view = await getWeek(client, USER, NOW);
    expect(view.areas).toEqual(['training']);
    expect(view.status).toBe('done');
    expect(view.next).toEqual({ routine: true, date: ago(-4) });
    const later = await getWeek(client, USER, new Date(`${ago(-4)}T18:00:00Z`));
    expect(later).toMatchObject({ status: 'questions' });
    expect(later.areas).toContain('nutrition');
  });

  test('por porciones no se lee ni una caloría', async () => {
    const { client } = db(seed({ eats: { tracking: 'portions' } }));
    const view = await getWeek(client, USER, NOW);
    const out = await submit(client, view, fine);
    const read = JSON.stringify([view.facts, out.suggestions.map(({ suggestion: s }) => [s.title, s.reason.title, s.reason.text])]);
    expect(read).not.toMatch(/kcal|calor/i);
  });
});

describe('contestar', () => {
  test('en la misma semana no suma series y baja calorías', async () => {
    const { client, tables } = db(seed());
    const view = await getWeek(client, USER, NOW);
    const out = await submit(client, view, fine);
    expect(out.status).toBe('suggestions');
    expect(idsOf(out, 'nutrition')).toContain('calories');
    expect(idsOf(out, 'training')).toContain('keep:hold');
    expect(out.suggestions.filter(({ suggestion: s }) => s.kind === 'sets' && s.delta > 0)).toEqual([]);
    // Sin el plan de comida sí las suma: el árbitro fue quien las quitó.
    const alone = db(seed({ food: null }));
    const only = await submit(alone.client, await getWeek(alone.client, USER, NOW), fine);
    expect(only.suggestions.some(({ suggestion: s }) => s.kind === 'sets' && s.delta > 0)).toBe(true);
    // Cada mitad queda en su tabla, ya sin lo que se estorbaba.
    expect(tables.program_reviews).toHaveLength(1);
    expect(tables.nutrition_reviews).toHaveLength(5);
    expect(await getWeek(client, USER, NOW)).toEqual({ ...out });
  });

  test('si toca descargar, la comida no baja', async () => {
    const { client } = db(seed());
    const out = await submit(client, await getWeek(client, USER, NOW), tired);
    expect(idsOf(out, 'training')).toContain('deload');
    expect(idsOf(out, 'nutrition')).toContain('keep:hold');
    expect(idsOf(out, 'nutrition')).not.toContain('calories');
  });

  test('una descarga ya aceptada cuenta aunque solo toque la comida', async () => {
    const tables = seed({ weeks: 2, food: 41 });
    // La semana 2 ya se decidió con descarga; la 3 lleva un día y a la comida se le acabó la espera.
    const { client } = db({
      ...tables,
      workout_sessions: [...tables.workout_sessions, { id: 'sd3-1', user_id: USER, program_day_id: 'd3-1', status: 'completed', started_at: `${TODAY}T15:00:00Z` }],
      program_reviews: [{ id: 't2', program_id: PROGRAM, week: 2, answers: {}, suggestions: [], accepted: ['deload'], decided_at: 'antes' }],
    });
    const view = await getWeek(client, USER, NOW);
    expect(view.areas).toEqual(['nutrition']);
    const out = await submit(client, view, { ...fine, strength: 'same' });
    expect(idsOf(out, 'nutrition')).toContain('keep:hold');
    expect(idsOf(out, 'nutrition')).not.toContain('calories');
  });

  test('la barra más lenta en sus videos cuenta como cansancio', async () => {
    const video = (days: number, up: number): Row => ({
      client_id: `v${days}`, set_client_id: null, user_id: USER, lift: 'squat', kg: 100, done_on: ago(days), thigh: null,
      reps: [{ cm: 60, up, down: 1, pause: null, drift: 2, depth: null, lean: null, mark: null }],
    });
    const videos = [video(20, 0.5), video(16, 0.5), video(12, 0.5), video(1, 0.38)];
    const answers = { ...fine, energy: 'poor' as const };
    const slow = db(seed({ videos }));
    const view = await getWeek(slow.client, USER, NOW);
    expect(view.facts.at(-1)!.text).toBe('En tus videos, la barra subió más lento en sentadilla.');
    expect(idsOf(await submit(slow.client, view, answers), 'training')).toContain('deload');
    const usual = db(seed());
    expect(idsOf(await submit(usual.client, await getWeek(usual.client, USER, NOW), answers), 'training')).not.toContain('deload');
  });

  test('las señales de salud no se guardan en ninguna de las dos', async () => {
    const { client, tables, calls } = db(seed({ eats: { sex: 'female' }, gain: 5 }));
    const view = await getWeek(client, USER, NOW);
    expect(view.periods).toBe(true);
    const out = await submit(client, view, { ...fine, signs: ['dizzy', 'no-period'] });
    // En pantalla sí se explica, y lo que es por salud ya quedó aplicado.
    expect(out.suggestions[0].suggestion.reason.text).toMatch(/mareos/);
    expect(out.nutrition!.accepted).toEqual(['stop']);
    expect(calls[0][1]).toMatchObject({ p_accepted: ['stop'], p_final: false });
    const kept = JSON.stringify([tables.program_reviews, tables.nutrition_reviews]);
    expect(kept).not.toMatch(/dizzy|mareo|no-period|regla|required/i);
    expect(out.suggestions.filter(({ suggestion: s }) => s.kind === 'load' && s.percent > 0)).toEqual([]);
    // Recargar no cambia la huella: se puede decidir.
    const again = await getWeek(client, USER, NOW);
    expect(again.nutrition).toEqual(out.nutrition);
    expect(again.training).toEqual(out.training);
  });

  test('si cambió lo que toca o falta una respuesta, no guarda nada', async () => {
    const { client, tables } = db(seed());
    const view = await getWeek(client, USER, NOW);
    const conflict = { status: 409, code: 'review_changed' };
    const stale = { ...view, nutrition: { ...view.nutrition!, week: 4 } };
    await expect(submit(client, stale, fine)).rejects.toMatchObject(conflict);
    await expect(submit(client, { ...view, nutrition: null }, fine)).rejects.toMatchObject(conflict);
    await expect(submit(client, view, { ...fine, adherence: undefined })).rejects.toMatchObject(conflict);
    expect(tables.program_reviews ?? []).toEqual([]);
    expect(tables.nutrition_reviews).toHaveLength(4);
  });

  test('contestar otra vez antes de decidir sustituye las dos', async () => {
    const { client, tables } = db(seed());
    const view = await getWeek(client, USER, NOW);
    await submit(client, view, fine);
    const out = await submit(client, view, tired);
    expect(tables.program_reviews).toHaveLength(1);
    expect(tables.nutrition_reviews).toHaveLength(5);
    expect(idsOf(await getWeek(client, USER, NOW), 'training')).toEqual(idsOf(out, 'training'));
  });

  test('si una mitad no se guardó, se vuelve a preguntar por las dos', async () => {
    const { client, tables } = db(seed());
    const view = await getWeek(client, USER, NOW);
    const from = client.from.bind(client);
    client.from = ((table: string) =>
      table === 'nutrition_reviews'
        ? Object.assign(from(table), { insert: () => ({ select: async () => ({ data: null, error: { code: '500' } }) }) })
        : from(table)) as typeof client.from;
    await expect(submit(client, view, fine)).rejects.toMatchObject({ status: 500 });
    expect(tables.program_reviews).toHaveLength(1);
    client.from = from;
    const again = await getWeek(client, USER, NOW);
    expect(again).toMatchObject({ status: 'questions', areas: ['training', 'nutrition'] });
    expect((await submit(client, again, fine)).status).toBe('suggestions');
  });
});

describe('decidir', () => {
  const answered = async (setup: Setup = {}, broken = {}) => {
    const base = db(seed(setup), broken);
    return { ...base, view: await submit(base.client, await getWeek(base.client, USER, NOW), fine) };
  };

  test('aplica solo lo aceptado de cada parte', async () => {
    const { client, calls, view } = await answered();
    const out = await decideWeek(client, USER, choose(view, ['inventada'], ['calories', 'inventada']), NOW);
    expect(out).toMatchObject({ status: 'done', training: { accepted: [] }, nutrition: { accepted: ['calories'] } });
    const args = Object.fromEntries(calls);
    expect(args.apply_program_review).toMatchObject({ p_accepted: [] });
    expect(args.apply_nutrition_review).toMatchObject({ p_accepted: ['calories'], p_was: 'v1', p_final: true });
    expect((args.apply_nutrition_review.p_targets as { default: { kcal: number } }).default.kcal).toBeLessThan(2160);
  });

  test('si falla una, la otra queda hecha, la que falta sigue a la vista y reintentar la completa', async () => {
    const { client, calls, view, failing } = await answered({}, { apply_nutrition_review: '500' });
    const input = choose(view, [], ['calories']);
    await expect(decideWeek(client, USER, input, NOW)).rejects.toMatchObject({ status: 500 });
    const half = await getWeek(client, USER, NOW);
    expect(half).toMatchObject({ status: 'suggestions', areas: ['nutrition'], training: null });
    expect(idsOf(half, 'nutrition')).toContain('calories');

    delete failing.apply_nutrition_review;
    expect(await decideWeek(client, USER, input, NOW)).toMatchObject({ status: 'done', nutrition: { accepted: ['calories'] } });
    // La rutina no se aplicó dos veces.
    expect(calls.filter(([name]) => name === 'apply_program_review')).toHaveLength(1);
  });

  test('ya decidida no hace nada', async () => {
    const { client, calls, view } = await answered();
    const input = choose(view, [], []);
    await decideWeek(client, USER, input, NOW);
    const before = calls.length;
    expect((await decideWeek(client, USER, input, NOW)).status).toBe('done');
    expect(calls).toHaveLength(before);
  });

  test('si se contestó otra vez, cambió la semana o el plan, no aplica nada', async () => {
    const { client, calls, view } = await answered();
    const conflict = { status: 409, code: 'review_changed' };
    const old = choose(view, [], ['calories']);
    await submit(client, view, tired);
    await expect(decideWeek(client, USER, old, NOW)).rejects.toMatchObject(conflict);
    const other = { training: null, nutrition: { ...old.nutrition!, week: 4 } };
    await expect(decideWeek(client, USER, other, NOW)).rejects.toMatchObject(conflict);
    expect(calls).toEqual([]);
    const moved = await answered({}, { apply_nutrition_review: 'PT409' });
    await expect(decideWeek(moved.client, USER, choose(moved.view, [], []), NOW)).rejects.toMatchObject({ status: 409, code: 'plan_changed' });
  });
});

describe('el aviso', () => {
  test('sale en Hoy con las partes que tocan', async () => {
    const today = await getToday(db(seed()).client, USER, NOW);
    expect(today.weekReview).toEqual({ status: 'questions', areas: ['training', 'nutrition'] });
    expect(today.silent).toBe(false);
    expect((await getToday(db({}).client, USER, NOW)).weekReview).toEqual({ status: 'none', areas: [] });
  });

  test('si una parte falla, sale la otra y Hoy carga igual', async () => {
    const { client } = db(seed({ eats: { tracking: 'portions' } }));
    expect((await getToday(client, USER, NOW)).silent).toBe(true);
    const from = client.from.bind(client);
    client.from = ((table: string) => {
      if (table === 'nutrition_plans') throw new Error('relation does not exist');
      return from(table);
    }) as typeof client.from;
    const today = await getToday(client, USER, NOW);
    expect(today.weekReview).toEqual({ status: 'questions', areas: ['training'] });
    // No se sabe si come por porciones: la pantalla usa lo que recuerda el teléfono.
    expect(today.silent).toBeNull();
    expect((await briefWeek(client, USER, null, NOW)).review.status).toBe('none');
  });
});

describe('lo que llega del teléfono', () => {
  const half = { id: PLAN, week: 5 };

  test('al menos una parte, respuestas conocidas y nada más', () => {
    const ok = (body: object) => weekSubmitSchema.safeParse({ training: null, nutrition: half, answers: fine, ...body }).success;
    expect(ok({})).toBe(true);
    expect(ok({ nutrition: null })).toBe(false);
    expect(ok({ nutrition: { ...half, id: 'x' } })).toBe(false);
    expect(ok({ answers: { ...fine, energy: undefined } })).toBe(false);
    expect(ok({ answers: { ...fine, stress: 'low' } })).toBe(false);
    expect(ok({ answers: { ...fine, signs: ['dizzy', 'dizzy'] } })).toBe(false);
  });

  test('decidir exige la huella', () => {
    const decision = { ...half, accepted: [], seen: '' };
    const ok = (nutrition: object | null) => weekDecideSchema.safeParse({ training: null, nutrition }).success;
    expect(ok(decision)).toBe(true);
    expect(ok(half)).toBe(false);
    expect(ok(null)).toBe(false);
    expect(ok({ ...decision, accepted: Array(13).fill('a') })).toBe(false);
  });
});
