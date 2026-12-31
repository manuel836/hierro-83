/** Copias de los datos: hacer la del día, comparar y recuperar. */
import { gunzipSync, gzipSync } from 'node:zlib';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { openCopy, packCopy } from '../lib/backup/file';
import type { Copy } from '../lib/backup/plan';
import type { Shelf } from '../lib/backup/shelf';
import { compare, makeBackup, restore } from '../lib/backup/store';
import { GROUPS, TABLES, type Group, type Row } from '../lib/backup/tables';
import type { DbClient } from '../lib/db/client';
import { exportMe } from '../lib/import/strong';
import { backupDaySchema, backupGroupsSchema } from '../lib/validation/backup';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ME = id(1);
const NEW_ME = id(2);
const COACH = id(3);
const SQUAT = id(10);
const EGG = id(11);
const OWN_EX = id(12);
const OWN_FOOD = id(13);
const TEMPLATE = id(20);
const PROGRAM = id(21);
const DAY = id(22);
const SESSION = id(30);
const SET = id(31);
const SET_2 = id(32);
const LOG = id(40);
const MEAL = id(41);
const PLAN = id(42);
const AT = '2026-12-20T17:00:00+00:00';
const NOW = new Date('2026-12-31T18:00:00Z');

type Tables = Record<string, Row[]>;
type Fault = (table: string, op: string, rows: Row[]) => { code: string } | null;

/** Lo que las copias usan de PostgREST, con sus llaves: una repetida se ignora solo si es la primaria. */
function fakeDb(seed: Tables) {
  const tables: Tables = structuredClone(seed);
  const calls: { table: string; op: string; count: number }[] = [];
  const state: { fault: Fault } = { fault: () => null };
  const from = (table: string) => {
    const rows = (tables[table] ??= []);
    let op = 'select';
    let given: Row[] = [];
    let patch: Row = {};
    let keys: string[] = [];
    let window: [number, number] | null = null;
    let sorted = false;
    const filters: ((row: Row) => boolean)[] = [];
    const run = async () => {
      calls.push({ table, op, count: given.length });
      const error = state.fault(table, op, given);
      if (error) return { data: null, error };
      if (op === 'insert') rows.push(...given.map((row, i) => ({ id: id(900_000 + rows.length + i), ...row })));
      if (op === 'upsert') {
        const { key } = TABLES.find((known) => known.table === table)!;
        for (const row of given) {
          if (rows.some((old) => keys.every((column) => old[column] === row[column]))) continue;
          if (key?.length && rows.some((old) =>
            old.user_id === row.user_id && key.every((column) => row[column] != null && old[column] === row[column]))) {
            return { data: null, error: { code: '23505' } };
          }
          rows.push({ ...row });
        }
      }
      const found = rows.filter((row) => filters.every((filter) => filter(row)));
      if (sorted) found.sort((a, b) => (String(a.id) < String(b.id) ? -1 : 1));
      if (op === 'update') for (const row of found) Object.assign(row, patch);
      if (op === 'delete') tables[table] = rows.filter((row) => !found.includes(row));
      return { data: structuredClone(window ? found.slice(window[0], window[1] + 1) : found), error: null };
    };
    const query = {
      select: () => query,
      order: (column: string) => ((sorted ||= column === 'id'), query),
      gt: (column: string, value: string) => (filters.push((row) => String(row[column]) > value), query),
      limit: (count: number) => ((window = [0, count - 1]), query),
      is: (column: string, value: null) => (filters.push((row) => (row[column] ?? null) === value), query),
      eq: (column: string, value: unknown) => (filters.push((row) => row[column] === value), query),
      in: (column: string, values: unknown[]) => (filters.push((row) => values.includes(row[column])), query),
      or: (text: string) => {
        const parts = text.split(',').map((part) => part.split('.'));
        filters.push((row) =>
          parts.some(([column, how, value]) => (how === 'is' ? row[column] == null : row[column] === value)));
        return query;
      },
      range: (first: number, end: number) => ((window = [first, end]), query),
      insert: (row: Row | Row[]) => ((op = 'insert'), (given = [row].flat()), query),
      upsert: (list: Row[], options: { onConflict: string }) =>
        ((op = 'upsert'), (given = list), (keys = options.onConflict.split(',')), query),
      update: (change: Row) => ((op = 'update'), (patch = change), query),
      delete: () => ((op = 'delete'), query),
      then: (resolve: (value: unknown) => void, reject: (error: unknown) => void) => run().then(resolve, reject),
    };
    return query;
  };
  return { db: { from } as unknown as DbClient, tables, calls, state };
}

function fakeShelf() {
  const files = new Map<string, Uint8Array>();
  const log: string[] = [];
  const shelf: Shelf = {
    days: async () => (log.push('days'), [...files.keys()].sort().reverse()),
    read: async (day) => files.get(day) ?? null,
    write: async (day, bytes) => {
      log.push('write');
      if (files.has(day)) return false;
      files.set(day, bytes);
      return true;
    },
    drop: async (gone) => gone.forEach((day) => files.delete(day)),
    removeAll: async () => files.clear(),
  };
  return { shelf, files, log };
}

const LIBRARY: Tables = {
  exercises: [
    { id: SQUAT, user_id: null, slug: 'squat', name: 'Sentadilla' },
    { id: id(14), user_id: null, slug: 'bench-press', name: 'Press de banca' },
  ],
  foods: [{ id: EGG, user_id: null, slug: 'huevo', name: 'Huevo', hidden_at: null }],
};

const setRow = (n: number, over: Row = {}): Row => ({
  id: id(n), client_id: id(1000 + n), session_id: SESSION, user_id: ME, exercise_id: SQUAT, set_index: 0,
  weight_kg: 100, reps: 5, is_warmup: false, is_pr: false, video_url: null, deleted_at: null, created_at: AT,
  ...over,
});

