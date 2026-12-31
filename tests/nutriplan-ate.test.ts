/**
 * «Hoy comí fuera»: la lista de «Más o menos», qué registros del diario son de cada
 * comida y cómo se explica lo que cambió. Sin red.
 */
import { describe, expect, test } from 'vitest';
import library from '../data/foods-usda.json';
import {
  ATE_NOTHING,
  ateFrom,
  ateTitle,
  doneOf,
  followDiary,
  logsOf,
  markAte,
  mergeLogs,
  passTime,
  restNote,
  type DayLog,
} from '../lib/nutriplan/ate';
import { AWAY, awayFor, awayItems, awayText, type AwayOption, type AwaySize } from '../lib/nutriplan/away';
import { buildDayMenu } from '../lib/nutriplan/menu';
import type { DayState } from '../lib/nutriplan/menu-day';
import { slotsFor } from '../lib/nutriplan/plan';
import type { Done, MenuMeal, NutriAnswers, SlotId } from '../lib/nutriplan/types';
import { VALUES } from '../lib/nutriplan/values';
import { nutriMarkSchema, nutriMealLogSchema } from '../lib/validation/nutriplan';
import { context, profile } from './nutriplan-menus';

const SIZES: AwaySize[] = [0, 1, 2];
const option = (id: string) => AWAY.find((o) => o.id === id)!;
const kcalOf = (o: AwayOption, size: AwaySize) =>
  awayItems(o, size).reduce((sum, { slug, grams }) => sum + (VALUES.get(slug)!.kcal * grams) / 100, 0);

describe('«Más o menos»', () => {
  test('todo está en la biblioteca y el servidor lo acepta', () => {
    const known = new Set(library.map((f) => f.slug));
    for (const o of AWAY) {
      for (const size of SIZES) {
        const items = awayItems(o, size);
        expect(items.length, o.id).toBeGreaterThan(0);
        for (const { slug } of items) expect(known.has(slug), slug).toBe(true);
        const body = { date: '2026-12-28', meal: 'comida', items, requestId: '8b0f3a55-6f43-4d0e-9d6c-0a9f3f0c2a11' };
        expect(nutriMealLogSchema.safeParse(body).success, `${o.id} ${size}`).toBe(true);
      }
    }
    expect(new Set(AWAY.map((o) => o.id)).size).toBe(AWAY.length);
  });

  test('un taco no se puede marcar como alimento del menú, ni registrar algo inventado', () => {
    const planId = '8b0f3a55-6f43-4d0e-9d6c-0a9f3f0c2a11';
    expect(nutriMarkSchema.safeParse({ planId, slug: 'taco-carne', list: 'favorites', on: true }).success).toBe(false);
    const items = [{ slug: 'taco-de-unicornio', grams: 100 }];
    expect(nutriMealLogSchema.safeParse({ date: '2026-12-28', meal: 'comida', items, requestId: planId }).success).toBe(false);
  });

  test('poco, normal y mucho van subiendo, y una comida normal parece una comida', () => {
    for (const o of AWAY) {
      const [small, normal, big] = SIZES.map((size) => kcalOf(o, size));
      expect(small, o.id).toBeLessThan(normal);
      expect(normal, o.id).toBeLessThan(big);
      if (o.when.includes('main')) {
        expect(normal, o.id).toBeGreaterThan(300);
        expect(normal, o.id).toBeLessThan(1700);
      }
    }
    // Lo que pesan de verdad: 94 % de los platos de restaurante pasan de 600 kcal.
    const heavy = AWAY.filter((o) => o.when.includes('main') && kcalOf(o, 1) >= 600);
    expect(heavy.length).toBeGreaterThanOrEqual(9);
  });

  test('se lee como lo diría una persona', () => {
    expect(SIZES.map((size) => awayText(option('tacos'), size))).toEqual([
      '2 tacos de carne, 1 refresco',
      '4 tacos de carne, 1 refresco',
      '6 tacos de carne, 1 refresco',
    ]);
    expect(awayText(option('torta'), 0)).toBe('1/2 torta, 1 refresco');
    expect(awayText(option('torta'), 2)).toBe('1 1/2 tortas, 1 refresco');
    // Sin papas cuando comió poco.
    expect(awayText(option('hamburguesa'), 0)).toBe('1 hamburguesa, 1 refresco');
    expect(awayItems(option('hamburguesa'), 0).map((i) => i.slug)).not.toContain('papas-fritas');
  });

  test('cada comida y cada forma de comer tienen de dónde elegir', () => {
    const slots: SlotId[] = ['desayuno', 'media-manana', 'comida', 'tarde', 'cena', 'noche'];
    for (const slot of slots) {
      const all = awayFor(slot, 'omnivore').map((o) => o.id);
      expect(all.length, slot).toBeGreaterThanOrEqual(8);
      const vegan = awayFor(slot, 'vegan');
      expect(vegan.length, slot).toBeGreaterThanOrEqual(1);
      expect(vegan.every((o) => o.diet === 'vegan')).toBe(true);
      expect(awayFor(slot, 'vegetarian').some((o) => o.diet === 'omnivore' || o.diet === 'pescatarian')).toBe(false);
    }
    expect(awayFor('comida', 'pescatarian').map((o) => o.id)).toContain('coctel');
    expect(awayFor('comida', 'vegetarian').map((o) => o.id)).not.toContain('coctel');
    expect(awayFor('desayuno', 'omnivore').map((o) => o.id)).not.toContain('fiesta');
  });
});

