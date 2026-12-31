/** La revisión única contra una base falsa, con los dos motores de verdad. */
import { describe, expect, test } from 'vitest';
import { getToday } from '../lib/today/store';
import { weekDecideSchema, weekSubmitSchema } from '../lib/validation/weekly';
import type { Half, WeekAnswers, WeekReview } from '../lib/weekly/types';
import { briefWeek, decideWeek, getWeek, submitWeek } from '../lib/weekly/store';
import { addDays } from '../lib/stats/calendar';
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
      { session_id: 'sd3-1', feedback: { pain: { area: 'knee', level: 5 } } },
      { session_id: 'sd3-2', feedback: { pain: { area: 'knee', level: 2 } } },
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

  test('quien anotó muy poco no lee que no anotó nada', async () => {
    const tables = seed();
    for (const log of tables.food_logs) log.kcal = Number(log.kcal) * 0.55;
    const view = await getWeek(db(tables).client, USER, NOW);
    expect(view.facts.find((f) => f.id === 'food')!.text).toBe('7 días anotados, muy por debajo de tu meta.');
  });

  test('con la rutina terminada, la comida no la espera ni se promete otra revisión de entreno', async () => {
    // La penúltima ya se decidió, con descarga para la última, y la última acabó ayer.
    const over: Row = {
      id: 't7', program_id: PROGRAM, week: 7, answers: { pain: [] }, accepted: ['deload'], decided_at: `${ago(8)}T18:00:00Z`,
      suggestions: [{ id: 'deload', kind: 'deload', title: 'Descarga', reason: { title: '', text: '', evidence: [] } }],
    };
    const { client } = db({ ...seed({ weeks: 8, food: 37 }), program_reviews: [over] });
    const view = await getWeek(client, USER, NOW);
    expect(view).toMatchObject({ status: 'questions', areas: ['nutrition'], next: { routine: false } });
    // Esa descarga ya pasó: no frena lo que piden sus datos.
    expect(idsOf(await submit(client, view, fine), 'nutrition')).toContain('calories');
    // A media rutina sí quedan semanas por revisar.
    expect((await getWeek(db(seed()).client, USER, NOW)).next.routine).toBe(true);
  });

  test('«dos semanas seguidas» pide que la anterior sea reciente', async () => {
    const paces = async (days: number) => {
      const tables = seed({ rate: -0.4 });
      const last = tables.nutrition_reviews.at(-1)!;
      const { client } = db({
        ...tables,
        nutrition_reviews: [{ ...last, answers: { hunger: 'high', energy: 'good', strength: 'same' }, decided_at: `${ago(days)}T18:00:00Z` }],
      });
      const out = await submit(client, await getWeek(client, USER, NOW), { ...fine, hunger: 'high', obstacle: 'none' });
      return idsOf(out, 'nutrition').includes('pace');
    };
    expect(await paces(7)).toBe(true);
    expect(await paces(30)).toBe(false);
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

  test('a quien no entrena no se le pregunta por su fuerza', async () => {
    const { client, tables } = db(seed({ weeks: 0, eats: { trainingDays: 0 } }));
    const view = await getWeek(client, USER, NOW);
    expect(view.ask).not.toContain('strength');
    await submit(client, view, { energy: 'good', adherence: 'most', hunger: 'ok', waterShift: false, signs: [] });
    expect(tables.nutrition_reviews.at(-1)!.answers).toMatchObject({ strength: 'no-training' });
  });

  test('sin poder leer sus videos la revisión sale igual', async () => {
    const { client } = db(seed());
    const from = client.from.bind(client);
    client.from = ((table: string) => {
      if (table === 'technique_sets') throw new Error('relation does not exist');
      return from(table);
    }) as typeof client.from;
    expect((await getWeek(client, USER, NOW)).status).toBe('questions');
  });

  test('la de comida espera al entreno y luego sale sola', async () => {
    // La semana 4 de entreno apenas va: a la comida le tocaba hace dos días.
    const waiting = seed({ food: 37 });
    waiting.program_days = waiting.program_days.filter((d) => d.week !== 3 || d.day === 1).concat({ ...waiting.program_days[0], id: 'extra', week: 3, day: 2 });
    waiting.workout_sessions = waiting.workout_sessions.filter((s) => s.id !== 'sd3-2');
    const reviews: Row[] = [1, 2].map((week) => ({ id: `t${week}`, program_id: PROGRAM, week, answers: {}, suggestions: [], accepted: [], decided_at: `${ago(5)}T18:00:00Z` }));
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

describe('el cardio anotado', () => {
  /** Lo mismo una vez en cada una de las últimas 4 semanas. */
  const logged = (minutes: number): Row[] =>
    [3, 10, 17, 24].map((days) => ({
      id: `c${days}`, user_id: USER, log_date: ago(days), type: 'bici', duration_min: minutes, distance_km: null,
      effort: 'medium', updated_at: `${ago(days)}T18:00:00Z`, created_at: `${ago(days)}T18:00:00Z`,
    }));
  const open = (minutes: number, source = 'formula') => {
    const tables = seed();
    tables.nutrition_plans[0].state = { ...(tables.nutrition_plans[0].state as object), source } as never;
    return db({ ...tables, cardio_logs: logged(minutes) } as Record<string, Row[]>);
  };

  test('sale el renglón, propone actualizar el plan y se conserva al contestar y decidir', async () => {
    const { client } = open(90);
    const from = client.from.bind(client);
    let reads = 0;
    client.from = ((table: string) => {
      if (table === 'cardio_logs') reads++;
      return from(table);
    }) as typeof client.from;
    const view = await getWeek(client, USER, NOW);
    expect(reads).toBe(1);
    expect(view.facts.map(({ id }) => id).slice(0, 2)).toEqual(['training', 'cardio']);
    expect(view.facts[1].text).toBe('Hiciste 90\u00a0min de cardio en 1 sesión.');
    const drift = { hours: 1.5, level: 'light', more: true, planId: view.nutrition!.id };
    expect(view.cardio).toEqual(drift);
    const out = await submit(client, view, fine);
    expect(out.cardio).toEqual(drift);
    expect((await getWeek(client, USER, NOW)).cardio).toEqual(drift);
    expect((await decideWeek(client, USER, choose(out, [], []), NOW)).cardio).toEqual(drift);
  });

  test('con el gasto medido, o dicho por la persona, solo avisa si pasa de 10 horas', async () => {
    expect((await getWeek(open(90, 'known').client, USER, NOW)).cardio).toBeNull();
    expect((await getWeek(open(90, 'measured').client, USER, NOW)).cardio).toBeNull();
    expect((await getWeek(open(600, 'measured').client, USER, NOW)).cardio).toBeNull();
    expect((await getWeek(open(660, 'measured').client, USER, NOW)).cardio).toMatchObject({ level: 'extreme' });
  });

  test('con más de 10 horas no propone comer menos, aunque su plan diga otra cosa', async () => {
    const lower = async (minutes: number) => {
      const { client, tables } = open(minutes);
      const target = tables.nutrition_targets.find((t) => t.applies_to === 'default')!.kcal as number;
      const { suggestions } = await submit(client, await getWeek(client, USER, NOW), fine);
      return suggestions.some(({ suggestion: s }) => 'toKcal' in s && (s.toKcal as number) < target);
    };
    expect(await lower(90)).toBe(true);
    expect(await lower(660)).toBe(false);
  });

  test('sin plan de comida hay renglón, pero nada que actualizar', async () => {
    const { client } = db({ ...seed({ food: null }), cardio_logs: logged(90) } as Record<string, Row[]>);
    const view = await getWeek(client, USER, NOW);
    expect(view.cardio).toBeNull();
    expect(view.facts.map(({ id }) => id)).toContain('cardio');
  });

  test('sin poder leerlo, p. ej. si falta la columna, la revisión sale igual', async () => {
    const { client } = open(90);
    const from = client.from.bind(client);
    client.from = ((table: string) => {
      if (table === 'cardio_logs') throw new Error('column does not exist');
      return from(table);
    }) as typeof client.from;
    const view = await getWeek(client, USER, NOW);
    expect(view).toMatchObject({ status: 'questions', cardio: null });
    expect(view.facts.map(({ id }) => id)).not.toContain('cardio');
    expect((await submit(client, view, fine)).status).toBe('suggestions');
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
    expect(await getWeek(client, USER, NOW)).toEqual({ ...out, next: expect.anything() });
  });

  test('si toca descargar, la comida no baja', async () => {
    const { client } = db(seed());
    const out = await submit(client, await getWeek(client, USER, NOW), tired);
    expect(idsOf(out, 'training')).toContain('deload');
    expect(idsOf(out, 'nutrition')).toContain('keep:hold');
    expect(idsOf(out, 'nutrition')).not.toContain('calories');
  });

  test('bajando a buen paso sí suma series, avisando que se avanza más lento', async () => {
    const { client } = db(seed({ rate: -0.4 }));
    const out = await submit(client, await getWeek(client, USER, NOW), fine);
    expect(idsOf(out, 'nutrition')).not.toContain('calories');
    const more = out.suggestions.map((one) => one.suggestion).filter((s) => s.kind === 'sets' && s.delta > 0);
    expect(more.length).toBeGreaterThan(0);
    for (const s of more) expect(s.reason.text).toMatch(/avanzar más lento es normal/);
  });

  test('sin dormir y con hambre no baja la comida, salvo que tenga que dar el peso para competir', async () => {
    const sleepless = { ...fine, sleep: 'poor' as const, hunger: 'high' as const, obstacle: 'none' as const };
    const cuts = async (date: string | null) => {
      const { client } = db(seed({ eats: { meet: date ? { date, limitKg: 74 } : null } }));
      return idsOf(await submit(client, await getWeek(client, USER, NOW), sleepless), 'nutrition').includes('calories');
    };
    expect(await cuts(null)).toBe(false);
    expect(await cuts(ago(-60))).toBe(true);
    // La competencia ya pasó: su plan ya no la cuenta.
    expect(await cuts(ago(5))).toBe(false);
  });

  test('una molestia que se repite dos semanas pide consultar', async () => {
    const pain = [{ area: 'knee' as const, level: 4 }];
    const last = (answers: object): Row => ({
      id: 't2', program_id: PROGRAM, week: 2, answers: { pain: [], ...answers }, suggestions: [], accepted: [], decided_at: `${ago(5)}T18:00:00Z`,
    });
    const consults = async (row: Row) => {
      const { client } = db({ ...seed(), program_reviews: [row] });
      return idsOf(await submit(client, await getWeek(client, USER, NOW), { ...fine, pain }), 'training').includes('consult');
    };
    expect(await consults(last({ pain }))).toBe(true);
    // Lo que guardó la versión anterior, con el estrés, se sigue leyendo.
    expect(await consults(last({ stress: 'high' }))).toBe(false);
  });

  test('si otra pantalla decidió la rutina mientras contestaba, no la reescribe', async () => {
    const { client, tables } = db(seed({ food: null }));
    const view = await getWeek(client, USER, NOW);
    await submit(client, view, fine);
    const from = client.from.bind(client);
    // Se decide justo después de leerla.
    client.from = ((table: string) => {
      if (table === 'sets') tables.program_reviews[0].decided_at = NOW.toISOString();
      return from(table);
    }) as typeof client.from;
    await expect(submit(client, view, tired)).rejects.toMatchObject({ status: 409, code: 'review_changed' });
    expect(tables.program_reviews[0].answers).toMatchObject({ recovery: 'good' });
  });

  test('una descarga ya aceptada cuenta aunque solo toque la comida', async () => {
    const tables = seed({ weeks: 2, food: 41 });
    // La semana 2 ya se decidió con descarga; la 3 lleva un día y a la comida se le acabó la espera.
    const { client } = db({
      ...tables,
      workout_sessions: [...tables.workout_sessions, { id: 'sd3-1', user_id: USER, program_day_id: 'd3-1', status: 'completed', started_at: `${TODAY}T15:00:00Z` }],
      program_reviews: [{ id: 't2', program_id: PROGRAM, week: 2, answers: {}, suggestions: [], accepted: ['deload'], decided_at: `${ago(5)}T18:00:00Z` }],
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
    expect(kept).not.toMatch(/dizzy|mareo|no-period|regla|required|en esta situación/i);
    expect(out.suggestions.map((one) => one.suggestion.reason.text).join()).toMatch(/en esta situación/);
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

describe('una parte se entera de la otra aunque no toquen el mismo día', () => {
  /** En la mañana la comida sale sola (día 13 de espera); su último entreno de la semana es en la tarde. */
  function morning(setup: Setup = {}) {
    const tables = seed({ food: 41, ...setup });
    // Le sobraron repeticiones: sin nada en contra, el motor sube.
    for (const set of tables.sets) set.rir = 4;
    const last = tables.workout_sessions.pop()!;
    const base = db({
      ...tables,
      program_reviews: [1, 2].map((week) => ({
        id: `t${week}`, program_id: PROGRAM, week, answers: { pain: [] }, suggestions: [], accepted: [], decided_at: `${ago(8)}T18:00:00Z`,
      })),
    });
    return { ...base, train: () => base.tables.workout_sessions.push({ ...last, started_at: `${TODAY}T17:00:00Z` }) };
  }
  const raised = (view: WeekReview) =>
    view.suggestions.filter(
      ({ suggestion: s }) =>
        (s.kind === 'load' && s.percent > 0) || (s.kind === 'max' && s.toKg > s.fromKg) || (s.kind === 'sets' && s.delta > 0),
    );

  test('con una señal de salud en la mañana, en la tarde el entreno no sube nada', async () => {
    const { client, train } = morning();
    const early = await getWeek(client, USER, NOW);
    expect(early.areas).toEqual(['nutrition']);
    const said = await submit(client, early, { ...fine, strength: 'same', signs: ['dizzy'] });
    await decideWeek(client, USER, choose(said, [], idsOf(said, 'nutrition')), NOW);
    train();
    const late = await getWeek(client, USER, NOW);
    expect(late.areas).toEqual(['training']);
    const out = await submit(client, late, fine);
    expect(raised(out)).toEqual([]);
    expect(idsOf(out, 'training')).toContain('keep:hold');
    // Sin la señal sí habría subido: fue eso lo que lo frenó.
    const calm = morning({ rate: -0.4 });
    const nothing = await submit(calm.client, await getWeek(calm.client, USER, NOW), { ...fine, strength: 'same' });
    await decideWeek(calm.client, USER, choose(nothing, [], []), NOW);
    calm.train();
    expect(raised(await submit(calm.client, await getWeek(calm.client, USER, NOW), fine)).length).toBeGreaterThan(0);
  });

  test('si en la mañana aceptó comer menos, en la tarde no suma series', async () => {
    const { client, train } = morning();
    const said = await submit(client, await getWeek(client, USER, NOW), { ...fine, strength: 'same' });
    expect(idsOf(said, 'nutrition')).toContain('calories');
    await decideWeek(client, USER, choose(said, [], ['calories']), NOW);
    train();
    const out = await submit(client, await getWeek(client, USER, NOW), fine);
    expect(raised(out).filter(({ suggestion: s }) => s.kind === 'sets')).toEqual([]);
  });

  test('la comida no vuelve a salir al otro día porque se cerró el entreno', async () => {
    const { client, train } = morning();
    const said = await submit(client, await getWeek(client, USER, NOW), { ...fine, strength: 'same' });
    await decideWeek(client, USER, choose(said, [], ['calories']), NOW);
    train();
    const tomorrow = new Date(NOW.getTime() + 86_400_000);
    expect((await getWeek(client, USER, tomorrow)).areas).toEqual(['training']);
  });

  const accepted = (week: number, suggestion: object): Row => ({
    id: `t${week}`, program_id: PROGRAM, week, answers: { pain: [] }, suggestions: [suggestion], accepted: [(suggestion as { id: string }).id],
    decided_at: `${ago(1)}T18:00:00Z`,
  });
  const reason = { title: '', text: '', evidence: [] };

  test('un entreno saltado hace semanas no esconde la descarga de esta', async () => {
    const tables = seed({ food: 41 });
    const { client } = db({
      ...tables,
      workout_sessions: tables.workout_sessions.filter((s) => s.program_day_id !== 'd1-2'),
      program_reviews: [accepted(3, { id: 'deload', kind: 'deload', title: 'Descarga', reason })],
    });
    const view = await getWeek(client, USER, NOW);
    expect(view.areas).toEqual(['nutrition']);
    const out = await submit(client, view, { ...fine, strength: 'same' });
    expect(idsOf(out, 'nutrition')).toContain('keep:hold');
    expect(idsOf(out, 'nutrition')).not.toContain('calories');
  });

  const deload = { id: 'deload', kind: 'deload', title: 'Descarga', reason };

  test('una rutina terminada o que ya dejó no frena la comida, aunque le quedara un día sin hacer', async () => {
    const cuts = async (tables: Record<string, Row[]>) => {
      const { client } = db(tables);
      const view = await getWeek(client, USER, NOW);
      expect(view.areas).toEqual(['nutrition']);
      return idsOf(await submit(client, view, { ...fine, strength: 'same' }), 'nutrition').includes('calories');
    };
    const past = (rows: Row[], days: number) =>
      rows.map((s) => ({ ...s, started_at: new Date(Date.parse(String(s.started_at)) - days * 86_400_000).toISOString() }));
    // Acabó las ocho semanas hace tres, con el segundo día de la primera sin hacer.
    const over = seed({ weeks: 8, food: 35 });
    over.workout_sessions = past(over.workout_sessions.filter((s) => s.program_day_id !== 'd1-2'), 21);
    expect(await cuts({ ...over, program_reviews: [accepted(7, deload)] })).toBe(true);
    // La acabó ayer: tampoco hay semana que venga.
    const fresh = seed({ weeks: 8, food: 35 });
    fresh.workout_sessions = fresh.workout_sessions.filter((s) => s.program_day_id !== 'd1-2');
    expect(await cuts({ ...fresh, program_reviews: [accepted(7, deload)] })).toBe(true);
    // Aceptó descargar y no volvió a entrenar.
    const left = seed({ food: 35 });
    left.workout_sessions = past(left.workout_sessions, 14);
    expect(await cuts({ ...left, program_reviews: [accepted(3, deload)] })).toBe(true);
    // En powerlifting las últimas semanas son la puesta a punto: acabada, tampoco cuenta.
    const peaked = seed({ weeks: 8, food: 35 });
    const { planner, ...config } = peaked.programs[0].config as { planner: object };
    peaked.programs[0].config = { ...config, planner: { ...planner, goal: 'powerlifting' } } as never;
    peaked.workout_sessions = past(peaked.workout_sessions, 21);
    expect(await cuts({ ...peaked, program_reviews: [accepted(7, { id: 'keep', kind: 'keep', title: 'Sigue', reason })] })).toBe(true);
    // Sigue entrenando: esa descarga sí la frena.
    expect(await cuts({ ...seed({ food: 41 }), program_reviews: [accepted(3, deload)] })).toBe(false);
  });

  test('la fecha de su competencia frena la comida aunque esta semana descanse', async () => {
    const tables = seed({ food: 35 });
    tables.workout_sessions = tables.workout_sessions.map((s) => ({ ...s, started_at: `${ago(9)}T18:00:00Z` }));
    const meet = (date: string) => ({
      ...tables,
      programs: tables.programs.map((p) => {
        const config = p.config as { planner: object };
        const powerlifting = { meetDate: date, maxes: {}, squatStyle: 'low-bar', deadliftStyle: 'conventional' };
        return { ...p, config: { ...config, planner: { ...config.planner, goal: 'powerlifting', powerlifting } } };
      }),
      program_reviews: [accepted(3, { id: 'keep', kind: 'keep', title: 'Sigue', reason })],
    });
    const held = async (date: string) => {
      const { client } = db(meet(date));
      return idsOf(await submit(client, await getWeek(client, USER, NOW), { ...fine, strength: 'same' }), 'nutrition').includes('keep:hold');
    };
    expect(await held(ago(-10))).toBe(true);
    expect(await held(ago(-40))).toBe(false);
  });

  test('si esta semana ya aceptó sumar series, la comida espera para bajar', async () => {
    const { client } = db({
      ...seed({ food: 41 }),
      program_reviews: [accepted(3, { id: 'sets:pecho', kind: 'sets', group: 'pecho', delta: 2, title: 'Suma', reason })],
    });
    const out = await submit(client, await getWeek(client, USER, NOW), { ...fine, strength: 'same' });
    expect(out.suggestions.find((one) => one.suggestion.id === 'keep:hold')!.suggestion.reason.title).toBe('Esta semana sumas series');
  });
});

describe('contestar de nuevo días después', () => {
  const at = (days: number, hour = 18) => new Date(Date.parse(`${addDays(TODAY, days)}T${String(hour).padStart(2, '0')}:00:00Z`));
  const send = (client: ReturnType<typeof db>['client'], view: WeekReview, answers: WeekAnswers, now: Date) =>
    submitWeek(client, USER, { training: sent(view.training), nutrition: sent(view.nutrition), answers }, now);

  test('cuenta desde lo último que contestó: decidir pasada la medianoche no vuelve a preguntar', async () => {
    const tables = seed({ food: 41 });
    const last = tables.workout_sessions.pop()!;
    const { client, tables: now } = db({ ...tables, program_reviews: [1, 2].map((week) => ({
      id: `t${week}`, program_id: PROGRAM, week, answers: { pain: [] }, suggestions: [], accepted: [], decided_at: `${ago(8)}T18:00:00Z`,
    })) });
    const hungry = { ...fine, strength: 'same' as const, hunger: 'high' as const, obstacle: 'none' as const };
    const early = await getWeek(client, USER, NOW);
    expect(early.areas).toEqual(['nutrition']);
    await send(client, early, hungry, NOW);

    // Seis días después cierra el entreno y contesta las dos.
    now.workout_sessions.push({ ...last, started_at: at(6, 16).toISOString() });
    const both = await getWeek(client, USER, at(6));
    expect(both).toMatchObject({ status: 'questions', areas: ['training', 'nutrition'] });
    const out = await send(client, both, { ...hungry, energy: 'good' }, at(6));
    expect(now.nutrition_reviews).toHaveLength(5);
    // Es la misma revisión: no son «dos semanas con mucha hambre».
    expect(idsOf(out, 'nutrition')).not.toContain('pace');
    // 00:05 del día siguiente en México.
    const midnight = new Date(`${addDays(TODAY, 7)}T06:05:00Z`);
    expect((await getWeek(client, USER, midnight)).status).toBe('suggestions');
    expect((await decideWeek(client, USER, choose(out, [], []), midnight)).status).toBe('done');
  });

  test('una que falló a medias no cuenta como la semana anterior ni deja una fila suelta', async () => {
    const { client, tables, failing } = db(seed({ eats: { sex: 'female' }, food: 35, weeks: 0 }), { apply_nutrition_review: '500' });
    const view = await getWeek(client, USER, NOW);
    const ill = { ...fine, strength: 'same' as const, hunger: 'high' as const, obstacle: 'none' as const, signs: ['no-period' as const] };
    await expect(send(client, view, ill, NOW)).rejects.toMatchObject({ status: 500 });
    delete failing.apply_nutrition_review;
    const again = await getWeek(client, USER, at(7));
    expect(again.nutrition!.week).toBe(view.nutrition!.week);
    const out = await send(client, again, { ...ill, signs: [] }, at(7));
    expect(tables.nutrition_reviews).toHaveLength(5);
    expect(idsOf(out, 'nutrition')).not.toContain('pace');
  });
});

describe('solo se deciden juntas las que se contestaron juntas', () => {
  test('dos mitades de la versión anterior, sin decidir: se pregunta otra vez', async () => {
    const reason = { title: '', text: '', evidence: [] };
    const tables = seed();
    const old = db({
      ...tables,
      program_reviews: [{
        id: 't3', program_id: PROGRAM, week: 3, answers: { stress: 'low', pain: [] }, accepted: [], decided_at: null,
        suggestions: [{ id: 'load:squat', kind: 'load', slug: 'squat', percent: 5, title: 'Sube 5 %', reason }],
      }],
      nutrition_reviews: [...tables.nutrition_reviews, {
        id: 'n5', plan_id: PLAN, week: 5, answers: {}, accepted: [], created_at: NOW.toISOString(), decided_at: null,
        suggestions: [{ id: 'consult', kind: 'consult', title: 'Consulta', reason }],
      }],
    });
    const view = await getWeek(old.client, USER, NOW);
    expect(view).toMatchObject({ status: 'questions', areas: ['training', 'nutrition'], suggestions: [] });
    await expect(decideWeek(old.client, USER, choose(view, ['load:squat'], []), NOW)).rejects.toMatchObject({ status: 409 });
    expect(old.calls).toEqual([]);
    expect((await submit(old.client, view, fine)).status).toBe('suggestions');
    // Una sola sí se puede decidir como estaba.
    const alone = db({ ...seed({ food: null }), program_reviews: old.tables.program_reviews.map((r) => ({ ...r, answers: { pain: [] } })) });
    expect((await getWeek(alone.client, USER, NOW)).status).toBe('suggestions');
  });

  test('si al contestar de nuevo una no se guardó, no quedan mezcladas', async () => {
    const { client, tables } = db(seed());
    const view = await getWeek(client, USER, NOW);
    await submit(client, view, fine);
    const from = client.from.bind(client);
    client.from = ((table: string) =>
      table === 'program_reviews'
        ? Object.assign(from(table), { update: () => ({ eq: () => ({ is: () => ({ select: async () => ({ data: null, error: { code: '500' } }) }) }) }) })
        : from(table)) as typeof client.from;
    await expect(submit(client, view, tired)).rejects.toMatchObject({ status: 500 });
    client.from = from;
    expect(tables.nutrition_reviews.at(-1)!.answers).toMatchObject({ energy: 'poor' });
    expect((await getWeek(client, USER, NOW)).status).toBe('questions');
  });
});

describe('lo obligatorio por salud', () => {
  const women: Setup = { eats: { sex: 'female' } };
  const ill = { ...fine, signs: ['no-period' as const] };

  test.each(['PT409', '500'])('si no se pudo aplicar (%s), no queda como algo que se elige: se vuelve a preguntar', async (code) => {
    const { client, failing, calls } = db(seed(women), { apply_nutrition_review: code });
    const view = await getWeek(client, USER, NOW);
    await expect(submit(client, view, ill)).rejects.toMatchObject({ status: code === '500' ? 500 : 409 });
    const again = await getWeek(client, USER, NOW);
    expect(again).toMatchObject({ status: 'questions', suggestions: [] });
    delete failing.apply_nutrition_review;
    const out = await submit(client, again, ill);
    expect(out.nutrition!.accepted).toEqual(['stop']);
    expect(calls.at(-1)![1]).toMatchObject({ p_accepted: ['stop'], p_final: false });
    expect((await getWeek(client, USER, NOW)).nutrition!.accepted).toEqual(['stop']);
  });

  test('si se aplicó pero no se alcanzó a guardar lo demás, tampoco se puede deshacer', async () => {
    const { client, tables } = db(seed(women));
    const view = await getWeek(client, USER, NOW);
    const from = client.from.bind(client);
    client.from = ((table: string) => {
      const query = from(table);
      return table === 'nutrition_reviews'
        ? Object.assign(query, { update: () => ({ eq: () => ({ is: () => ({ select: async () => ({ data: null, error: { code: '500' } }) }) }) }) })
        : query;
    }) as typeof client.from;
    await expect(submit(client, view, ill)).rejects.toMatchObject({ status: 500 });
    client.from = from;
    expect(tables.nutrition_reviews.at(-1)).toMatchObject({ accepted: ['stop'], suggestions: [] });
    expect((await getWeek(client, USER, NOW)).status).toBe('questions');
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

  test('la descarga cambia solo las semanas que siguen, no el día que faltó de la revisada', async () => {
    const tables = seed({ food: null });
    // Solo hizo el primer día de la semana 3, hace ocho.
    tables.workout_sessions = tables.workout_sessions
      .filter((s) => s.id !== 'sd3-2')
      .map((s) => (s.id === 'sd3-1' ? { ...s, started_at: `${ago(8)}T18:00:00Z` } : s));
    const { client, calls } = db(tables);
    const view = await submit(client, await getWeek(client, USER, NOW), tired);
    expect(view.training!.week).toBe(3);
    await decideWeek(client, USER, choose(view, ['deload'], []), NOW);
    const sent = calls[0][1].p_days as { id: string; was: { sets: object[] }[]; prescription: { sets: object[] }[] }[];
    expect(sent.map((d) => d.id)).not.toContain('d3-2');
    const setsOf = (id: string, key: 'was' | 'prescription') =>
      sent.find((d) => d.id === id)![key].reduce((n, e) => n + e.sets.length, 0);
    expect(setsOf('d4-1', 'prescription')).toBeLessThan(setsOf('d4-1', 'was'));
    expect(setsOf('d5-1', 'prescription')).toBe(setsOf('d5-1', 'was'));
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
    client.from = ((table: string) => {
      if (table === 'program_reviews') throw new Error('relation does not exist');
      return from(table);
    }) as typeof client.from;
    expect((await getToday(client, USER, NOW)).weekReview).toEqual({ status: 'questions', areas: ['nutrition'] });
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