/** Una cuenta con algo en cada tabla. */
const FULL: Tables = {
  profiles: [{ id: ME, name: 'Ana', email: 'ana@example.com', units: 'kg', gym_profile: { unavailable: ['hack'] } }],
  exercises: [...LIBRARY.exercises, { id: OWN_EX, user_id: ME, slug: null, name: 'Mío' }],
  foods: [
    ...LIBRARY.foods,
    { id: OWN_FOOD, user_id: ME, slug: null, name: 'Galleta', barcode: '750', hidden_at: null },
  ],
  workout_templates: [{ id: TEMPLATE, user_id: ME, name: 'Día A' }],
  template_exercises: [
    { id: id(50), template_id: TEMPLATE, exercise_id: SQUAT, position: 0 },
    { id: id(51), template_id: TEMPLATE, exercise_id: OWN_EX, position: 1 },
    // El mismo ejercicio dos veces: la base lo permite.
    { id: id(52), template_id: TEMPLATE, exercise_id: SQUAT, position: 2 },
  ],
  programs: [
    { id: PROGRAM, user_id: ME, coach_id: COACH, slug: 'x', status: 'active', config: { ref: TEMPLATE } },
    // El que ella le puso a otra persona como coach.
    { id: id(23), user_id: COACH, coach_id: ME, slug: null, status: 'active', name: 'De otra persona' },
  ],
  program_days: [
    { id: DAY, program_id: PROGRAM, week: 1, day: 1, template_id: TEMPLATE, prescription: [{ exercise: OWN_EX }] },
    { id: id(24), program_id: id(23), week: 1, day: 1, template_id: null, prescription: [] },
  ],
  program_reviews: [{ id: id(25), user_id: ME, program_id: PROGRAM, week: 1 }],
  lift_goals: [{ user_id: ME, lift: 'squat', target_kg: 180 }],
  water_profiles: [{ user_id: ME, answers: { doctor: null } }],
  workout_sessions: [{
    id: SESSION, client_id: SESSION, user_id: ME, template_id: TEMPLATE, program_day_id: DAY,
    status: 'completed', started_at: AT, ended_at: AT, deleted_at: null,
  }],
  session_exercises: [{ id: id(33), session_id: SESSION, exercise_id: SQUAT, planned_sets: [] }],
  sets: [setRow(31), setRow(32, { exercise_id: OWN_EX, set_index: 1 })],
  session_feedback: [{ session_id: SESSION, user_id: ME, feedback: {} }],
  cardio_logs: [{ id: id(34), user_id: ME, session_id: SESSION, log_date: '2026-12-20' }],
  technique_sets: [{ id: id(35), user_id: ME, client_id: id(36), set_client_id: id(1031) }],
  food_logs: [
    { id: LOG, client_id: id(43), user_id: ME, food_id: OWN_FOOD, log_date: '2026-12-20', deleted_at: null },
    { id: id(44), client_id: id(45), user_id: ME, food_id: EGG, log_date: '2026-12-20', deleted_at: null },
  ],
  favorite_foods: [{ user_id: ME, food_id: OWN_FOOD }],
  saved_meals: [{ id: MEAL, user_id: ME, name: 'Desayuno' }],
  saved_meal_items: [{ id: id(46), meal_id: MEAL, food_id: OWN_FOOD, servings: 1 }],
  nutrition_targets: [{ id: id(47), user_id: ME, applies_to: 'default', kcal: 2000 }],
  nutrition_plans: [{ id: PLAN, user_id: ME, status: 'active' }],
  nutrition_reviews: [{ id: id(48), user_id: ME, plan_id: PLAN, week: 1 }],
  shop_prices: [{ id: id(49), client_id: id(53), user_id: ME, good: 'huevo' }],
  shop_prefs: [{ user_id: ME, prefs: {} }],
  body_weight_logs: [{ id: id(60), user_id: ME, log_date: '2026-12-20', weight_kg: 80 }],
  body_measurements: [{ id: id(61), user_id: ME, log_date: '2026-12-20', metric: 'cintura', value_cm: 80 }],
  sleep_logs: [{ id: id(62), user_id: ME, log_date: '2026-12-20', sleep_hours: 8 }],
  water_logs: [{ id: id(63), user_id: ME, log_date: '2026-12-20', ml: 500 }],
  personal_records: [],
  progress_photos: [{ id: id(64), user_id: ME, storage_path: `${ME}/foto.jpg` }],
  coach_clients: [{ id: id(65), coach_id: COACH, client_id: ME, status: 'active' }],
  session_reviews: [{ id: id(66), coach_id: COACH, client_id: ME, feedback: 'secreto-del-coach' }],
  check_ins: [{ id: id(67), coach_id: COACH, client_id: ME, answers: { nota: 'secreto-del-coach' } }],
  coach_messages: [{ id: id(68), coach_client_id: id(65), sender_id: COACH, body: 'secreto-del-coach' }],
  ai_access: [{ user_id: ME }],
  ai_use: [{ user_id: ME, day: '2026-12-20', task: 'food', uses: 1 }],
};

async function copyOf(seed: Tables, userId = ME): Promise<Copy> {
  const { shelf, files } = fakeShelf();
  await makeBackup(fakeDb(seed).db, userId, shelf, NOW);
  return openCopy([...files.values()][0]);
}

const counts = async (db: DbClient, copy: Copy, userId = ME) =>
  Object.fromEntries((await compare(db, userId, copy)).groups.map(({ id: group, missing }) => [group, missing]));
const NONE = { entrenos: 0, rutinas: 0, comida: 0, cuerpo: 0 };
/** Lo que está en la base, sin lo que solo depende del orden ni los récords. */
const contents = (tables: Tables) =>
  Object.fromEntries(
    TABLES.map(({ table }) => [
      table,
      (tables[table] ?? [])
        .map((row) => JSON.stringify(Object.entries({ ...row, is_pr: null }).sort()))
        .sort(),
    ]),
  );

let copy: Copy;
beforeEach(async () => {
  copy = await copyOf(FULL);
});