const log = (clientId: string, meal: DayLog['meal'], over: Partial<DayLog> = {}): DayLog => ({
  clientId,
  meal,
  foodName: 'Taco de carne (pastor, bistec, suadero)',
  servingG: 100,
  servings: 3,
  kcal: 729,
  proteinG: 33.3,
  carbsG: 60,
  fatG: 38.1,
  ...over,
});
const answers = (over: object = {}): NutriAnswers => profile(over);
/** Cuatro comidas: cada una con su nombre en el diario. */
const four = slotsFor(answers());
/** Seis: media mañana, tarde y noche comparten nombre. */
const six = slotsFor(answers({ meals: 6, trainTime: 'varies' }));
const slotOf = (slots: typeof four, id: SlotId) => slots.find((s) => s.id === id)!;

describe('qué registros son de cada comida', () => {
  test('en la comida, todo lo que diga Comida en el diario', () => {
    const logs = [log('a', 'comida'), log('b', 'cena'), log('c', 'comida')];
    expect(logsOf(slotOf(four, 'comida'), four, logs).map((l) => l.clientId)).toEqual(['a', 'c']);
  });

  test('entre colaciones, los suyos; o los que no son de la otra', () => {
    const shared = six.filter((s) => s.meal === 'snack').map((s) => s.id);
    expect(shared.length).toBeGreaterThan(1);
    const [first, second] = shared.map((id) => slotOf(six, id));
    const logs = [log('a', 'snack'), log('b', 'snack'), log('c', 'snack')];
    const ids = (...args: Parameters<typeof logsOf>) => logsOf(...args).map((l) => l.clientId);
    expect(ids(first, six, logs)).toEqual(['a', 'b', 'c']);
    // «b» se registró desde el menú en la segunda.
    const fromMenu = new Map([['b', second.id]]);
    expect(ids(first, six, logs, {}, fromMenu)).toEqual(['a', 'c']);
    expect(ids(second, six, logs, {}, fromMenu)).toEqual(['a', 'b', 'c']);
    const ate = { [first.id]: { ...ATE_NOTHING, ids: ['a'] } };
    expect(ids(first, six, logs, ate)).toEqual(['a']);
    expect(ids(second, six, logs, ate)).toEqual(['b', 'c']);
  });
});

