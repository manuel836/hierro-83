/**
 * Tests de coaching — panel y asignación (T10, S18, F07).
 *
 * TDD: estos tests se escribieron antes que la implementación.
 *
 * Reglas duras (schema.sql, replica/):
 * - Un coach solo ve a un cliente con fila `coach_clients`
 *   con status 'active' (función SQL `is_active_coach`).
 * - Sin relación activa → 403, sin filtrar nada (el extraño
 *   no distingue entre "cliente inexistente" y "sin acceso").
 * - La lista del coach solo incluye relaciones activas
 *   (archived/former quedan fuera).
 * - Asignar programa u objetivo solo lo puede hacer el coach
 *   activo; el objetivo se actualiza si ya existe (sin duplicar
 *   fila para el mismo applies_to).
 * - En v1 el coach y el atleta son la misma persona (Manuel),
 *   pero el schema prohíbe coach_id = client_id
 *   (`coach_is_not_client`); la separación coach/cliente con
 *   RLS se implementa desde el día 1 con clientes distintos.
 */
import { describe, expect, test } from 'vitest';
import {
  assignNutritionTarget,
  assignProgram,
  getClientOverview,
  listClients,
  type CoachStoreClient,
} from '../lib/coach/store';
import { assignBodySchema } from '../lib/validation/coach';

const COACH_ID = '11111111-1111-4111-8111-111111111111';
const CLIENT_ID = '22222222-2222-4222-8222-222222222222';
const STRANGER_ID = '33333333-3333-4333-8333-333333333333';
const SESSION_ID = '44444444-4444-4444-8444-444444444444';

type Row = Record<string, unknown>;

/**
 * Cliente de datos falso en memoria (patrón T3/T8/T9):
 * select/insert/update/upsert con eq/in/order/limit/single
 * y thenable.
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
    let op: 'select' | 'insert' | 'update' | 'upsert' = 'select';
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
      is: (col: string, val: unknown) => {
        filters.push((r) => (r[col] ?? null) === val);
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
    client: client as unknown as CoachStoreClient,
    tables,
  };
}

/** Base con Manuel como coach activo de un cliente, y un extraño. */
function seededFake() {
  return fakeDb(
    {
      profiles: [
        {
          id: COACH_ID,
          name: 'Manuel',
          email: 'manuel@ejemplo.local',
          units: 'kg',
          language: 'es',
        },
        {
          id: CLIENT_ID,
          name: 'Atleta',
          email: 'atleta@ejemplo.local',
          units: 'kg',
          language: 'es',
        },
      ],
      coach_clients: [
        {
          id: 'cc-1',
          coach_id: COACH_ID,
          client_id: CLIENT_ID,
          status: 'active',
        },
        {
          id: 'cc-2',
          coach_id: COACH_ID,
          client_id: STRANGER_ID,
          status: 'archived',
        },
      ],
      workout_sessions: [
        {
          id: SESSION_ID,
          user_id: CLIENT_ID,
          template_id: null,
          status: 'completed',
          started_at: '2026-12-14T17:00:00.000Z',
        },
      ],
      sets: [
        {
          id: 'set-1',
          session_id: SESSION_ID,
          user_id: CLIENT_ID,
          exercise_id: '00000000-0000-4000-8000-000000000001',
          set_index: 0,
          weight_kg: 100,
          reps: 5,
        },
      ],
      body_weight_logs: [
        { id: 'w-1', user_id: CLIENT_ID, log_date: '2026-12-14', weight_kg: 90 },
        { id: 'w-2', user_id: CLIENT_ID, log_date: '2026-12-13', weight_kg: 90.4 },
      ],
      nutrition_targets: [
        {
          id: 't-1',
          user_id: CLIENT_ID,
          applies_to: 'default',
          kcal: 2600,
          protein_g: 200,
          carbs_g: 270,
          fat_g: 80,
        },
      ],
      food_logs: [
        {
          id: 'fl-1',
          user_id: CLIENT_ID,
          food_id: '33333333-3333-4333-8333-333333333333',
          log_date: '2026-12-14',
          meal: 'comida',
          servings: 2,
          kcal: 312.8,
          protein_g: 62,
          carbs_g: 0,
          fat_g: 7.2,
        },
      ],
      programs: [],
    },
    COACH_ID,
  );
}