describe('hacer la copia', () => {
  test('una sola al día, y si ya está ni lee la base', async () => {
    const { db, calls } = fakeDb(FULL);
    const { shelf, files, log } = fakeShelf();
    expect(await makeBackup(db, ME, shelf, NOW)).toEqual({ day: '2026-12-31', made: true });
    const reads = calls.length;
    expect(await makeBackup(db, ME, shelf, NOW)).toEqual({ day: '2026-12-31', made: false });
    expect(calls).toHaveLength(reads);
    // Una sola lista por copia: la poda usa la que ya se leyó.
    expect(log).toEqual(['days', 'write', 'days']);
    expect([...files.keys()]).toEqual(['2026-12-31']);
  });

  test('el día es el de México', async () => {
    const { shelf } = fakeShelf();
    const late = new Date('2027-01-01T03:00:00Z');
    expect((await makeBackup(fakeDb(FULL).db, ME, shelf, late)).day).toBe('2026-12-31');
  });

  test('sin nada propio no guarda nada', async () => {
    const { shelf, files } = fakeShelf();
    const { db } = fakeDb({ ...LIBRARY, profiles: [{ id: ME, name: 'Ana', gym_profile: {} }] });
    expect((await makeBackup(db, ME, shelf, NOW)).made).toBe(false);
    expect(files.size).toBe(0);
  });

  test('quita las que sobran, y si eso falla la copia cuenta igual', async () => {
    const { shelf, files } = fakeShelf();
    for (let i = 1; i <= 28; i += 1) files.set(`2026-11-${String(i).padStart(2, '0')}`, new Uint8Array());
    await makeBackup(fakeDb(FULL).db, ME, shelf, NOW);
    expect(files.has('2026-12-31')).toBe(true);
    expect(files.has('2026-11-28')).toBe(true);
    expect(files.has('2026-11-10')).toBe(false);

    const broken = fakeShelf();
    for (let i = 1; i <= 28; i += 1) broken.files.set(`2026-11-${String(i).padStart(2, '0')}`, new Uint8Array());
    broken.shelf.drop = async () => Promise.reject(new Error('caído'));
    expect((await makeBackup(fakeDb(FULL).db, ME, broken.shelf, NOW)).made).toBe(true);
  });

  test('no lleva nada del coach, ni fotos, ni IA, ni el correo', () => {
    const text = JSON.stringify(copy);
    expect(text).not.toContain('secreto-del-coach');
    expect(text).not.toContain(COACH);
    expect(text).not.toContain('De otra persona');
    expect(text).not.toContain('ana@example.com');
    expect(Object.keys(copy).sort()).toEqual(
      ['userId', 'exportedAt', 'library', 'profile', ...TABLES.map(({ field }) => field)].sort(),
    );
    expect(copy.profile).toEqual({ name: 'Ana', units: 'kg', gym_profile: { unavailable: ['hack'] } });
    // Solo la parte de la biblioteca que usa.
    expect(copy.library).toEqual({
      exercises: [{ id: SQUAT, slug: 'squat', name: 'Sentadilla' }],
      foods: [{ id: EGG, slug: 'huevo', name: 'Huevo' }],
    });
  });

  test('dos veces a la vez, una sola copia', async () => {
    const { db } = fakeDb(FULL);
    const { shelf, log } = fakeShelf();
    const both = await Promise.all([makeBackup(db, ME, shelf, NOW), makeBackup(db, ME, shelf, NOW)]);
    expect(both.map(({ made }) => made)).toEqual([true, true]);
    expect(log).toEqual(['days', 'write']);
  });

  test('si la lista decía que no había y sí había, cuenta como hecha', async () => {
    const { shelf, files } = fakeShelf();
    files.set('2026-12-31', new Uint8Array([1]));
    shelf.days = async () => [];
    expect(await makeBackup(fakeDb(FULL).db, ME, shelf, NOW)).toEqual({ day: '2026-12-31', made: false });
    expect(files.get('2026-12-31')).toEqual(new Uint8Array([1]));
  });

  test('si borró su cuenta a media copia, no la deja suelta', async () => {
    const { db, tables } = fakeDb(FULL);
    const { shelf, files } = fakeShelf();
    const { write } = shelf;
    shelf.write = async (day, bytes) => ((tables.profiles.length = 0), write(day, bytes));
    expect((await makeBackup(db, ME, shelf, NOW)).made).toBe(false);
    expect(files.size).toBe(0);
  });

  test('un borrado a media lectura no se salta filas', async () => {
    const many = Array.from({ length: 1100 }, (_, i) => setRow(5000 + i));
    const { db, tables, state } = fakeDb({ ...FULL, sets: many });
    let reads = 0;
    state.fault = (table) => {
      if (table === 'sets' && (reads += 1) === 2) tables.sets.splice(0, 10);
      return null;
    };
    const { sets } = await exportMe(db, ME);
    // Las 10 ya se habían leído; ninguna de las otras falta.
    expect(new Set(sets.map((row) => row.id)).size).toBe(1100);
  });

  test('lee todas las páginas: el Data API recorta las respuestas largas', async () => {
    const many = Array.from({ length: 1234 }, (_, i) => setRow(5000 + i));
    expect((await copyOf({ ...FULL, sets: many })).sets).toHaveLength(1234);
  });
});

