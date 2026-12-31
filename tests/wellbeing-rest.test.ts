/** Sueño y agua: las reglas puras, el store y lo que cambian en el entreno y la revisión. */
import { describe, expect, test } from 'vitest';
import { PUT as putWater } from '../app/api/water/route';
import { NUTRI_EVIDENCE } from '../lib/nutriplan/evidence';
import { prefillSet, type PrefillInput } from '../lib/sessions/planned';
import { suggestNext } from '../lib/sessions/suggest';
import { addDays } from '../lib/stats/calendar';
import { sleepLogSchema, waterSetSchema } from '../lib/validation/wellbeing';
import { SLEEP } from '../lib/weekly/join';
import { getWeek, submitWeek } from '../lib/weekly/store';
import type { Half, WeekAnswers, WeekReview } from '../lib/weekly/types';
import { drinkFirst, hoursText, roughNight, usualHours, waterOn, weekSleep, type Night } from '../lib/wellbeing/rest';
import { deleteSleep, getRest, getSleepLogs, logSleep, setWaterMl } from '../lib/wellbeing/store';
import { waterGoalOf } from '../lib/wellbeing/water';
import { fakeDb, type Row } from './fake-db';
import { ago, db, NOW, seed, TODAY, USER, type Setup } from './weekly-seed';

/** Noches terminando hoy (o `end` días antes): la última de la lista es la más reciente. */
const nights = (hours: number[], end = 0): Night[] =>
  hours.map((sleepHours, i) => ({ logDate: ago(end + hours.length - 1 - i), sleepHours }));

describe('mala noche', () => {
  const after = (usual: number, today: number) => roughNight(nights([usual, usual, usual, usual, today]), TODAY);

  test('menos de 6 h y 1.5 h o más bajo lo normal', () => {
    expect(after(8, 6)).toBeNull();
    expect(after(8, 5.9)).toBe(5.9);
    expect(after(7, 5.5)).toBe(5.5);
    expect(after(7, 5.75)).toBeNull();
  });

  test('sin saber lo normal, menos de 5 h', () => {
    expect(roughNight(nights([5]), TODAY)).toBeNull();
    expect(roughNight(nights([4.9]), TODAY)).toBe(4.9);
  });

  test('quien siempre duerme 4.5 h no queda frenado', () => {
    expect(after(4.5, 4.5)).toBeNull();
  });

  test('la de ayer no cuenta como hoy', () => {
    expect(roughNight(nights([8, 8, 8, 8, 3], 1), TODAY)).toBeNull();
  });

  test('con menos de 4 noches no hay normal ni semana', () => {
    expect(usualHours(nights([8, 8, 8], 1), TODAY)).toBeNull();
    expect(weekSleep(nights([5, 5, 5]), TODAY)).toBeNull();
    expect(weekSleep(nights([5, 5, 5, 5]), TODAY)).toEqual({ nights: 4, hours: 5, how: 'poor' });
    expect(weekSleep(nights([6, 6, 6, 6]), TODAY)?.how).toBe('fair');
    expect(weekSleep(nights([7, 7, 7, 7]), TODAY)?.how).toBe('good');
  });

  test('meta de agua, recordatorio y horas escritas', () => {
    const general = (kg: number | null) => waterGoalOf(kg, null, null).baseMl;
    expect([general(null), general(30), general(80), general(150)]).toEqual([2000, 1500, 2750, 3500]);
    const water = { days: [{ logDate: ago(1), ml: 500 }], goalMl: 2000 };
    expect(drinkFirst(water, 999)).toBe(true);
    expect(drinkFirst(water, 1000)).toBe(false);
    expect(drinkFirst(water, 0)).toBe(true);
    // A quien no la anota no se le recuerda.
    expect(drinkFirst({ ...water, days: [] }, 0)).toBe(false);
    expect([waterOn(water, ago(1)), waterOn(water, TODAY)]).toEqual([500, 0]);
    expect([hoursText(5.5), hoursText(7), hoursText(5.999)]).toEqual(['5\u00a0h\u00a030\u00a0min', '7\u00a0h', '6\u00a0h']);
  });
});

