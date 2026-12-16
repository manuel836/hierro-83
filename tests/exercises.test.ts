/**
 * Tests de la biblioteca de ejercicios y selector (T1, S11).
 *
 * TDD: estos tests se escribieron antes que la implementación.
 * La búsqueda/filtrado es pura (sin red): opera sobre las filas que
 * devuelve el store (semilla user_id null + propios del usuario).
 * La visibilidad es la regla de RLS en el cliente: un ejercicio
 * propio solo lo ve su dueño; la semilla la ven todos.
 */
import { describe, expect, test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  INFINITY_GYM_EQUIPMENT,
  SEED_EXERCISES,
} from '../lib/exercises/seed-exercises';
import {
  filterByGymEquipment,
  searchExercises,
  visibleExercises,
  type ExerciseRow,
} from '../lib/exercises/search';
import {
  exerciseCreateSchema,
  exerciseQuerySchema,
} from '../lib/validation/exercise';
import {
  createExercise,
  listExercises,
  type ExerciseStoreClient,
} from '../lib/exercises/store';

const ROOT = path.resolve(__dirname, '..');

/** Ejercicio propio de otro usuario: no debe verse nunca. */
const OTHER_USER_EXERCISE: ExerciseRow = {
  id: '00000000-0000-4000-8000-0000000000a1',
  user_id: 'usuario-otro',
  name: 'Mi curl raro',
  muscle_groups: ['bíceps'],
  equipment: ['mancuernas'],
  unilateral: false,
};

/** Ejercicio propio de Manuel. */
const OWN_EXERCISE: ExerciseRow = {
  id: '00000000-0000-4000-8000-0000000000a2',
  user_id: 'usuario-manuel',
  name: 'Mi curl raro',
  muscle_groups: ['bíceps'],
  equipment: ['mancuernas'],
  unilateral: false,
};

const ALL_ROWS: ExerciseRow[] = [...SEED_EXERCISES, OTHER_USER_EXERCISE, OWN_EXERCISE];

describe('seed', () => {
  test('la semilla son los 16 ejercicios del plan, sin inventar ninguno', () => {
    expect(SEED_EXERCISES).toHaveLength(16);
    const names = SEED_EXERCISES.map((e) => e.name);
    expect(names).toContain('Sentadilla trasera con barra');
    expect(names).toContain('Press de banca');
    expect(names).toContain('Peso muerto convencional');
    expect(names).toContain('Remo con barra');
    expect(names).toContain('Plancha');
    // Todos son de la biblioteca compartida (user_id null).
    expect(SEED_EXERCISES.every((e) => e.user_id === null)).toBe(true);
  });

  test('Infinity Gym es el gimnasio activo de la semilla', () => {
    expect(INFINITY_GYM_EQUIPMENT).toEqual([
      'rack',
      'barra',
      'banca',
      'mancuernas',
      'polea',
      'prensa',
      'discos',
    ]);
  });
});

describe('searchExercises (plan T1, paso 1a)', () => {
  test("buscar 'sentadilla' devuelve la semilla 'Sentadilla trasera con barra'", () => {
    const found = searchExercises(SEED_EXERCISES, { q: 'sentadilla' });
    expect(found[0].name).toBe('Sentadilla trasera con barra');
  });

  test('la búsqueda ignora mayúsculas y tildes', () => {
    const found = searchExercises(SEED_EXERCISES, { q: 'SENTADILLA' });
    expect(found.map((e) => e.name)).toContain('Sentadilla trasera con barra');
    const press = searchExercises(SEED_EXERCISES, { q: 'press' });
    expect(press.map((e) => e.name)).toEqual([
      'Press de banca',
      'Press militar con barra',
      'Press inclinado con barra',
    ]);
    // 'biceps' sin tilde encuentra el músculo 'bíceps'.
    const biceps = searchExercises(SEED_EXERCISES, { q: 'biceps' });
    expect(biceps.map((e) => e.name)).toContain('Curl con barra');
    expect(biceps.map((e) => e.name)).toContain('Remo con barra');
  });

  test('sin query devuelve toda la biblioteca visible', () => {
    expect(searchExercises(SEED_EXERCISES, {})).toHaveLength(16);
  });

  test('filtro por músculo: piernas devuelve sentadillas, peso muerto y prensa', () => {
    const found = searchExercises(SEED_EXERCISES, { muscle: 'piernas' });
    // Hip thrust es glúteos/isquiotibiales en la semilla: no entra aquí.
    expect(found.map((e) => e.name)).toEqual([
      'Sentadilla trasera con barra',
      'Peso muerto convencional',
      'Sentadilla frontal',
      'Prensa de pierna',
    ]);
  });

  test('filtro por equipo: polea excluye los ejercicios de barra', () => {
    const found = searchExercises(SEED_EXERCISES, { equipment: 'polea' });
    expect(found.map((e) => e.name)).toEqual([
      'Jalón al pecho',
      'Extensión de tríceps en polea',
    ]);
  });

  test('query + filtros se combinan', () => {
    const found = searchExercises(SEED_EXERCISES, {
      q: 'press',
      equipment: 'banca',
    });
    expect(found.map((e) => e.name)).toEqual([
      'Press de banca',
      'Press inclinado con barra',
    ]);
  });
});