describe('decir que fue otra cosa', () => {
  const logs = [log('d', 'desayuno'), log('c', 'comida'), log('n', 'cena')];
  const eaten = (state: DayState) => Object.fromEntries(Object.entries(state.ate ?? {}).map(([slot, a]) => [slot, a.ids]));

  test('cuenta esa comida y las de antes que ya anotó; las de después, no', () => {
    expect(eaten(markAte({}, 'comida', four, logs))).toEqual({ desayuno: ['d'], comida: ['c'] });
    expect(eaten(markAte({}, 'desayuno', four, logs))).toEqual({ desayuno: ['d'] });
    expect(eaten(markAte({}, 'comida', four, [log('c', 'comida')]))).toEqual({ comida: ['c'] });
  });

  test('lo registrado del menú y lo que ya había dicho se quedan', () => {
    const logged = { desayuno: {} as MenuMeal };
    expect(eaten(markAte({ logged }, 'comida', four, logs))).toEqual({ comida: ['c'] });
    expect(eaten(markAte({ ate: { desayuno: ATE_NOTHING } }, 'comida', four, logs))).toEqual({ desayuno: [], comida: ['c'] });
  });

  test('«No comí nada» también cuenta lo que ya anotó antes', () => {
    expect(eaten(markAte({}, 'cena', four, logs.slice(0, 2), undefined, true))).toEqual({ desayuno: ['d'], comida: ['c'], cena: [] });
  });

  test('sin nada en el diario no inventa que comió', () => {
    expect(eaten(markAte({}, 'comida', four, []))).toEqual({});
    expect(eaten(markAte({ ate: { comida: ATE_NOTHING } }, 'comida', four, logs))).toEqual({ desayuno: ['d'], comida: ['c'] });
  });

  test('lo dicho en una colación es de esa, aunque la de antes no se haya registrado', () => {
    const shared = six.filter((s) => s.meal === 'snack').map((s) => s.id);
    const second = shared[1];
    expect(eaten(markAte({}, second, six, [log('tacos', 'snack')]))).toEqual({ [second]: ['tacos'] });
    // Ni cambia lo que ya comió antes de esa hora.
    expect(eaten(markAte({}, second, six, [log('tacos', 'snack'), log('c', 'comida')]))).toEqual({ [second]: ['tacos'], comida: ['c'] });
  });

  test('a cierta hora, lo que no registró ya pasó y se cuenta como venía', () => {
    const at = (hour: number, state: DayState = {}) => passTime(state, six, hour).asPlanned;
    expect(at(9)).toEqual([]);
    expect(at(13)).toEqual(['desayuno']);
    expect(at(18)).toEqual(['desayuno', 'media-manana']);
    expect(at(20)).toEqual(['desayuno', 'media-manana', 'comida']);
    // La cena nunca: siempre puede faltar.
    expect(at(23)).toEqual(['desayuno', 'media-manana', 'comida', 'tarde']);
    expect(passTime({}, four, 23).asPlanned).not.toContain('media-manana');
    // Lo que ya había pasado no vuelve a faltar.
    expect(at(1, { asPlanned: ['comida'] })).toEqual(['comida']);
  });

  test('dos colaciones no se reparten el mismo registro', () => {
    const [first, second] = six.filter((s) => s.meal === 'snack').map((s) => s.id);
    const snacks = [log('a', 'snack'), log('b', 'snack')];
    const once = markAte({}, first, six, [snacks[0]]);
    expect(eaten(once)).toEqual({ [first]: ['a'] });
    expect(eaten(markAte(once, second, six, snacks))).toEqual({ [first]: ['a'], [second]: ['b'] });
    // La primera salió del menú: lo suyo no es de la segunda.
    const menu = markAte({ logged: { [first]: {} as MenuMeal } }, second, six, snacks, new Map([['a', first]]));
    expect(eaten(menu)).toEqual({ [second]: ['b'] });
  });
});