const night = (date: string, hours: number | null, updated: string): Row => ({
  id: `${date}-${updated}`, user_id: USER, log_date: date, sleep_hours: hours, readiness_score: null,
  updated_at: `${updated}T10:00:00Z`,
});

describe('guardar y leer', () => {
  test('con dos filas del mismo día corrige la más nueva y lee una sola noche', async () => {
    const { client, tables } = fakeDb({ sleep_logs: [
      night(TODAY, 4, ago(2)), night(TODAY, 5, ago(1)), night(ago(1), null, ago(1)),
    ] }, USER);
    expect(await getSleepLogs(client, USER, ago(5), TODAY)).toEqual([{ logDate: TODAY, sleepHours: 5, readinessScore: null }]);
    await logSleep(client, USER, { logDate: TODAY, sleepHours: 7 });
    expect(tables.sleep_logs).toHaveLength(3);
    expect((await getSleepLogs(client, USER, TODAY, TODAY))[0].sleepHours).toBe(7);
    await deleteSleep(client, USER, TODAY);
    expect(tables.sleep_logs.map((r) => r.log_date)).toEqual([ago(1)]);
  });

  test('repetir el total del día no lo suma', async () => {
    const { client, tables } = fakeDb({}, USER);
    await setWaterMl(client, USER, { logDate: TODAY, ml: 750 });
    expect(await setWaterMl(client, USER, { logDate: TODAY, ml: 750 })).toEqual({ logDate: TODAY, ml: 750 });
    expect(await setWaterMl(client, USER, { logDate: TODAY, ml: 0 })).toEqual({ logDate: TODAY, ml: 0 });
    expect(tables.water_logs).toHaveLength(1);
    await expect(setWaterMl(client, USER, { logDate: TODAY, ml: 10001 })).rejects.toThrow();
  });

  test('si otra petición crea el día al mismo tiempo, se actualiza', async () => {
    const { client, tables } = fakeDb({ water_logs: [] }, USER);
    const from = client.from.bind(client);
    client.from = ((table: string) =>
      Object.assign(from(table), {
        insert: () => {
          tables.water_logs.push({ id: 'otra', user_id: USER, log_date: TODAY, ml: 250 });
          const failed = { data: null, error: { code: '23505' } };
          return { select: () => ({ single: async () => failed }) };
        },
      })) as unknown as typeof client.from;
    expect(await setWaterMl(client, USER, { logDate: TODAY, ml: 500 })).toEqual({ logDate: TODAY, ml: 500 });
    expect(tables.water_logs).toHaveLength(1);
  });

  test('las rutas no aceptan fechas posteriores a mañana', async () => {
    const real = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
    expect(sleepLogSchema.safeParse({ logDate: addDays(real, 1), sleepHours: 7 }).success).toBe(true);
    expect(sleepLogSchema.safeParse({ logDate: addDays(real, 2), sleepHours: 7 }).success).toBe(false);
    expect(waterSetSchema.safeParse({ logDate: addDays(real, 2), ml: 0 }).success).toBe(false);
    const response = await putWater(new Request('http://x/api/water', { method: 'PUT', body: 'no' }));
    expect(response.status).toBe(400);
  });

  test('lo que ven Hoy y el entreno', async () => {
    const { client } = fakeDb({
      sleep_logs: [night(ago(15), 8, ago(15)), night(ago(14), 8, ago(14)), night(TODAY, 5, TODAY)],
      water_logs: [{ user_id: USER, log_date: ago(6), ml: 500 }, { user_id: USER, log_date: TODAY, ml: 250 }],
      body_weight_logs: [{ user_id: USER, log_date: ago(30), weight_kg: 60 }, { user_id: USER, log_date: ago(1), weight_kg: 80 }],
    }, USER);
    expect(await getRest(client, USER, NOW)).toEqual({
      nights: [{ logDate: ago(14), sleepHours: 8 }, { logDate: TODAY, sleepHours: 5 }],
      water: {
        days: expect.arrayContaining([{ logDate: TODAY, ml: 250 }]),
        goalMl: 2750, trainingMl: 0, source: 'general', stale: false,
      },
    });
    expect((await getRest(fakeDb({}, USER).client, USER, NOW)).water).toEqual({ days: [], goalMl: 2000, trainingMl: 0, source: 'general', stale: false });
  });
});

