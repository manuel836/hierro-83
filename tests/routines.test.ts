/**
 * Rutinas editables: borrador (superseries, orden, payload) y
 * store (editar sin perder la rutina si algo falla).
 */
import { afterEach, describe, expect, test, vi } from 'vitest';
import {
  addExercise,
  draftFromTemplate,
  draftToPayload,
  joinWithPrevious,
  moveExercise,
  removeExercise,
  splitFromPrevious,
  validateDraft,
  type DraftExercise,
} from '../lib/templates/draft';
import {
  createTemplate,
  duplicateTemplate,
  getTemplateDetail,
  updateTemplate,
  type TemplateStoreClient,
} from '../lib/templates/store';
import { templateSummary } from '../lib/templates/summary';
import { templateCreateSchema } from '../lib/validation/template';

const USER = 'usuario-manuel';
const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const TEMPLATE_ID = uuid(100);

function list(...ids: string[]): DraftExercise[] {
  return ids.reduce<DraftExercise[]>(
    (acc, id) => addExercise(acc, { id, name: id, user_id: null, muscle_groups: [], equipment: [], unilateral: false }),
    [],
  );
}
const shape = (items: DraftExercise[]) =>
  items.map((i) => `${i.exerciseId}${i.superset ?? ''}`).join(' ');

describe('borrador de rutina', () => {
  test('valores por defecto y sin ejercicios repetidos', () => {
    const items = list('a', 'a');
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      sets: '3', repMin: '8', repMax: '12', rir: '2', rest: 120,
      superset: null, notes: '',
    });
  });

  test('unir, ampliar, fusionar y separar superseries', () => {
    let items = joinWithPrevious(list('a', 'b', 'c', 'd'), 3);
    expect(shape(items)).toBe('a b c1 d1');
    items = joinWithPrevious(items, 1);
    expect(shape(items)).toBe('a1 b1 c2 d2');
    items = joinWithPrevious(items, 2);
    expect(shape(items)).toBe('a1 b1 c1 d1');
    expect(shape(splitFromPrevious(items, 2))).toBe('a1 b1 c2 d2');
    expect(shape(splitFromPrevious(items, 1))).toBe('a b1 c1 d1');
    expect(joinWithPrevious(items, 0)).toBe(items);
    expect(splitFromPrevious(list('a', 'b'), 1).map((i) => i.superset)).toEqual([null, null]);
  });

  test('mover no rompe superseries', () => {
    const items = joinWithPrevious(list('a', 'b', 'c'), 1);
    expect(shape(moveExercise(items, 0, 1))).toBe('b1 a1 c');
    expect(shape(moveExercise(items, 2, -1))).toBe('c a1 b1');
    expect(shape(moveExercise(items, 1, 1))).toBe('c a1 b1');
    expect(moveExercise(items, 0, -1)).toBe(items);
    expect(moveExercise(items, 2, 1)).toBe(items);
  });

  test('quitar deshace la superserie de uno y renumera', () => {
    let items = joinWithPrevious(list('a', 'b', 'c', 'd'), 1);
    items = joinWithPrevious(items, 3);
    expect(shape(removeExercise(items, 0))).toBe('b c1 d1');
  });

  test('validación y conversión a payload', () => {
    const items = list(uuid(1), uuid(2));
    const draft = { name: '  Torso ', folder: ' A ', exercises: items };
    expect(validateDraft(draft)).toBeNull();
    const payload = draftToPayload(draft);
    expect(payload).toMatchObject({ name: 'Torso', folder: 'A' });
    expect(payload.exercises.map((e) => e.position)).toEqual([0, 1]);
    expect(templateCreateSchema.safeParse(payload).success).toBe(true);

    const bad = (values: Partial<DraftExercise>) =>
      validateDraft({ ...draft, exercises: [{ ...items[0], ...values }] });
    expect(bad({ repMin: '12', repMax: '8' })).toContain('mínimas');
    expect(bad({ repMin: '8', repMax: '8' })).toBeNull();
    expect(bad({ sets: '21' })).toContain('series');
    expect(bad({ rir: '11' })).toContain('RIR');
    expect(validateDraft({ ...draft, name: '   ' })).toContain('nombre');

    const empty = draftToPayload({
      ...draft,
      exercises: [{ ...items[0], sets: '', repMin: '', repMax: '', rir: '', rest: null }],
    });
    expect(empty.exercises[0].target_sets).toBeUndefined();
    expect(empty.exercises[0].target_rest_s).toBeUndefined();
  });

  test('validación de superset y notas en el borde', () => {
    const parse = (extra: object) =>
      templateCreateSchema.safeParse({
        name: 'x',
        exercises: [{ exercise_id: uuid(1), position: 0, ...extra }],
      }).success;
    expect(parse({ superset: null, notes: 'a'.repeat(500) })).toBe(true);
    expect(parse({ superset: 20 })).toBe(true);
    expect(parse({ superset: 0 })).toBe(false);
    expect(parse({ superset: 21 })).toBe(false);
    expect(parse({ notes: 'a'.repeat(501) })).toBe(false);
  });
});

type Row = Record<string, unknown>;