describe('visibilidad: un ejercicio propio no lo ve otro usuario (plan T1, paso 1b)', () => {
  test('otro usuario no ve el ejercicio propio de Manuel, solo el suyo', () => {
    const visible = visibleExercises(ALL_ROWS, 'usuario-otro');
    // Semilla (16) + su propio 'Mi curl raro' (id ...a1). El de Manuel
    // (id ...a2) no debe aparecer.
    expect(visible).toHaveLength(17);
    expect(
      visible.filter((e) => e.id === '00000000-0000-4000-8000-0000000000a2'),
    ).toEqual([]);
    expect(
      visible.filter((e) => e.id === '00000000-0000-4000-8000-0000000000a1'),
    ).toHaveLength(1);
  });

  test('Manuel sí ve su propio ejercicio además de la semilla', () => {
    const visible = visibleExercises(ALL_ROWS, 'usuario-manuel');
    expect(visible).toHaveLength(17);
    expect(
      visible.filter((e) => e.name === 'Mi curl raro'),
    ).toHaveLength(1);
  });

  test('la búsqueda respeta la visibilidad', () => {
    // 'raro' está en los dos ejercicios propios (uno de cada usuario).
    // Cada uno solo ve el suyo: el de Manuel (id ...a2) no aparece
    // para 'usuario-otro', y viceversa.
    const other = searchExercises(ALL_ROWS, {
      q: 'raro',
      userId: 'usuario-otro',
    });
    expect(other).toHaveLength(1);
    expect(other[0].id).toBe('00000000-0000-4000-8000-0000000000a1');
    const own = searchExercises(ALL_ROWS, {
      q: 'raro',
      userId: 'usuario-manuel',
    });
    expect(own).toHaveLength(1);
    expect(own[0].id).toBe('00000000-0000-4000-8000-0000000000a2');
  });
});

describe('filtro por gimnasio activo (Infinity Gym)', () => {
  test('solo muestra ejercicios usables con el equipo de Infinity Gym', () => {
    const usable = filterByGymEquipment(SEED_EXERCISES, INFINITY_GYM_EQUIPMENT);
    // Dominadas necesita 'barra dominadas' y Plancha 'suelo': no están
    // en el equipo del gimnasio semilla, así que quedan fuera hasta que
    // Manuel actualice el equipo de su gimnasio.
    expect(usable).toHaveLength(14);
    expect(usable.map((e) => e.name)).not.toContain('Dominadas');
    expect(usable.map((e) => e.name)).not.toContain('Plancha');
    expect(usable.map((e) => e.name)).toContain('Sentadilla trasera con barra');
  });
});

describe('validación zod en el borde', () => {
  test('crear propio válido: nombre, músculos, equipo y unilateral', () => {
    const parsed = exerciseCreateSchema.safeParse({
      name: 'Mi curl raro',
      muscle_groups: ['bíceps'],
      equipment: ['mancuernas'],
      unilateral: true,
    });
    expect(parsed.success).toBe(true);
  });

  test('crear propio inválido: nombre vacío, unilateral no booleano', () => {
    expect(
      exerciseCreateSchema.safeParse({
        name: '   ',
        muscle_groups: ['bíceps'],
        equipment: ['mancuernas'],
        unilateral: false,
      }).success,
    ).toBe(false);
    expect(
      exerciseCreateSchema.safeParse({
        name: 'Curl',
        muscle_groups: ['bíceps'],
        equipment: ['mancuernas'],
        unilateral: 'sí',
      }).success,
    ).toBe(false);
  });

  test('query: q, muscle y equipment son opcionales y con límite', () => {
    const parsed = exerciseQuerySchema.safeParse({
      q: 'sentadilla',
      muscle: 'piernas',
      equipment: 'barra',
    });
    expect(parsed.success).toBe(true);
    expect(exerciseQuerySchema.safeParse({}).success).toBe(true);
    expect(
      exerciseQuerySchema.safeParse({ q: 'x'.repeat(101) }).success,
    ).toBe(false);
  });
});