describe('panel de coach (plan T10, paso 1)', () => {
  test('coach con relación activa ve el overview del cliente', async () => {
    const fake = seededFake();
    const overview = await getClientOverview(fake.client, COACH_ID, CLIENT_ID);
    expect(overview.client.id).toBe(CLIENT_ID);
    expect(overview.client.name).toBe('Atleta');
    expect(overview.sessions).toBeDefined();
    expect(overview.sessions).toHaveLength(1);
    expect(overview.sessions[0].id).toBe(SESSION_ID);
    expect(overview.weightLogs).toHaveLength(2);
    expect(overview.weightLogs[0].weightKg).toBe(90);
    expect(overview.nutritionTargets).toHaveLength(1);
    expect(overview.nutritionTargets[0].kcal).toBe(2600);
    expect(overview.recentFoodLogs).toHaveLength(1);
  });

  test('coach sin relación activa no ve nada (403)', async () => {
    const fake = seededFake();
    await expect(
      getClientOverview(fake.client, STRANGER_ID, CLIENT_ID),
    ).rejects.toMatchObject({ status: 403 });
    // La relación archivada tampoco da acceso.
    await expect(
      getClientOverview(fake.client, COACH_ID, STRANGER_ID),
    ).rejects.toMatchObject({ status: 403 });
  });

  test('la lista del coach solo incluye relaciones activas', async () => {
    const fake = seededFake();
    const clients = await listClients(fake.client, COACH_ID);
    expect(clients).toHaveLength(1);
    expect(clients[0].clientId).toBe(CLIENT_ID);
    expect(clients[0].name).toBe('Atleta');
    expect(await listClients(fake.client, STRANGER_ID)).toHaveLength(0);
  });
});

describe('asignación de programa/objetivo por el coach', () => {
  test('coach activo asigna un programa al cliente', async () => {
    const fake = seededFake();
    const program = await assignProgram(fake.client, COACH_ID, CLIENT_ID, {
      name: 'Mesociclo 2 — Fuerza',
      weeks: 4,
    });
    expect(program.user_id).toBe(CLIENT_ID);
    expect(program.coach_id).toBe(COACH_ID);
    expect(program.name).toBe('Mesociclo 2 — Fuerza');
    expect(program.weeks).toBe(4);
    expect(fake.tables.programs).toHaveLength(1);
  });

  test('extraño no puede asignar programa (403, nada creado)', async () => {
    const fake = seededFake();
    await expect(
      assignProgram(fake.client, STRANGER_ID, CLIENT_ID, {
        name: 'Mesociclo 2 — Fuerza',
        weeks: 4,
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect(fake.tables.programs).toHaveLength(0);
  });

  test('asignar objetivo actualiza el existente sin duplicar', async () => {
    const fake = seededFake();
    const target = await assignNutritionTarget(fake.client, COACH_ID, CLIENT_ID, {
      applies_to: 'default',
      kcal: 2400,
      protein_g: 200,
      carbs_g: 240,
      fat_g: 75,
    });
    expect(target.kcal).toBe(2400);
    expect(target.user_id).toBe(CLIENT_ID);
    expect(
      fake.tables.nutrition_targets.filter(
        (t) => t.user_id === CLIENT_ID && t.applies_to === 'default',
      ),
    ).toHaveLength(1);
    // Un objetivo de descanso es una fila distinta, no un duplicado.
    await assignNutritionTarget(fake.client, COACH_ID, CLIENT_ID, {
      applies_to: 'rest',
      kcal: 2335,
      protein_g: 200,
      carbs_g: 215,
      fat_g: 75,
    });
    expect(fake.tables.nutrition_targets).toHaveLength(2);
  });

  test('extraño no puede asignar objetivo (403)', async () => {
    const fake = seededFake();
    await expect(
      assignNutritionTarget(fake.client, STRANGER_ID, CLIENT_ID, {
        applies_to: 'default',
        kcal: 2400,
        protein_g: 200,
        carbs_g: 240,
        fat_g: 75,
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect(fake.tables.nutrition_targets).toHaveLength(1);
  });
});

describe('validación zod en el borde', () => {
  test('assignBodySchema exige al menos programa u objetivo', () => {
    expect(assignBodySchema.safeParse({}).success).toBe(false);
    expect(
      assignBodySchema.safeParse({
        program: { name: 'Mesociclo 2', weeks: 4 },
      }).success,
    ).toBe(true);
    expect(
      assignBodySchema.safeParse({
        target: { kcal: 2600, protein_g: 200, carbs_g: 270, fat_g: 80 },
      }).success,
    ).toBe(true);
    expect(
      assignBodySchema.safeParse({
        program: { name: 'X', weeks: 0 },
      }).success,
    ).toBe(false);
    expect(
      assignBodySchema.safeParse({
        program: { name: 'X', weeks: 53 },
      }).success,
    ).toBe(false);
    expect(
      assignBodySchema.safeParse({
        target: { kcal: 100, protein_g: 200, carbs_g: 270, fat_g: 80 },
      }).success,
    ).toBe(false);
  });
});