describe('entreno', () => {
  const input = {
    previous: [{ weightKg: 100, reps: 8, rir: 2 }], target: { repMin: 6, repMax: 8, rir: 2 }, equipment: ['barra'],
  };
  const prefill: PrefillInput = { ...input, today: [], lastSet: null, bodyweight: false };
  const amrap: PrefillInput = { ...prefill, planned: [{ reps: 5, rir: 1, weightKg: 100, amrap: true }] };

  test('tras una mala noche no sube', () => {
    expect(suggestNext(input)?.weightKg).toBeGreaterThan(100);
    expect(suggestNext({ ...input, rough: 4.5 })).toEqual({
      weightKg: 100, reps: 8, reason: `Dormiste ${hoursText(4.5)}: hoy repite el peso.`,
    });
    const short = { ...input, previous: [{ weightKg: 100, reps: 7, rir: 2 }] };
    expect(suggestNext({ ...short, rough: 4.5 })).toEqual(suggestNext(short));
  });

  test('en el programa el peso no cambia; en la serie «+» deja una', () => {
    expect(prefillSet({ ...prefill, rough: 4.5 }).weightKg).toBe(100);
    expect(prefillSet({ ...amrap, rough: 4.5 })).toMatchObject({
      weightKg: 100, reason: `Haz 5 o más, pero deja una en reserva: dormiste ${hoursText(4.5)}.`,
    });
    expect(prefillSet(amrap).reason).toMatch(/todas las repeticiones/);
  });

  test('si el video midió que viene fuerte, manda el video', () => {
    expect(prefillSet({ ...prefill, rough: 4.5, adjust: { change: 0.05, kg: 105, done: [] } }).weightKg).toBeGreaterThan(100);
  });
});

const slept = (hours: number, days = 4): Row[] =>
  Array.from({ length: days }, (_, i) => night(ago(i), hours, ago(i)));
const drank = (ml: number): Row[] =>
  [1, 2, 3, 4].map((i) => ({ id: `a${i}`, user_id: USER, log_date: ago(i), ml }));
const review = (setup: Setup, extra: Record<string, Row[]>) => db({ ...seed(setup), ...extra }).client;
const sent = (half: Half | null) => half && { id: half.id, week: half.week };
const submit = (client: ReturnType<typeof review>, view: WeekReview, answers: WeekAnswers) =>
  submitWeek(client, USER, { training: sent(view.training), nutrition: sent(view.nutrition), answers }, NOW);
const answers: WeekAnswers = {
  energy: 'good', motivation: 'high', stillSore: [], pain: [], timeOk: true,
  adherence: 'most', hunger: 'ok', waterShift: false, signs: [],
};
const hungry: WeekAnswers = { ...answers, hunger: 'high', obstacle: 'none' };
const ids = (view: WeekReview) => view.suggestions.map((one) => one.suggestion.id);