describe('el diario manda', () => {
  const state: DayState = { ate: { comida: ateFrom([log('a', 'comida'), log('b', 'comida')]) } };

  test('suma lo que llevaron y se queda con nombres y gramos', () => {
    expect(state.ate!.comida).toEqual({
      ids: ['a', 'b'],
      foods: Array(2).fill({ name: 'Taco de carne (pastor, bistec, suadero)', grams: 300 }),
      macros: { kcal: 1458, proteinG: 66.6, carbsG: 120, fatG: 76.2 },
    });
  });

  test('lo corregido, lo agregado y lo borrado allá se nota aquí', () => {
    const fixed = followDiary(state, four, [log('a', 'comida', { servings: 1, kcal: 243 }), log('z', 'comida', { kcal: 100 })]);
    expect(fixed.ate!.comida!.macros.kcal).toBe(343);
    expect(fixed.ate!.comida!.ids).toEqual(['a', 'z']);
    expect(followDiary(state, four, [log('x', 'cena')]).ate).toEqual({});
  });

  test('«No comí nada» se queda, salvo que después anote algo en esa comida', () => {
    const skipped: DayState = { ate: { desayuno: ATE_NOTHING } };
    expect(followDiary(skipped, four, []).ate).toEqual({ desayuno: ATE_NOTHING });
    expect(followDiary(skipped, four, [log('a', 'desayuno')]).ate!.desayuno!.ids).toEqual(['a']);
  });

  test('lo recién anotado se suma una vez, aunque el diario ya lo trajera', () => {
    const merged = mergeLogs([log('a', 'comida'), log('b', 'cena')], [log('a', 'comida', { kcal: 1 }), log('c', 'comida')]);
    expect(merged.map((l) => [l.clientId, l.kcal])).toEqual([['b', 729], ['a', 1], ['c', 729]]);
  });

  test('una comida que ya no está en el plan se olvida', () => {
    expect(followDiary({ ate: { noche: ATE_NOTHING } }, four, []).ate).toEqual({});
    expect(followDiary({}, four, [log('a', 'comida')])).toEqual({});
  });

  test('doneOf: lo que el menú necesita, o nada', () => {
    const macros = { kcal: 500, proteinG: 30, carbsG: 50, fatG: 20 };
    const logged = { desayuno: { macros } } as DayState['logged'];
    expect(doneOf({})).toBeUndefined();
    expect(doneOf({ ate: {}, logged })).toBeUndefined();
    expect(doneOf({ ...state, logged, asPlanned: ['desayuno'] })).toEqual({
      ate: { comida: state.ate!.comida!.macros },
      logged: { desayuno: macros },
      asPlanned: ['desayuno'],
    });
  });
});