function fakeDb(fail: { insert?: boolean; delete?: boolean } = {}) {
  const tables: Record<string, Row[]> = {
    exercises: [
      { id: uuid(1), name: 'Sentadilla', image_start: 'a.webp' },
      { id: uuid(2), name: 'Press', image_start: null },
    ],
    workout_templates: [
      { id: TEMPLATE_ID, user_id: USER, folder: '', name: 'Vieja' },
    ],
    template_exercises: [
      { id: 'old-1', template_id: TEMPLATE_ID, exercise_id: uuid(1), position: 0, notes: '' },
    ],
  };
  let counter = 0;
  const query = (table: string) => {
    let op = 'select';
    let payload: Row[] = [];
    const filters: Array<(r: Row) => boolean> = [];
    const run = async () => {
      if (table === 'template_exercises' && (op === 'insert' || op === 'delete') && fail[op]) {
        return { data: null, error: { message: 'boom' } };
      }
      const rows = tables[table];
      const match = rows.filter((r) => filters.every((f) => f(r)));
      if (op === 'insert') {
        const added = payload.map((r) => ({ id: `new-${++counter}`, ...r }));
        rows.push(...added);
        return { data: added, error: null };
      }
      if (op === 'update') match.forEach((r) => Object.assign(r, payload[0]));
      if (op === 'delete') tables[table] = rows.filter((r) => !match.includes(r));
      return { data: match.map((r) => ({ ...r })), error: null };
    };
    const api = {
      select: () => api,
      order: () => api,
      insert: (r: Row | Row[]) => ((op = 'insert'), (payload = [r].flat()), api),
      update: (r: Row) => ((op = 'update'), (payload = [r]), api),
      delete: () => ((op = 'delete'), api),
      eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), api),
      in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), api),
      single: async () => {
        const res = await run();
        const data = res.data?.[0] ?? null;
        return { data, error: data ? null : { message: 'not_found' } };
      },
      then: (ok: (v: unknown) => void, ko?: (e: unknown) => void) => run().then(ok, ko),
    };
    return api;
  };
  return { client: { from: query } as unknown as TemplateStoreClient, tables };
}

const INPUT = {
  name: 'Nueva',
  folder: 'Torso',
  exercises: [
    { exercise_id: uuid(1), position: 0, superset: 1, notes: 'lento' },
    { exercise_id: uuid(2), position: 1, superset: 1 },
  ],
};

describe('editar y duplicar en el store', () => {
  afterEach(() => vi.unstubAllEnvs());

  test('reemplaza nombre, carpeta y ejercicios', async () => {
    vi.stubEnv('AWS_ENDPOINT_URL_S3', 'https://s3.example/');
    const fake = fakeDb();
    const result = await updateTemplate(fake.client, USER, TEMPLATE_ID, INPUT);
    expect(result).toMatchObject({ name: 'Nueva', folder: 'Torso' });
    expect(result.exercises.map((e) => e.superset)).toEqual([1, 1]);
    expect(result.exercises.map((e) => e.notes)).toEqual(['lento', '']);
    expect(result.exercises.map((e) => e.imageUrl)).toEqual([
      'https://s3.example/exercise-images/a.webp',
      null,
    ]);
    expect(fake.tables.template_exercises.map((r) => r.id)).not.toContain('old-1');
    expect(templateSummary(result)).toContain('Superserie A:');
    expect(draftFromTemplate(result).exercises.map((e) => e.superset)).toEqual([1, 1]);
  });

  test('si falla el insert, la rutina queda intacta', async () => {
    const fake = fakeDb({ insert: true });
    await expect(updateTemplate(fake.client, USER, TEMPLATE_ID, INPUT)).rejects.toThrow();
    expect(fake.tables.template_exercises.map((r) => r.id)).toEqual(['old-1']);
    expect(fake.tables.workout_templates[0].name).toBe('Vieja');
  });

  test('si falla el borrado, no se pierde ningún ejercicio', async () => {
    const fake = fakeDb({ delete: true });
    await expect(updateTemplate(fake.client, USER, TEMPLATE_ID, INPUT)).rejects.toThrow('template_update_failed');
    expect(fake.tables.template_exercises).toHaveLength(3);
  });

  test('una rutina ajena no existe y no se escribe nada', async () => {
    const fake = fakeDb();
    await expect(updateTemplate(fake.client, 'otro', TEMPLATE_ID, INPUT)).rejects.toThrow('template_not_found');
    expect(fake.tables.template_exercises).toHaveLength(1);
  });

  test('crear con fallo no deja una rutina vacía', async () => {
    const fake = fakeDb({ insert: true });
    await expect(createTemplate(fake.client, USER, INPUT)).rejects.toThrow('template_create_failed');
    expect(fake.tables.workout_templates).toHaveLength(1);
  });

  test('duplicar conserva superseries y notas', async () => {
    const fake = fakeDb();
    await updateTemplate(fake.client, USER, TEMPLATE_ID, INPUT);
    const copy = await duplicateTemplate(fake.client, USER, TEMPLATE_ID);
    expect(copy.exercises.map((e) => [e.superset, e.notes])).toEqual([[1, 'lento'], [1, '']]);
    const original = await getTemplateDetail(fake.client, USER, TEMPLATE_ID);
    expect(original.exercises).toHaveLength(2);
  });
});

describe('rutas GET y PUT /api/templates/[id]', () => {
  const request = (body?: unknown) =>
    new Request('http://localhost/api/templates/x', {
      method: body ? 'PUT' : 'GET',
      body: body ? JSON.stringify(body) : undefined,
    });

  test('400 con id o cuerpo inválidos; 500 genérico sin entorno', async () => {
    const { GET, PUT } = await import('../app/api/templates/[id]/route');
    expect((await GET(request(), { params: Promise.resolve({ id: 'x' }) })).status).toBe(400);
    expect((await PUT(request({ name: '' }), { params: Promise.resolve({ id: TEMPLATE_ID }) })).status).toBe(400);
    expect((await GET(request(), { params: Promise.resolve({ id: TEMPLATE_ID }) })).status).toBe(500);
    expect((await PUT(request(INPUT), { params: Promise.resolve({ id: TEMPLATE_ID }) })).status).toBe(500);
  });
});
