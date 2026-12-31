/**
 * Tests de importar Strong (CSV) + exportar/eliminar datos (T9, F06, S21).
 *
 * TDD: estos tests se escribieron antes que la implementación.
 *
 * Formato CSV de Strong (exportación de la app Strong, documentado
 * en lib/import/strong.ts): cabecera
 * Date,Workout Name,Exercise Name,Set Order,Weight,Weight Unit,
 * Reps,RPE,Distance,Distance Unit,Seconds,Notes,Workout Notes,
 * Workout Duration (seconds), con fecha ISO "YYYY-MM-DD HH:mm:ss".
 * El recon (F06) advierte que abrir el CSV en una hoja de cálculo
 * rompe el formato de fecha: una fecha no-ISO se reporta como
 * sin emparejar, sin romper la importación.
 *
 * Reglas duras:
 * - kg/lb se confirma ANTES de importar (sin weightUnit, 400).
 * - CSV > 5 MB se rechaza (400), sin tocar la BD.
 * - Una fila sin emparejar (fecha rota o ejercicio desconocido)
 *   no tumba el resto: va a `unmatched` y el resto se importa.
 * - Reimportar el mismo CSV no duplica sesiones (misma fecha
 *   de inicio ya importada → se salta el grupo).
 * - Exportar devuelve TODOS mis datos; borrar la cuenta los
 *   elimina (countMyRows = 0) y anonimiza (vacía el texto) las
 *   revisiones que escribí como coach, sin borrar el historial
 *   del cliente.
 */
import { describe, expect, test } from 'vitest';
import { SEED_EXERCISES } from '../lib/exercises/seed-exercises';
import {
  countMyRows,
  deleteMe,
  exportMe,
  getProfile,
  importStrong,
  parseStrongCsv,
  updateProfile,
  type ImportStoreClient,
} from '../lib/import/strong';
import {
  deleteConfirmSchema,
  importBodySchema,
  profilePatchSchema,
  MAX_CSV_BYTES,
} from '../lib/validation/import';

const MANUEL_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_ID = '22222222-2222-4222-8222-222222222222';
const SQUAT_ID = '00000000-0000-4000-8000-000000000001';
const BENCH_ID = '00000000-0000-4000-8000-000000000002';
const DEADLIFT_ID = '00000000-0000-4000-8000-000000000003';
const CHICKEN_ID = '33333333-3333-4333-8333-333333333333';
const SESSION_ID = '44444444-4444-4444-8444-444444444444';

const HEADER =
  'Date,Workout Name,Exercise Name,Set Order,Weight,Weight Unit,Reps,RPE,Distance,Distance Unit,Seconds,Notes,Workout Notes,Workout Duration (seconds)';

const VALID_CSV = [
  HEADER,
  '2026-12-01 17:00:00,Día A,Sentadilla trasera con barra,1,100,kg,5,,,,,,3600',
  '2026-12-01 17:00:00,Día A,Sentadilla trasera con barra,2,100,kg,5,,,,,,3600',
  '2026-12-02 17:00:00,Día B,Peso muerto convencional,1,150,kg,5,,,,,,3000',
].join('\n');

/** Una fila con fecha rota (como si el CSV hubiera pasado por una hoja de cálculo). */
const BROKEN_DATE_CSV = [
  HEADER,
  '2026-12-01 17:00:00,Día A,Sentadilla trasera con barra,1,100,kg,5,,,,,,3600',
  '2026-12-01 17:00:00,Día A,Sentadilla trasera con barra,2,100,kg,5,,,,,,3600',
  'no-es-una-fecha,Día A,Press de banca,1,80,kg,5,,,,,,3600',
  '2026-12-02 17:00:00,Día B,Peso muerto convencional,1,150,kg,5,,,,,,3000',
].join('\n');

const LB_CSV = [
  HEADER,
  '2026-12-01 17:00:00,Día A,Sentadilla trasera con barra,1,100,lb,5,,,,,,3600',
].join('\n');