describe('recuperar', () => {
  test('una copia consigo misma: no falta nada', async () => {
    const { db, tables } = fakeDb(FULL);
    expect(await counts(db, copy)).toEqual(NONE);
    expect(await restore(db, ME, copy, GROUPS)).toEqual({ restored: 0 });
    expect(contents(tables)).toEqual(contents(FULL));
  });

  test('si se perdió todo, vuelve completo, y repetirlo no agrega nada', async () => {
    const { db, tables } = fakeDb({ ...LIBRARY, profiles: [{ ...FULL.profiles[0], gym_profile: {} }] });
    const before = await counts(db, copy);
    expect(before).toEqual({ entrenos: 8, rutinas: 9, comida: 11, cuerpo: 5 });
    const { restored } = await restore(db, ME, copy, GROUPS);
    expect(restored).toBe(33);
    const mine = structuredClone(FULL);
    mine.programs = [{ ...mine.programs[0], coach_id: null }];
    mine.program_days = mine.program_days.slice(0, 1);
    expect(contents(tables)).toEqual(contents(mine));
    expect(tables.profiles[0].gym_profile).toEqual({ unavailable: ['hack'] });
    // Los récords se rehacen con las series.
    expect(tables.personal_records.map((row) => row.exercise_id).sort()).toEqual([SQUAT, OWN_EX].sort());
    expect(await counts(db, copy)).toEqual(NONE);
    expect(await restore(db, ME, copy, GROUPS)).toEqual({ restored: 0 });
    expect(contents(tables)).toEqual(contents(mine));
  });

  test('lo borrado con marca vuelve quitándole la marca', async () => {
    const seed = structuredClone(FULL);
    for (const table of ['workout_sessions', 'food_logs']) seed[table][0].deleted_at = AT;
    seed.sets[1].deleted_at = AT;
    seed.foods[1].hidden_at = AT;
    const { db, tables, calls } = fakeDb(seed);
    expect(await counts(db, copy)).toEqual({ ...NONE, entrenos: 2, comida: 2 });
    expect((await restore(db, ME, copy, GROUPS)).restored).toBe(4);
    expect(contents(tables)).toEqual(contents(FULL));
    expect(calls.some(({ op }) => op === 'upsert')).toBe(false);
  });

  test('lo que ya estaba borrado en la copia no vuelve', async () => {
    const seed = structuredClone(FULL);
    seed.sets[0].deleted_at = AT;
    const old = await copyOf(seed);
    const { db } = fakeDb({ ...FULL, sets: [FULL.sets[1]] });
    expect(await counts(db, old)).toEqual(NONE);
  });

  test('un alimento oculto en la copia vuelve oculto, sin contarse, solo si el diario lo usa', async () => {
    const seed = structuredClone(FULL);
    seed.foods[1].hidden_at = AT;
    const old = await copyOf(seed);
    const lost = { ...FULL, foods: LIBRARY.foods, food_logs: [], favorite_foods: [], saved_meal_items: [] };
    const { db, tables } = fakeDb(lost);
    expect(await counts(db, old)).toEqual({ ...NONE, comida: 4 });
    expect((await restore(db, ME, old, GROUPS)).restored).toBe(4);
    expect(tables.foods[1]).toMatchObject({ id: OWN_FOOD, hidden_at: AT });
    expect(await counts(db, old)).toEqual(NONE);

    const unused = await copyOf({ ...seed, food_logs: [], favorite_foods: [], saved_meal_items: [] });
    const other = fakeDb({ ...FULL, foods: LIBRARY.foods, food_logs: [], favorite_foods: [], saved_meal_items: [] });
    await restore(other.db, ME, unused, GROUPS);
    expect(other.tables.foods).toHaveLength(1);
  });

  test('un padre borrado con todos sus hijos vuelve entero', async () => {
    const seed = structuredClone(FULL);
    for (const table of ['workout_sessions', 'session_exercises', 'sets', 'session_feedback', 'cardio_logs']) seed[table] = [];
    const { db, tables } = fakeDb(seed);
    expect(await counts(db, copy)).toEqual({ ...NONE, entrenos: 6 });
    await restore(db, ME, copy, ['entrenos']);
    expect(contents(tables)).toEqual(contents(FULL));
  });

  test('no pisa un valor cambiado después', async () => {
    const seed = structuredClone(FULL);
    seed.sets[0].weight_kg = 120;
    seed.programs[0].status = 'archived';
    seed.profiles[0].gym_profile = { unavailable: ['otra'] };
    const { db, tables } = fakeDb(seed);
    expect(await counts(db, copy)).toEqual(NONE);
    await restore(db, ME, copy, GROUPS);
    expect(contents(tables)).toEqual(contents(seed));
    expect(tables.profiles).toEqual(seed.profiles);
  });

  test('lo de adentro solo vuelve si vuelve lo que lo contiene, o si lo actual está vacío', async () => {
    const parts = {
      rutinas: ['template_exercises', 'program_days'],
      entrenos: ['session_exercises'],
      comida: ['saved_meal_items'],
    };
    for (const [group, tables] of Object.entries(parts)) {
      for (const table of tables) {
        const seed = structuredClone(FULL);
        // Editada: lo de adentro es otra cosa, con otros ids.
        const other = table === 'template_exercises' || table === 'session_exercises' ? { exercise_id: id(14) }
          : table === 'program_days' ? { week: 2 } : { food_id: EGG };
        seed[table] = [{ ...seed[table][0], ...other, id: id(70) }];
        const edited = fakeDb(seed);
        expect(await counts(edited.db, copy), table).toEqual(NONE);
        await restore(edited.db, ME, copy, GROUPS);
        expect(edited.tables[table], table).toEqual(seed[table]);
        // Quedó vacía, como si se hubiera cortado a la mitad.
        const empty = fakeDb({ ...FULL, [table]: [] });
        const inside = table === 'template_exercises' ? 3 : 1;
        expect(await counts(empty.db, copy), table).toEqual({ ...NONE, [group]: inside });
        await restore(empty.db, ME, copy, GROUPS);
        expect(empty.tables[table], table).toHaveLength(inside);
      }
    }
  });

  test('lo de una misma rutina va en un solo lote: un corte no la deja a medias', async () => {
    const seed = structuredClone(FULL);
    const templates = [id(20), id(26), id(27)];
    seed.workout_templates = templates.map((template, i) => ({ id: template, user_id: ME, name: `R${i}` }));
    // Revueltas, como llegan ordenadas por id.
    seed.template_exercises = Array.from({ length: 900 }, (_, i) => ({
      id: id(20_000 + i), template_id: templates[i % 3], exercise_id: SQUAT, position: i,
    }));
    const old = await copyOf(seed);
    const { db, state, tables } = fakeDb({ ...LIBRARY, profiles: FULL.profiles });
    let sent = 0;
    state.fault = (table, op) => (table === 'template_exercises' && op === 'upsert' && (sent += 1) === 2 ? { code: '08006' } : null);
    await expect(restore(db, ME, old, ['rutinas'])).rejects.toMatchObject({ status: 500 });
    state.fault = () => null;
    await restore(db, ME, old, ['rutinas']);
    expect(tables.template_exercises).toHaveLength(900);
  });

  test('el peso de ese día cuenta como existente aunque tenga otro id', async () => {
    const seed = { ...FULL, body_weight_logs: [{ id: id(80), user_id: ME, log_date: '2026-12-20', weight_kg: 81 }] };
    const { db, tables } = fakeDb(seed);
    expect(await counts(db, copy)).toEqual(NONE);
    await restore(db, ME, copy, GROUPS);
    expect(tables.body_weight_logs).toEqual(seed.body_weight_logs);
  });

  test('un alimento con el mismo código de barras se queda con lo que apuntaba al otro', async () => {
    const twin = { ...FULL.foods[1], id: id(81), name: 'Galleta nueva' };
    const { db, tables } = fakeDb({
      ...FULL, foods: [...LIBRARY.foods, twin], food_logs: [], favorite_foods: [], saved_meal_items: [],
    });
    expect(await counts(db, copy)).toEqual({ ...NONE, comida: 4 });
    await restore(db, ME, copy, GROUPS);
    expect(tables.foods).toHaveLength(2);
    expect(tables.food_logs.map((row) => row.food_id)).toEqual([id(81), EGG]);
    expect(tables.favorite_foods).toEqual([{ user_id: ME, food_id: id(81) }]);
    expect(tables.saved_meal_items[0].food_id).toBe(id(81));
  });

  test('una serie sin su sesión se descarta; un enlace opcional roto queda en nulo', async () => {
    const orphan = { ...copy, sessions: [], cardioLogs: copy.cardioLogs };
    const { db, tables } = fakeDb({ ...LIBRARY, profiles: FULL.profiles });
    await restore(db, ME, orphan, ['entrenos']);
    expect(tables.sets ?? []).toEqual([]);
    expect(tables.session_exercises ?? []).toEqual([]);
    expect(tables.session_feedback ?? []).toEqual([]);
    expect(tables.cardio_logs).toEqual([{ ...FULL.cardio_logs[0], session_id: null }]);
  });

  test('la sesión a medias vuelve terminada; sin series, no vuelve', async () => {
    const seed = structuredClone(FULL);
    const later = '2026-12-20T18:10:00+00:00';
    seed.workout_sessions[0] = { ...seed.workout_sessions[0], status: 'active', ended_at: null };
    seed.sets[1].created_at = later;
    const lost = { ...LIBRARY, profiles: FULL.profiles };
    const half = fakeDb(lost);
    await restore(half.db, ME, await copyOf(seed), GROUPS);
    expect(half.tables.workout_sessions[0]).toMatchObject({ status: 'completed', ended_at: later });

    seed.sets.forEach((set) => (set.deleted_at = AT));
    const bare = fakeDb(lost);
    await restore(bare.db, ME, await copyOf(seed), GROUPS);
    expect(bare.tables.workout_sessions ?? []).toEqual([]);
    expect(bare.tables.session_exercises ?? []).toEqual([]);
    expect(bare.tables.cardio_logs[0].session_id).toBeNull();
  });

  test('si ya hay programa o plan activo, el de la copia vuelve archivado', async () => {
    const { db, tables } = fakeDb({
      ...FULL,
      programs: [{ id: id(82), user_id: ME, slug: 'y', status: 'active' }],
      program_days: [],
      program_reviews: [],
      nutrition_plans: [{ id: id(83), user_id: ME, status: 'active' }],
      nutrition_reviews: [],
    });
    await restore(db, ME, copy, GROUPS);
    expect(tables.programs.map(({ status }) => status)).toEqual(['active', 'archived']);
    expect(tables.nutrition_plans.map(({ status }) => status)).toEqual(['active', 'archived']);
    expect(tables.programs[1].coach_id).toBeNull();
    expect(tables.program_days).toHaveLength(1);
  });

  test('solo lo escogido; el ejercicio propio que usa la rutina va con ella', async () => {
    const lost = { ...LIBRARY, profiles: [{ ...FULL.profiles[0], gym_profile: {} }] };
    const all = await counts(fakeDb(lost).db, copy);
    for (const group of GROUPS) {
      const { db, tables } = fakeDb(lost);
      // Lo que se recupera es lo que se le dijo que faltaba.
      expect(await restore(db, ME, copy, [group])).toEqual({ restored: all[group] });
      for (const { table, group: owner } of TABLES) {
        const added = (tables[table] ?? []).length - (LIBRARY[table] ?? []).length;
        if (table === 'exercises') expect(added, group).toBe(['entrenos', 'rutinas'].includes(group) ? 1 : 0);
        else if (owner !== group) expect(added, `${group}: ${table}`).toBe(0);
      }
      expect(Object.keys(tables.profiles[0].gym_profile as object).length > 0).toBe(group === 'rutinas');
    }
    // Uno tras otro, en cualquier orden, acaba igual.
    const { db } = fakeDb(lost);
    for (const group of ['cuerpo', 'comida', 'rutinas', 'entrenos'] as Group[]) await restore(db, ME, copy, [group]);
    expect(await counts(db, copy)).toEqual(NONE);
  });

  test('la biblioteca recargada con otros ids se reconoce por slug o por nombre', async () => {
    const reloaded: Tables = {
      profiles: FULL.profiles,
      exercises: [{ id: id(90), user_id: null, slug: 'squat', name: 'Otro nombre' }],
      foods: [{ id: id(91), user_id: null, slug: null, name: ' HUEVO ' }],
    };
    const { db, tables } = fakeDb(reloaded);
    await restore(db, ME, copy, GROUPS);
    expect(tables.sets[0].exercise_id).toBe(id(90));
    expect(tables.food_logs[1].food_id).toBe(id(91));
    expect(await counts(db, copy)).toEqual(NONE);

    // Sin `library` (archivo viejo) solo vale el mismo id.
    const { library: _, ...old } = copy;
    const same = fakeDb({ ...LIBRARY, profiles: FULL.profiles });
    await restore(same.db, ME, old, GROUPS);
    expect(same.tables.sets).toHaveLength(2);
    const other = fakeDb(reloaded);
    await restore(other.db, ME, old, GROUPS);
    expect(other.tables.sets.map((set) => set.exercise_id)).toEqual([OWN_EX]);
  });

  test('de otra cuenta: ids nuevos y siempre los mismos, también dentro de jsonb', async () => {
    // La cuenta vieja sigue en la base: nada puede chocar con ella.
    const seed: Tables = { ...FULL, profiles: [...FULL.profiles, { id: NEW_ME, name: 'Ana', gym_profile: {} }] };
    seed.sets = seed.sets.map((set) => ({ ...set, video_url: `${ME}/v.mp4` }));
    const { db, tables } = fakeDb(seed);
    const old = await copyOf(seed);
    expect((await restore(db, NEW_ME, old, GROUPS)).restored).toBe(33);
    const mine = (table: string) => tables[table].filter((row) => row.user_id === NEW_ME);
    const oldIds = new Set(TABLES.flatMap(({ field }) => old[field].flatMap((row) => [row.id, row.client_id])));
    for (const { table, owned, pk } of TABLES) {
      if (!owned) continue;
      expect(mine(table).length, table).toBeGreaterThan(0);
      if (pk[0] === 'id') expect(mine(table).some((row) => oldIds.has(row.id)), table).toBe(false);
    }
    const [program] = mine('programs');
    expect(program.config).toEqual({ ref: mine('workout_templates')[0].id });
    const day = tables.program_days.find((row) => row.program_id === program.id)!;
    expect(day.prescription).toEqual([{ exercise: mine('exercises')[0].id }]);
    expect(mine('sets')[0]).toMatchObject({ session_id: mine('workout_sessions')[0].id, exercise_id: SQUAT, video_url: null });
    // El enlace del video a su serie es por client_id.
    expect(mine('technique_sets')[0].set_client_id).toBe(mine('sets')[0].client_id);
    // Lo de la cuenta vieja no se tocó.
    expect(tables.sets.filter((row) => row.user_id === ME).map((row) => row.id)).toEqual([SET, SET_2]);

    expect((await restore(db, NEW_ME, old, GROUPS)).restored).toBe(0);
    const again = fakeDb(seed);
    await restore(again.db, NEW_ME, old, GROUPS);
    expect(contents(again.tables)).toEqual(contents(tables));
  });

  describe('lo que la app puso sola', () => {
    const seeded = (over: Row = {}): Tables => ({
      ...LIBRARY,
      profiles: [{ id: NEW_ME, name: 'Ana', gym_profile: {} }],
      nutrition_targets: [{
        id: id(300), user_id: NEW_ME, applies_to: 'default', kcal: 2600, protein_g: 200, carbs_g: 270, fat_g: 80,
        adaptive: false, created_at: AT, updated_at: AT, ...over,
      }],
    });
    const mine = { kcal: 1700, protein_g: 150, carbs_g: 180, fat_g: 50, adaptive: false };
    const withTarget = (values: Row) =>
      copyOf({ ...FULL, nutrition_targets: [{ ...FULL.nutrition_targets[0], ...values }] });
    const only = async (seed: Tables, old: Copy) => {
      const { db, tables } = fakeDb(seed);
      const { restored } = await restore(db, NEW_ME, { ...old, foodLogs: [], favoriteFoods: [], savedMeals: [], savedMealItems: [], nutritionPlans: [], nutritionReviews: [], shopPrices: [], shopPrefs: [], foods: [] }, ['comida']);
      return { restored, target: tables.nutrition_targets[0], count: tables.nutrition_targets.length };
    };

    test('las metas de fábrica toman las de la copia, y se cuenta si cambian', async () => {
      const old = await withTarget(mine);
      const { restored, target, count } = await only(seeded(), old);
      expect({ restored, count }).toEqual({ restored: 1, count: 1 });
      expect(target).toMatchObject({ id: id(300), ...mine });
      expect(target.updated_at).not.toBe(AT);
      // Iguales: nada que hacer.
      const same = await withTarget({ kcal: 2600, protein_g: 200, carbs_g: 270, fat_g: 80, adaptive: false });
      expect((await only(seeded(), same)).restored).toBe(0);
    });

    test('unas tocadas no se pisan, aunque guardarlas no haya movido la fecha', async () => {
      const old = await withTarget(mine);
      for (const over of [{ updated_at: '2026-12-21T17:00:00+00:00' }, { kcal: 2500 }, { adaptive: true }]) {
        const { restored, target } = await only(seeded(over), old);
        expect(restored).toBe(0);
        expect(target).toMatchObject(over);
      }
    });

    test('una rutina de ejemplo idéntica no se repite, y lo que apuntaba a ella apunta a la de aquí', async () => {
      const seed: Tables = {
        ...LIBRARY,
        profiles: [{ id: ME, name: 'Ana', gym_profile: {} }],
        workout_templates: [{ id: id(301), user_id: ME, name: 'Día A' }],
        template_exercises: [
          { id: id(302), template_id: id(301), exercise_id: SQUAT, position: 1 },
          { id: id(303), template_id: id(301), exercise_id: SQUAT, position: 2 },
        ],
      };
      const old = await copyOf({ ...FULL, template_exercises: FULL.template_exercises.filter((row) => row.exercise_id === SQUAT) });
      const { db, tables } = fakeDb(seed);
      await restore(db, ME, old, GROUPS);
      expect(tables.workout_templates).toHaveLength(1);
      expect(tables.template_exercises).toHaveLength(2);
      expect(tables.program_days[0].template_id).toBe(id(301));
      expect(tables.workout_sessions[0].template_id).toBe(id(301));
      expect(await counts(db, old)).toEqual(NONE);

      // Con otro objetivo ya es otra rutina.
      seed.template_exercises[1].target_sets = 5;
      const different = fakeDb(seed);
      await restore(different.db, ME, old, GROUPS);
      expect(different.tables.workout_templates).toHaveLength(2);

      // Dos iguales suyas y queda una: la otra sí falta.
      const twice = await copyOf({ ...FULL, workout_templates: [...FULL.workout_templates, { id: id(28), user_id: ME, name: 'Día A' }], template_exercises: [] });
      expect(await counts(fakeDb({ ...FULL, template_exercises: [] }).db, twice)).toEqual({ ...NONE, rutinas: 1 });
    });
  });

  test('lost: lo que no puede volver porque le falta algo obligatorio', async () => {
    const lostOf = async (seed: Tables, old: Copy) => (await compare(fakeDb(seed).db, ME, old)).lost;
    const bare: Tables = { profiles: FULL.profiles };
    expect(await lostOf(FULL, copy)).toBe(0);
    expect(await lostOf(LIBRARY, copy)).toBe(0);
    // Sin biblioteca: 1 serie, 1 ejercicio de la sesión, 2 de la rutina y 1 registro de comida.
    expect(await lostOf(bare, copy)).toBe(5);
    // Las que ya están no se cuentan.
    expect(await lostOf({ ...FULL, exercises: [FULL.exercises[2]], foods: [FULL.foods[1]] }, copy)).toBe(0);
    // Series, ejercicio y cómo se sintió, sin su sesión.
    expect(await lostOf(LIBRARY, { ...copy, sessions: [] })).toBe(4);
    // Lo borrado, y lo de una sesión que no vuelve porque no tenía series, no se perdió.
    const gone = structuredClone(FULL);
    gone.workout_sessions[0].status = 'active';
    gone.sets.forEach((set) => (set.deleted_at = AT));
    expect(await lostOf(LIBRARY, await copyOf(gone))).toBe(0);
  });

  test('si se cortó antes de los récords, repetirlo los rehace', async () => {
    const { db, tables } = fakeDb(FULL);
    expect((await restore(db, ME, copy, GROUPS)).restored).toBe(0);
    expect(tables.personal_records.map((row) => row.exercise_id).sort()).toEqual([SQUAT, OWN_EX].sort());
    // Con un récord viejo, más bajo que una serie recuperada, también.
    tables.personal_records.forEach((row) => (row.weight_kg = 60));
    await restore(db, ME, copy, ['cuerpo']);
    expect(tables.personal_records.map((row) => row.weight_kg)).toEqual([100, 100]);

    const none = structuredClone(FULL);
    none.workout_sessions[0].status = 'abandoned';
    none.sets.push(setRow(37, { is_warmup: true, session_id: id(38) }), setRow(39, { weight_kg: 0, session_id: id(38) }));
    const quiet = fakeDb(none);
    await restore(quiet.db, ME, copy, GROUPS);
    expect(quiet.calls.some(({ table, op }) => table === 'personal_records' && op !== 'select')).toBe(false);
  });

  test('el programa que le puso a otra persona como coach no cuenta como suyo', async () => {
    const seed = structuredClone(FULL);
    seed.programs = [{ id: id(23), user_id: COACH, coach_id: ME, slug: 'x', status: 'active' }];
    seed.program_days = [];
    seed.program_reviews = [];
    const { db, tables } = fakeDb(seed);
    await restore(db, ME, copy, ['rutinas']);
    expect(tables.programs.find((row) => row.id === PROGRAM)!.status).toBe('active');
  });

  test('un enlace que quedó en nulo se rellena cuando vuelve lo que enlazaba', async () => {
    const lost = { ...LIBRARY, profiles: FULL.profiles };
    const { db, tables } = fakeDb(lost);
    await restore(db, ME, copy, ['entrenos']);
    expect(tables.workout_sessions[0]).toMatchObject({ template_id: null, program_day_id: null });
    const { rutinas } = await counts(db, copy);
    expect(await restore(db, ME, copy, ['rutinas'])).toEqual({ restored: rutinas });
    expect(tables.workout_sessions[0]).toMatchObject({ template_id: TEMPLATE, program_day_id: DAY });
    // Uno puesto después no se cambia; y otra parte sola no los toca.
    const seed = structuredClone(FULL);
    Object.assign(seed.workout_sessions[0], { template_id: id(99), program_day_id: null });
    const other = fakeDb(seed);
    await restore(other.db, ME, copy, ['cuerpo']);
    expect(other.tables.workout_sessions[0].program_day_id).toBeNull();
    await restore(other.db, ME, copy, ['entrenos']);
    expect(other.tables.workout_sessions[0]).toMatchObject({ template_id: id(99), program_day_id: DAY });
  });

  test('un archivo alterado no escribe a nombre de nadie más', async () => {
    const forged = { ...copy, weightLogs: [{ id: id(95), user_id: COACH, log_date: '2026-01-01', weight_kg: 50 }] };
    const { db, tables } = fakeDb(FULL);
    await restore(db, ME, forged, GROUPS);
    expect(tables.body_weight_logs).toEqual(FULL.body_weight_logs);
  });

  test('dos filas iguales en el archivo entran una vez', async () => {
    const { db, tables } = fakeDb({ ...FULL, body_weight_logs: [] });
    const twice = { ...copy, weightLogs: [...copy.weightLogs, { ...copy.weightLogs[0], id: id(96) }] };
    expect((await restore(db, ME, twice, GROUPS)).restored).toBe(1);
    expect(tables.body_weight_logs).toHaveLength(1);
  });

  test('va por lotes', async () => {
    const many = await copyOf({ ...FULL, sets: Array.from({ length: 1100 }, (_, i) => setRow(5000 + i)) });
    const { db, calls } = fakeDb({ ...FULL, sets: [] });
    await restore(db, ME, many, ['entrenos']);
    expect(calls.filter(({ table, op }) => table === 'sets' && op === 'upsert').map(({ count }) => count)).toEqual([500, 500, 100]);

    const gone = Array.from({ length: 400 }, (_, i) => setRow(5000 + i));
    const alive = await copyOf({ ...FULL, sets: gone });
    const marked = fakeDb({ ...FULL, sets: gone.map((set) => ({ ...set, deleted_at: AT })) });
    await restore(marked.db, ME, alive, ['entrenos']);
    expect(marked.tables.sets.every((set) => set.deleted_at === null)).toBe(true);
  });

  test('lo que la base rechaza por contenido es 400; una falla suya, 500; un récord que falla no tumba nada', async () => {
    const lost = { ...FULL, sets: [] };
    for (const [code, status] of [['22P02', 400], ['23514', 400], ['PGRST204', 400], ['08006', 500], ['42501', 500]] as const) {
      const { db, state } = fakeDb(lost);
      state.fault = (table, op) => (table === 'sets' && op === 'upsert' ? { code } : null);
      await expect(restore(db, ME, copy, GROUPS)).rejects.toMatchObject({ status });
    }
    const { db, state } = fakeDb(lost);
    state.fault = (table, op) => (table === 'personal_records' && op === 'insert' ? { code: 'XX000' } : null);
    expect((await restore(db, ME, copy, GROUPS)).restored).toBe(2);
  });
});