describe('revisión semanal', () => {
  const out = async (setup: Setup, extra: Record<string, Row[]>, said: WeekAnswers) => {
    const client = review(setup, extra);
    return submit(client, await getWeek(client, USER, NOW), said);
  };
  const cut = async (setup: Setup, hours: number, said: WeekAnswers) =>
    ids(await out(setup, { sleep_logs: slept(hours) }, { sleep: 'good', ...said })).includes('calories');

  test('con 4 noches no pregunta por el sueño y lo escribe', async () => {
    const view = await getWeek(review({}, { sleep_logs: slept(5), water_logs: drank(1200) }), USER, NOW);
    expect(view.ask).not.toContain('sleep');
    expect(view.ask).toContain('motivation');
    expect(view.facts.slice(-2)).toEqual([
      { id: 'sleep', text: `Dormiste ${hoursText(5)} en promedio (4 noches).` },
      { id: 'water', text: 'Tomaste 1.2\u00a0L de agua al día en promedio (4 días).' },
    ]);
    expect((await getWeek(review({}, { sleep_logs: slept(5, 3) }), USER, NOW)).ask).toContain('sleep');
  });

  test.each([['con entreno', {}], ['solo comida', { weeks: 0 }]] as const)(
    'dormir mal hace esperar el recorte, %s',
    async (_name, setup) => {
      const said: WeekAnswers = { ...hungry, strength: 'same' };
      expect(await cut(setup, 5, said)).toBe(false);
      expect(await cut(setup, 5, { ...answers, energy: 'poor', strength: 'same' })).toBe(false);
      expect(await cut(setup, 7.5, said)).toBe(true);
    },
  );

  test('las noches anotadas mandan sobre lo contestado', async () => {
    expect(ids(await out({}, { sleep_logs: slept(5) }, { ...hungry, sleep: 'good' }))).toContain(SLEEP);
  });

  test('si no se pueden leer las noches ni el agua, la revisión sale igual', async () => {
    const client = review({}, {});
    const from = client.from.bind(client);
    client.from = ((table: string) => {
      if (table === 'sleep_logs' || table === 'water_logs') throw new Error('sin tabla');
      return from(table);
    }) as typeof client.from;
    expect((await getWeek(client, USER, NOW)).ask).toContain('sleep');
  });

  const tip = async (setup: Setup, ml: number, said: WeekAnswers = hungry) =>
    ids(await out(setup, { water_logs: drank(ml) }, { sleep: 'good', ...said })).includes('water');

  test('el consejo de agua sale solo cuando toca', async () => {
    expect(await tip({}, 1000)).toBe(true);
    expect(await tip({ eats: { tracking: 'portions' } }, 1000)).toBe(true);
    expect(await tip({}, 2500)).toBe(false);
    expect(await tip({}, 1000, answers)).toBe(false);
    expect(await tip({ eats: { noCut: true } }, 1000)).toBe(false);
    expect(await tip({}, 1000, { ...hungry, signs: ['dizzy'] })).toBe(false);
    expect(await tip({ eats: { goal: 'gain' } }, 1000)).toBe(false);
  });

  test('ni a quien ya adelgazó de más, ni tras una señal de la revisión anterior', async () => {
    // Empezó con peso de sobra y hoy está muy delgado: manda el de hoy.
    const thin = [0, 2, 4, 6].map((days) => ({ id: `w${days}`, user_id: USER, log_date: ago(days), weight_kg: 58 }));
    const said = { ...hungry, sleep: 'good' as const };
    const base = { water_logs: drank(1000) };
    expect(ids(await out({ eats: { heightCm: 175, weightKg: 80 } }, base, said))).toContain('water');
    expect(ids(await out({ eats: { heightCm: 175, weightKg: 80 } }, { ...base, body_weight_logs: thin }, said))).not.toContain('water');

    const setup: Setup = {};
    const rows = seed(setup).nutrition_reviews as Row[];
    const flagged = rows.map((row, i) =>
      i === rows.length - 1 ? { ...row, suggestions: [{ id: 'consult', kind: 'consult', title: 'x', reason: { title: 'x', text: 'x', evidence: [] } }] } : row);
    expect(ids(await out({}, base, said))).toContain('water');
    expect(ids(await out({}, { ...base, nutrition_reviews: flagged }, said))).not.toContain('water');
  });

  test('cita estudios que existen', () => {
    for (const id of ['dennis-2010', 'chen-2024', 'nedeltcheva-2010'] as const) {
      expect(NUTRI_EVIDENCE[id].url).toMatch(/^https:\/\/doi\.org\//);
    }
  });
});