const UNKNOWN_EXERCISE_CSV = [
  HEADER,
  '2026-12-01 17:00:00,Día A,Ejercicio inventado xyz,1,100,kg,5,,,,,,3600',
  '2026-12-01 17:00:00,Día A,Sentadilla trasera con barra,1,100,kg,5,,,,,,3600',
].join('\n');

type Row = Record<string, unknown>;

/** Ejercicios semilla con id (la semilla real no trae id; el fake los necesita). */
function seedExerciseRows(): Row[] {
  const ids = [SQUAT_ID, BENCH_ID, DEADLIFT_ID];
  return SEED_EXERCISES.slice(0, 3).map((ex, i) => ({
    id: ids[i],
    user_id: null,
    name: ex.name,
    muscle_groups: ex.muscle_groups,
    equipment: ex.equipment,
    unilateral: false,
  }));
}

/**
 * Cliente de datos falso en memoria (patrón T3/T8, ampliado):
 * select/insert/update/delete/upsert con eq/in/or/order/limit/
 * single y thenable. `.or()` entiende `col.is.null` y
 * `col.eq.valor` separados por coma.
 */
function fakeDb(seed: Record<string, Row[]>, userId: string | null) {
  const tables: Record<string, Row[]> = {};
  for (const [key, rows] of Object.entries(seed)) {
    tables[key] = rows.map((r) => ({ ...r }));
  }
  let counter = 0;
  const base = Date.parse('2026-12-14T17:00:00.000Z');
  const nextId = () => `fake-id-${++counter}`;

  const query = (table: string) => {
    let op: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select';
    let insertRows: Row[] = [];
    let updatePatch: Row = {};
    let upsertConflict: string[] = [];
    const filters: Array<(r: Row) => boolean> = [];
    let orderCol: string | null = null;
    let orderAsc = true;
    let limitN: number | null = null;

    async function run(): Promise<{ data: Row[]; error: null }> {
      const rows = tables[table] ?? (tables[table] = []);
      if (op === 'insert') {
        const inserted = insertRows.map((r) => {
          const stamp = new Date(base + counter * 1000).toISOString();
          counter += 1;
          return { id: nextId(), created_at: stamp, updated_at: stamp, ...r };
        });
        rows.push(...inserted);
        return { data: inserted, error: null };
      }
      if (op === 'upsert') {
        const out: Row[] = [];
        for (const r of insertRows) {
          const existing = rows.find((row) =>
            upsertConflict.every((col) => row[col] === r[col]),
          );
          if (existing) {
            Object.assign(existing, r);
            out.push(existing);
          } else {
            const stamp = new Date(base + counter * 1000).toISOString();
            counter += 1;
            const created = {
              id: nextId(),
              created_at: stamp,
              updated_at: stamp,
              ...r,
            };
            rows.push(created);
            out.push(created);
          }
        }
        return { data: out, error: null };
      }
      if (op === 'update') {
        const matched = rows.filter((r) => filters.every((f) => f(r)));
        for (const row of matched) Object.assign(row, updatePatch);
        return { data: matched, error: null };
      }
      if (op === 'delete') {
        const matched = rows.filter((r) => filters.every((f) => f(r)));
        tables[table] = rows.filter((r) => !filters.every((f) => f(r)));
        return { data: matched, error: null };
      }
      let out = rows.filter((r) => filters.every((f) => f(r)));
      if (orderCol) {
        const col = orderCol;
        out = [...out].sort((a, b) => {
          const cmp = String(a[col] ?? '').localeCompare(String(b[col] ?? ''), 'es');
          return orderAsc ? cmp : -cmp;
        });
      }
      if (limitN !== null) out = out.slice(0, limitN);
      return { data: out, error: null };
    }

    const api: Record<string, unknown> = {
      select: () => api,
      insert: (rows: Row | Row[]) => {
        op = 'insert';
        insertRows = Array.isArray(rows) ? rows : [rows];
        return api;
      },
      upsert: (rows: Row | Row[], opts?: { onConflict?: string }) => {
        op = 'upsert';
        insertRows = Array.isArray(rows) ? rows : [rows];
        upsertConflict = (opts?.onConflict ?? '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        return api;
      },
      update: (patch: Row) => {
        op = 'update';
        updatePatch = patch;
        return api;
      },
      delete: () => {
        op = 'delete';
        return api;
      },
      eq: (col: string, val: unknown) => {
        filters.push((r) => r[col] === val);
        return api;
      },
      in: (col: string, vals: unknown[]) => {
        filters.push((r) => vals.includes(r[col]));
        return api;
      },
      or: (expr: string) => {
        const clauses = expr.split(',').map((c) => c.trim());
        filters.push((r) =>
          clauses.some((c) => {
            const [col, opName, ...rest] = c.split('.');
            if (opName === 'is' && rest.join('.') === 'null') return r[col] == null;
            if (opName === 'eq') return String(r[col]) === rest.join('.');
            return false;
          }),
        );
        return api;
      },
      order: (col: string, opts?: { ascending?: boolean }) => {
        orderCol = col;
        orderAsc = opts?.ascending !== false;
        return api;
      },
      limit: (n: number) => {
        limitN = n;
        return api;
      },
      single: async () => {
        const res = await run();
        if (!res.data || res.data.length === 0) {
          return { data: null, error: { message: 'not_found' } };
        }
        return { data: res.data[0], error: null };
      },
      then: (
        resolve: (v: { data: Row[]; error: null }) => void,
        reject?: (e: unknown) => void,
      ) => run().then(resolve, reject),
    };
    return api;
  };

  const client = {
    from: (table: string) => query(table),
    auth: {
      getUser: async () => ({
        data: { user: userId ? { id: userId } : null },
        error: null,
      }),
    },
  };
  return {
    client: client as unknown as ImportStoreClient,
    tables,
  };
}

/** Base con datos de Manuel para exportar/borrar. */
function seededFake() {
  return fakeDb(
    {
      profiles: [
        {
          id: MANUEL_ID,
          name: 'Manuel',
          email: 'manuel@ejemplo.local',
          units: 'kg',
          language: 'es',
        },
      ],
      exercises: seedExerciseRows(),
      workout_templates: [
        { id: 'template-1', user_id: MANUEL_ID, folder: 'Powerlifting', name: 'Día A — Sentadilla' },
      ],
      template_exercises: [
        { id: 'te-1', template_id: 'template-1', exercise_id: SQUAT_ID },
      ],
      workout_sessions: [
        {
          id: SESSION_ID,
          client_id: '00000000-0000-4000-8000-0000000000a1',
          user_id: MANUEL_ID,
          template_id: 'template-1',
          status: 'completed',
          started_at: '2026-12-01T17:00:00.000Z',
        },
      ],
      sets: [
        {
          id: 'set-1',
          client_id: '00000000-0000-4000-8000-0000000000a2',
          session_id: SESSION_ID,
          user_id: MANUEL_ID,
          exercise_id: SQUAT_ID,
          set_index: 0,
          weight_kg: 100,
          reps: 5,
        },
        {
          id: 'set-2',
          client_id: '00000000-0000-4000-8000-0000000000a3',
          session_id: SESSION_ID,
          user_id: MANUEL_ID,
          exercise_id: SQUAT_ID,
          set_index: 1,
          weight_kg: 100,
          reps: 5,
        },
      ],
      foods: [
        {
          id: CHICKEN_ID,
          user_id: null,
          name: 'Pechuga de pollo cocida',
          source: 'seed',
        },
      ],
      food_logs: [
        {
          id: 'fl-1',
          client_id: '00000000-0000-4000-8000-0000000000a4',
          user_id: MANUEL_ID,
          food_id: CHICKEN_ID,
          log_date: '2026-12-14',
          meal: 'comida',
          servings: 2,
          kcal: 312.8,
          protein_g: 62,
          carbs_g: 0,
          fat_g: 7.2,
        },
        {
          id: 'fl-2',
          client_id: '00000000-0000-4000-8000-0000000000a5',
          user_id: MANUEL_ID,
          food_id: CHICKEN_ID,
          log_date: '2026-12-14',
          meal: 'cena',
          servings: 1,
          kcal: 156.4,
          protein_g: 31,
          carbs_g: 0,
          fat_g: 3.6,
        },
      ],
      nutrition_targets: [
        { id: 't-1', user_id: MANUEL_ID, applies_to: 'default', kcal: 2600, protein_g: 200, carbs_g: 270, fat_g: 80 },
      ],
      body_weight_logs: [
        { id: 'w-1', user_id: MANUEL_ID, log_date: '2026-12-14', weight_kg: 90 },
      ],
      body_measurements: [],
      water_logs: [{ id: 'wa-1', user_id: MANUEL_ID, log_date: '2026-12-14', ml: 500 }],
      nutrition_plans: [{ id: 'np-1', user_id: MANUEL_ID, status: 'active' }],
      nutrition_reviews: [{ id: 'nr-1', user_id: MANUEL_ID, plan_id: 'np-1', week: 1 }],
      shop_prices: [{ id: 'sp-1', user_id: MANUEL_ID, good: 'huevo' }],
      shop_prefs: [{ user_id: MANUEL_ID, prefs: {} }],
      ai_access: [{ user_id: MANUEL_ID }],
      ai_use: [{ user_id: MANUEL_ID, day: '2026-12-24', task: 'food', uses: 2 }],
      technique_sets: [{ id: 'te-1', user_id: MANUEL_ID, lift: 'squat' }],
      lift_goals: [{ user_id: MANUEL_ID, lift: 'squat', target_kg: 180 }],
      water_profiles: [{ user_id: MANUEL_ID, answers: { doctor: 'ask' } }],
      progress_photos: [],
      cardio_logs: [],
      sleep_logs: [],
      personal_records: [
        { id: 'pr-1', user_id: MANUEL_ID, exercise_id: SQUAT_ID, rep_range: '4-6', weight_kg: 100, reps: 5 },
      ],
      programs: [],
      program_days: [],
      coach_codes: [{ coach_id: MANUEL_ID, code: 'ABCD2345' }],
      coach_clients: [
        { id: 'cc-1', coach_id: MANUEL_ID, client_id: OTHER_ID, status: 'active' },
      ],
      session_reviews: [
        {
          id: 'sr-coach',
          session_id: SESSION_ID,
          coach_id: MANUEL_ID,
          client_id: OTHER_ID,
          feedback: 'Baja 2.5 kg en la 4ª serie',
          next_session_note: 'Sentadilla 4x5 a 97.5',
        },
        {
          id: 'sr-client',
          session_id: SESSION_ID,
          coach_id: OTHER_ID,
          client_id: MANUEL_ID,
          feedback: 'Buen control del despegue',
          next_session_note: '',
        },
      ],
      check_ins: [
        { id: 'ci-1', coach_client_id: 'cc-1', client_id: OTHER_ID, coach_id: MANUEL_ID, due_date: '2026-12-14', status: 'pending' },
      ],
      coach_messages: [
        { id: 'cm-1', coach_client_id: 'cc-1', sender_id: MANUEL_ID, body: 'Hola' },
      ],
    },
    MANUEL_ID,
  );
}

describe('parseStrongCsv (puro, sin red)', () => {
  test('CSV válido: 2 sesiones, 3 series, 0 sin emparejar', () => {
    const parsed = parseStrongCsv(VALID_CSV, SEED_EXERCISES, 'kg');
    expect(parsed.sessions).toHaveLength(2);
    expect(parsed.sessions[0].sets).toHaveLength(2);
    expect(parsed.sessions[1].sets).toHaveLength(1);
    expect(parsed.unmatched).toHaveLength(0);
    expect(parsed.sessions[0].sets[0].weightKg).toBe(100);
    expect(parsed.sessions[0].sets[0].exerciseName).toBe('Sentadilla trasera con barra');
  });

  test('fecha rota: la fila va a unmatched, el resto se parsea', () => {
    const parsed = parseStrongCsv(BROKEN_DATE_CSV, SEED_EXERCISES, 'kg');
    expect(parsed.unmatched).toHaveLength(1);
    expect(parsed.unmatched[0].reason).toBe('invalid_date');
    expect(parsed.sessions).toHaveLength(2);
  });

  test('ejercicio desconocido: unmatched sin tumbar la sesión', () => {
    const parsed = parseStrongCsv(UNKNOWN_EXERCISE_CSV, SEED_EXERCISES, 'kg');
    expect(parsed.unmatched).toHaveLength(1);
    expect(parsed.unmatched[0].reason).toBe('exercise_not_matched');
    expect(parsed.sessions).toHaveLength(1);
    expect(parsed.sessions[0].sets).toHaveLength(1);
  });

  test('lb se convierte a kg (100 lb = 45.36 kg)', () => {
    const parsed = parseStrongCsv(LB_CSV, SEED_EXERCISES, 'lb');
    expect(parsed.sessions[0].sets[0].weightKg).toBeCloseTo(45.36, 2);
  });

  test('sin cabecera de Strong: error de columnas', () => {
    expect(() =>
      parseStrongCsv('fecha,cosa\n2026-12-01,x', SEED_EXERCISES, 'kg'),
    ).toThrow('missing_columns');
  });
});

describe('parseStrongCsv: comillas y saltos de línea', () => {
  const row = (order: number, notes: string) =>
    `2026-12-01 17:00:00,Día A,Sentadilla trasera con barra,${order},100,kg,5,,,,,${notes},,3600`;
  const notesOf = (rows: string[], eol = '\n') => {
    const parsed = parseStrongCsv(
      [HEADER, ...rows].join(eol),
      SEED_EXERCISES,
      'kg',
    );
    expect(parsed.unmatched).toEqual([]);
    return parsed.sessions.flatMap((s) => s.sets.map((x) => x.notes));
  };

  test('una nota con salto de línea y comillas no rompe las filas', () => {
    for (const eol of ['\n', '\r\n', '\r']) {
      expect(
        notesOf([row(1, '"bajé ""lento"",\nbien"'), row(2, 'ok')], eol),
      ).toEqual(['bajé "lento",\nbien', 'ok']);
    }
  });

  test('una comilla sin cerrar no se traga las filas siguientes', () => {
    expect(notesOf([row(1, '"sin cerrar'), row(2, 'ok')])).toEqual([
      '"sin cerrar',
      'ok',
    ]);
    expect(notesOf([row(1, '"sin cerrar'), row(2, '"otra"')])).toEqual([
      '"sin cerrar',
      'otra',
    ]);
  });

  test('una nota con una fecha y comas dentro no se toma por otra fila', () => {
    const note = 'dolió\n2026-11-20, rodilla, leve';
    expect(notesOf([row(1, `"${note}"`), row(2, 'ok')])).toEqual([note, 'ok']);
  });

  test('miles de renglones vacíos en una nota no cuelgan el importador', () => {
    const note = `a${'\n'.repeat(200_000)}b`;
    expect(notesOf([row(1, `"${note}"`), row(2, 'ok')])).toEqual([note, 'ok']);
  });

  test('una comilla en medio de un campo es texto normal', () => {
    expect(notesOf([row(1, 'Curl 21"s'), row(2, 'ok')])).toEqual([
      'Curl 21"s',
      'ok',
    ]);
  });
});

describe('importStrong (plan T9, paso 1a)', () => {
  test('CSV Strong con fecha rota se reporta sin emparejar, no rompe la importación', async () => {
    const fake = fakeDb({ exercises: seedExerciseRows() }, MANUEL_ID);
    const r = await importStrong(fake.client, MANUEL_ID, BROKEN_DATE_CSV, {
      weightUnit: 'kg',
    });
    expect(r.unmatched).toHaveLength(1);
    expect(r.sessions).toBeGreaterThan(0);
    expect(r.sessions).toBe(2);
    expect(r.sets).toBe(3);
    expect(fake.tables.workout_sessions).toHaveLength(2);
    expect(fake.tables.sets).toHaveLength(3);
  });

  test('sin weightUnit confirmado: 400, no se importa nada', async () => {
    const fake = fakeDb({ exercises: seedExerciseRows() }, MANUEL_ID);
    await expect(
      importStrong(fake.client, MANUEL_ID, VALID_CSV, {} as never),
    ).rejects.toMatchObject({ status: 400 });
    expect(fake.tables.workout_sessions ?? []).toHaveLength(0);
  });

  test('CSV mayor de 5 MB se rechaza sin tocar la BD', async () => {
    const fake = fakeDb({ exercises: seedExerciseRows() }, MANUEL_ID);
    await expect(
      importStrong(fake.client, MANUEL_ID, 'x'.repeat(MAX_CSV_BYTES + 1), {
        weightUnit: 'kg',
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(fake.tables.workout_sessions ?? []).toHaveLength(0);
  });

  test('reimportar el mismo CSV no duplica sesiones ni series', async () => {
    const fake = fakeDb({ exercises: seedExerciseRows() }, MANUEL_ID);
    const first = await importStrong(fake.client, MANUEL_ID, VALID_CSV, {
      weightUnit: 'kg',
    });
    expect(first.sessions).toBe(2);
    const second = await importStrong(fake.client, MANUEL_ID, VALID_CSV, {
      weightUnit: 'kg',
    });
    expect(second.sessions).toBe(0);
    expect(second.sets).toBe(0);
    expect(fake.tables.workout_sessions).toHaveLength(2);
    expect(fake.tables.sets).toHaveLength(3);
  });
});

describe('exportar y borrar (plan T9, paso 1b)', () => {
  test('exportar devuelve todos mis datos y borrar la cuenta los elimina', async () => {
    const fake = seededFake();
    const dump = await exportMe(fake.client, MANUEL_ID);
    expect(dump.foodLogs.length).toBeGreaterThan(0);
    expect(dump.foodLogs).toHaveLength(2);
    expect(dump.sessions).toHaveLength(1);
    expect(dump.sets).toHaveLength(2);
    expect(dump.weightLogs).toHaveLength(1);
    expect(dump.profile?.name).toBe('Manuel');
    expect(dump.nutritionTargets).toHaveLength(1);
    expect(dump.nutritionPlans).toHaveLength(1);
    expect(dump.nutritionReviews).toHaveLength(1);
    // Defecto que había: el agua no salía en la exportación.
    expect(dump.waterLogs).toHaveLength(1);
    expect(dump.shopPrices).toHaveLength(1);
    expect(dump.shopPrefs).toHaveLength(1);
    expect(dump.aiAccess).toHaveLength(1);
    expect(dump.aiUse).toHaveLength(1);
    expect(dump.techniqueSets).toHaveLength(1);
    expect(dump.liftGoals).toHaveLength(1);
    expect(dump.waterProfiles).toHaveLength(1);
    expect(dump.coachCodes).toHaveLength(1);

    // Sin la tabla más nueva (falta su migración) falla antes de borrar nada.
    const broken = {
      from: (table: string) =>
        table === 'coach_codes'
          ? { delete: () => ({ eq: async () => ({ data: null, error: { code: 'PGRST205' } }) }) }
          : fake.client.from(table),
    } as unknown as typeof fake.client;
    await expect(deleteMe(broken, MANUEL_ID)).rejects.toMatchObject({ status: 500 });
    expect(await exportMe(fake.client, MANUEL_ID)).toEqual({ ...dump, exportedAt: expect.any(String) });

    const result = await deleteMe(fake.client, MANUEL_ID);
    expect(result.anonymizedReviews).toBe(1);
    expect(await countMyRows(fake.client, MANUEL_ID)).toBe(0);
    expect(fake.tables.food_logs).toHaveLength(0);
    expect(fake.tables.workout_sessions).toHaveLength(0);
    expect(fake.tables.profiles).toHaveLength(0);
    expect(fake.tables.water_logs).toHaveLength(0);
    expect(fake.tables.nutrition_plans).toHaveLength(0);
    expect(fake.tables.nutrition_reviews).toHaveLength(0);
    expect(fake.tables.shop_prices).toHaveLength(0);
    expect(fake.tables.shop_prefs).toHaveLength(0);
    expect(fake.tables.ai_access).toHaveLength(0);
    expect(fake.tables.technique_sets).toHaveLength(0);
    expect(fake.tables.lift_goals).toHaveLength(0);
    expect(fake.tables.water_profiles).toHaveLength(0);
    expect(fake.tables.coach_codes).toHaveLength(0);
    // La revisión que escribí como coach se anonimiza, no se borra:
    // el cliente conserva el historial sin mi texto.
    expect(fake.tables.session_reviews).toHaveLength(1);
    expect(fake.tables.session_reviews[0].feedback).toBe('');
    expect(fake.tables.session_reviews[0].next_session_note).toBe('');
    // El autor lo quita la base al borrar el perfil (on delete set
    // null); lo comprueba e2e-live/rls.spec.ts contra Postgres real.
    // La revisión donde yo era el cliente sí se borra con mis datos.
    expect(
      fake.tables.session_reviews.filter((r) => r.client_id === MANUEL_ID),
    ).toHaveLength(0);
    await expect(getProfile(fake.client, MANUEL_ID)).rejects.toMatchObject({
      status: 404,
    });
  });

  test('exportar no incluye datos de otro usuario', async () => {
    const fake = seededFake();
    fake.tables.food_logs.push({
      id: 'fl-other',
      user_id: OTHER_ID,
      food_id: CHICKEN_ID,
      log_date: '2026-12-14',
      meal: 'comida',
      servings: 1,
      kcal: 100,
      protein_g: 10,
      carbs_g: 10,
      fat_g: 2,
    });
    const dump = await exportMe(fake.client, MANUEL_ID);
    expect(dump.foodLogs).toHaveLength(2);
    expect(dump.foodLogs.every((f) => f.user_id === MANUEL_ID)).toBe(true);
  });
});

describe('perfil: leer y actualizar unidades/idioma', () => {
  test('getProfile devuelve el perfil y updateProfile cambia unidades a lb', async () => {
    const fake = seededFake();
    const before = await getProfile(fake.client, MANUEL_ID);
    expect(before.units).toBe('kg');
    expect(before.language).toBe('es');
    const after = await updateProfile(fake.client, MANUEL_ID, { units: 'lb' });
    expect(after.units).toBe('lb');
    expect(after.language).toBe('es');
    expect((await getProfile(fake.client, MANUEL_ID)).units).toBe('lb');
  });

  test('otro usuario no lee mi perfil (404)', async () => {
    const fake = seededFake();
    await expect(getProfile(fake.client, OTHER_ID)).rejects.toMatchObject({
      status: 404,
    });
  });
});

describe('validación zod en el borde', () => {
  test('importBodySchema exige csv y weightUnit kg/lb', () => {
    expect(importBodySchema.safeParse({ csv: VALID_CSV }).success).toBe(false);
    expect(
      importBodySchema.safeParse({ csv: VALID_CSV, weightUnit: 'stones' })
        .success,
    ).toBe(false);
    expect(
      importBodySchema.safeParse({ csv: VALID_CSV, weightUnit: 'kg' }).success,
    ).toBe(true);
    expect(
      importBodySchema.safeParse({
        csv: 'x'.repeat(MAX_CSV_BYTES + 1),
        weightUnit: 'kg',
      }).success,
    ).toBe(false);
  });

  test('deleteConfirmSchema exige confirm: true', () => {
    expect(deleteConfirmSchema.safeParse({}).success).toBe(false);
    expect(deleteConfirmSchema.safeParse({ confirm: false }).success).toBe(false);
    expect(deleteConfirmSchema.safeParse({ confirm: true }).success).toBe(true);
  });

  test('profilePatchSchema exige al menos un campo válido', () => {
    expect(profilePatchSchema.safeParse({}).success).toBe(false);
    expect(profilePatchSchema.safeParse({ units: 'stones' }).success).toBe(false);
    expect(profilePatchSchema.safeParse({ language: 'es' }).success).toBe(true);
  });
});