describe('el archivo', () => {
  const gz = (value: unknown) => gzipSync(typeof value === 'string' ? value : JSON.stringify(value));
  const rejected = { status: 400, code: 'invalid_input' };

  test('el de «Exportar datos» sirve para recuperar', async () => {
    const dump = await exportMe(fakeDb(FULL).db, ME);
    const file = await openCopy(gz(JSON.stringify(dump, null, 2)));
    expect(await counts(fakeDb({ ...FULL, sets: [] }).db, file)).toEqual({ ...NONE, entrenos: 2 });
    // El programa que le puso a otra persona no es suyo.
    const { db, tables } = fakeDb({ ...LIBRARY, profiles: FULL.profiles });
    await restore(db, ME, file, GROUPS);
    expect(tables.programs.map((row) => row.id)).toEqual([PROGRAM]);
    expect(tables.program_days.map((row) => row.id)).toEqual([DAY]);
  });

  test('lo que se guarda se vuelve a leer igual', async () => {
    const bytes = await packCopy(copy);
    expect(JSON.parse(gunzipSync(bytes).toString())).toEqual(copy);
    expect(await openCopy(bytes)).toEqual(copy);
  });

  test('uno malo es 400', async () => {
    const deep = `{"userId":"${ME}","exportedAt":"${AT}","sets":[{"a":${'['.repeat(100_000)}${']'.repeat(100_000)}}]}`;
    for (const bytes of [
      new Uint8Array(),
      Buffer.from('hola'),
      gz('hola'),
      gz('null'),
      gz([]),
      gz({}),
      gz({ userId: 'x', exportedAt: AT }),
      gz({ userId: ME, exportedAt: 'ayer' }),
      gz({ userId: ME, exportedAt: AT, sets: {} }),
      gz({ userId: ME, exportedAt: AT, sets: [1] }),
      gz({ userId: ME, exportedAt: AT, sets: [[]] }),
      gz({ userId: ME, exportedAt: AT, sets: [{ 'a"b': 1 }] }),
      gz(`{"userId":"${ME}","exportedAt":"${AT}","sets":[{"__proto__":{"x":1}}]}`),
      gz(deep),
      gz({ userId: ME, exportedAt: AT, sets: Array(150_000).fill({}), foods: Array(50_001).fill({}) }),
      // Válido y pesa poco, pero abierto pasa de 30 MB.
      Buffer.concat([await packCopy(copy), gzipSync(Buffer.alloc(31 * 1024 * 1024, 32))]),
      (await packCopy(copy)).slice(0, 200),
    ]) {
      await expect(openCopy(bytes)).rejects.toMatchObject(rejected);
    }
  });

  test('millones de objetos vacíos se rechazan antes de leerlos', async () => {
    const parse = vi.spyOn(JSON, 'parse');
    const text = `{"userId":"${ME}","exportedAt":"${AT}","otra":[${'{},'.repeat(400_000)}{}]}`;
    await expect(openCopy(gz(text))).rejects.toMatchObject(rejected);
    expect(parse).not.toHaveBeenCalled();
    parse.mockRestore();
  });

  test('lo que la app guardó se abre aunque pase del tope de un archivo subido', async () => {
    const big = Buffer.concat([await packCopy(copy), gzipSync(Buffer.alloc(31 * 1024 * 1024, 32))]);
    expect(await openCopy(big, true)).toEqual(copy);
  });

  test('«__proto__» dentro de jsonb no cambia ningún prototipo', async () => {
    const text = JSON.stringify({ ...copy, userId: ME }).replace('"config":{', '"config":{"__proto__":{"malo":true},');
    const { db, tables } = fakeDb({ ...LIBRARY, profiles: [{ id: NEW_ME, gym_profile: {} }] });
    await restore(db, NEW_ME, await openCopy(gz(text)), GROUPS);
    expect((tables.programs[0].config as Row).malo).toBeUndefined();
    expect(({} as Row).malo).toBeUndefined();
  });

  test('ni el día ni los grupos aceptan otra cosa', () => {
    for (const day of ['../x', '2026-02-30', '2026-12-31/../..', '2026-12-31\n', '', null]) {
      expect(backupDaySchema.safeParse({ day }).success, String(day)).toBe(false);
    }
    expect(backupDaySchema.safeParse({ day: '2026-12-31' }).success).toBe(true);
    for (const groups of [null, '', 'todo', 'entrenos,', 'entrenos,todo']) {
      expect(backupGroupsSchema.safeParse(groups).success, String(groups)).toBe(false);
    }
    expect(backupGroupsSchema.parse('entrenos,comida')).toEqual(['entrenos', 'comida']);
  });
});