describe('cómo se dice', () => {
  const names = (...list: string[]) =>
    ateTitle({ ...ATE_NOTHING, foods: list.map((name) => ({ name, grams: 100 })) }).replaceAll('\u00a0', ' ');

  test('el título, corto', () => {
    expect(names('Taco de carne (pastor, bistec, suadero)')).toBe('Taco de carne');
    expect(names('Taco de carne (pastor)', 'Refresco de cola')).toBe('Taco de carne · Refresco de cola');
    expect(names('Pizza de queso, de restaurante', 'Refresco de cola', 'Flan casero', 'Té')).toBe('Pizza de queso · Refresco de cola · 2 más');
    expect(names('(raro)')).toBe('(raro)');
    expect(names()).toBe('No comiste nada');
  });

  const day = context(answers({ method: 'mexican', knownText: '3040' }));
  const ate = (slot: SlotId, kcal: number): Done => ({
    ate: { [slot]: { kcal, proteinG: kcal * 0.045, carbsG: kcal * 0.11, fatG: kcal * 0.042 } },
    logged: {},
  });
  const note = (done: Done, over: Partial<NutriAnswers> = {}, assumed: string[] = []) => {
    const a = { ...day.answers, ...over };
    return restNote(buildDayMenu({ ...day, answers: a, done }), day.target, a, assumed);
  };
  const words = (n: ReturnType<typeof note>) => [n.title, ...n.changes.map((c) => `${c.label}: ${c.text}`), ...n.notes].join(' ');

  test('dice cuánto lleva ahora y cuánto llevaba', () => {
    const { title, changes, notes } = note(ate('comida', 1100));
    expect(title).toBe('Acomodé lo que falta');
    expect(changes.map((c) => c.label)).toContain('Cena');
    for (const { text } of changes) {
      expect(text).toMatch(/^\d[\d,]* kcal \(eran \d[\d,]*\)$/);
      const [now, before] = text.match(/[\d,]+/g)!.map((n) => Number(n.replace(',', '')));
      expect(now).toBeLessThan(before);
    }
    expect(notes).toEqual(['Mañana sigue tu menú normal.']);
  });

  test('si lo que cambió fue la proteína, lo dice así', () => {
    const lunch = buildDayMenu(day).meals.find((m) => m.slot === 'comida')!.macros;
    const done: Done = { ate: { comida: { ...lunch, proteinG: 8 } }, logged: {} };
    const texts = note(done).changes.map((c) => c.text);
    expect(texts.some((text) => /^\d+ g de proteína \(eran \d+\)$/.test(text))).toBe(true);
    expect(note(done, { tracking: 'portions' }).changes.map((c) => c.text)).toContain('más proteína');
  });

  test('lo que no cabe se dice, repartido en la semana, y no se pasa a mañana', () => {
    const [text] = note(ate('comida', 2400)).notes;
    expect(text).toMatch(/^El día queda unas [\d,]+ kcal arriba de tu meta: en la semana son \d+ al día\. No las compenses mañana\.$/);
    const [over, perDay] = [...text.matchAll(/[\d,]+/g)].map((m) => Number(m[0].replace(',', '')));
    expect(Math.abs(over / 7 - perDay)).toBeLessThanOrEqual(6);
  });

  test('si falta, invita a comer más; a quien quiere subir, a agregar algo', () => {
    const skipped: Done = { ate: { desayuno: ATE_NOTHING.macros, comida: ATE_NOTHING.macros }, logged: {} };
    expect(note(skipped).notes[0]).toMatch(/kcal abajo de tu meta\. Si te da hambre, sírvete más\.$/);
    // Sin nombrar alimentos: puede ser alérgico a ellos.
    expect(note(skipped, { goal: 'gain' }).notes[0]).toMatch(/kcal abajo de tu meta\. Agrega una colación\.$/);
  });

  test('si falta proteína lo dice, salvo que ya sobren calorías', () => {
    const lunch = buildDayMenu(day).meals.find((m) => m.slot === 'comida')!.macros;
    const poor = (kcal: number): Done => ({ ate: { comida: { ...lunch, kcal, proteinG: 0 } }, logged: {} });
    const line = /^A tu día le faltan unos (\d+) g de proteína: sirve más de la que lleven las comidas que quedan\.$/;
    const found = note(poor(lunch.kcal)).notes.map((text) => line.exec(text)?.[1]).filter(Boolean);
    expect(found).toHaveLength(1);
    const { totals } = buildDayMenu({ ...day, done: poor(lunch.kcal) });
    expect(Number(found[0])).toBe(Math.round(day.target.proteinG - totals.proteinG));
    expect(note(poor(lunch.kcal), { tracking: 'portions' }).notes).toContain(
      'A tu día le falta proteína: sirve más de la que lleven las comidas que quedan.',
    );
    expect(words(note(poor(2400)))).not.toMatch(/proteína:/);
    expect(words(note(poor(lunch.kcal), { gentle: true }))).not.toMatch(/proteína:/);
  });

  test('en la última comida, o con calma, no promete cambios', () => {
    expect(note(ate('cena', 1800)).title).toBe('Ya no queda comida que acomodar');
    expect(note(ate('cena', 0)).notes).toEqual(['Mañana sigue tu menú normal.']);
    const calm = note(ate('comida', 2000), { gentle: true });
    expect(calm.title).toBe('Lo que falta sigue igual');
    expect(calm.changes).toEqual([]);
    expect(calm.notes[0]).toBe('Tu plan va con calma: no recorto ni aumento nada.');
  });

  test('avisa qué comidas contó sin que las registrara', () => {
    expect(note(ate('comida', 1100), {}, ['Desayuno', 'Media mañana']).notes[0]).toBe(
      'Cuento lo del menú en: desayuno y media mañana. Si fue distinto, dilo en su tarjeta.',
    );
    expect(note(ate('cena', 1100), {}, ['Desayuno', 'Comida', 'Tarde']).notes[0]).toContain('desayuno, comida y tarde');
  });

  test('por porciones, ni una cifra; y nunca regaña', () => {
    const portions = { tracking: 'portions' } as const;
    const skipped: Done = { ate: { desayuno: ATE_NOTHING.macros, comida: ATE_NOTHING.macros }, logged: {} };
    const dinner = (done: Done) => note(done, portions).changes.find((c) => c.label === 'Cena')?.text;
    expect(dinner(ate('comida', 2400))).toBe('un poco menos');
    expect(dinner(skipped)).toBe('un poco más');
    const cases = [ate('comida', 1100), ate('comida', 2400), ate('desayuno', 0), ate('cena', 1800), ate('comida', 700), skipped];
    for (const done of cases) {
      for (const goal of ['lose', 'gain'] as const) {
        expect(words(note(done, { ...portions, goal }))).not.toMatch(/\d|kcal|gramo/);
        const all = words(note(done, { goal }));
        expect(all).not.toMatch(/te pasaste|exceso|culpa|demasiado|salt|trampa|undefined|NaN/i);
      }
    }
  });
});