describe('store con cliente Supabase falso (patrón T0, cliente inyectable)', () => {
  /** Constructor de consultas falso: registra la tabla y devuelve filas. */
  function fakeClient(rows: ExerciseRow[], userId: string | null) {
    const calls: string[] = [];
    const query: Record<string, unknown> = {
      select: () => {
        calls.push('select');
        return query;
      },
      or: () => {
        calls.push('or');
        return query;
      },
      order: () => {
        calls.push('order');
        return query;
      },
      insert: () => {
        calls.push('insert');
        return query;
      },
      single: async () => ({ data: rows[0] ?? null, error: null }),
      then: (
        resolve: (v: { data: ExerciseRow[]; error: null }) => void,
      ) => resolve({ data: rows, error: null }),
    };
    const client = {
      from: (table: string) => {
        calls.push(`from:${table}`);
        return query;
      },
      auth: {
        getUser: async () => ({
          data: { user: userId ? { id: userId } : null },
          error: null,
        }),
      },
    };
    return { calls, client: client as unknown as ExerciseStoreClient };
  }

  test('listExercises pide la tabla exercises y devuelve las filas', async () => {
    const fake = fakeClient(SEED_EXERCISES, 'usuario-manuel');
    const rows = await listExercises(fake.client, 'usuario-manuel');
    expect(fake.calls).toContain('from:exercises');
    expect(rows).toHaveLength(16);
    expect(rows[0].name).toBe('Sentadilla trasera con barra');
  });

  test('createExercise inserta con user_id del usuario autenticado', async () => {
    const fake = fakeClient([OWN_EXERCISE], 'usuario-manuel');
    const created = await createExercise(fake.client, 'usuario-manuel', {
      name: 'Mi curl raro',
      muscle_groups: ['bíceps'],
      equipment: ['mancuernas'],
      unilateral: false,
    });
    expect(fake.calls).toContain('from:exercises');
    expect(fake.calls).toContain('insert');
    expect(created.user_id).toBe('usuario-manuel');
  });
});

describe('ExercisePicker (S11)', () => {
  const src = () =>
    fs.readFileSync(path.join(ROOT, 'components', 'ExercisePicker.tsx'), 'utf8');

  test('tiene buscador, filtros por músculo y equipo, y crear propio', () => {
    expect(src()).toContain('Buscar ejercicio');
    expect(src()).toContain('Crear ejercicio propio');
    expect(src()).toContain('Sin ejercicios con ese filtro');
    expect(src()).toContain('limpiar filtros');
  });

  test('usa solo clases de tokens, sin hex crudo', () => {
    expect(src()).not.toMatch(/#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})\b/);
    expect(src()).toContain('bg-surface');
    expect(src()).toContain('text-muted');
  });

  test('filtra por el equipo del gimnasio activo', () => {
    expect(src()).toContain('Infinity Gym');
  });
});

describe('ruta /api/exercises sin entorno Supabase', () => {
  // No hay .env.local ni vars en el entorno: getSupabaseClient tira
  // y la ruta debe devolver el error genérico, sin exponer el detalle.
  test('GET sin entorno: 500 server_error genérico', async () => {
    const { GET } = await import('../app/api/exercises/route');
    const res = await GET(new Request('http://localhost/api/exercises?q=sentadilla'));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'server_error' });
  });

  test('POST con body inválido: 400 invalid_input antes de tocar Supabase', async () => {
    const { POST } = await import('../app/api/exercises/route');
    const res = await POST(
      new Request('http://localhost/api/exercises', {
        method: 'POST',
        body: JSON.stringify({ name: '   ' }),
      }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_input' });
  });

  test('POST con body válido sin entorno: 500 server_error genérico', async () => {
    const { POST } = await import('../app/api/exercises/route');
    const res = await POST(
      new Request('http://localhost/api/exercises', {
        method: 'POST',
        body: JSON.stringify({
          name: 'Mi curl raro',
          muscle_groups: ['bíceps'],
          equipment: ['mancuernas'],
          unilateral: false,
        }),
      }),
    );
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'server_error' });
  });
});
