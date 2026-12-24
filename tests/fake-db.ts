/** Cliente de datos falso para las pruebas de sincronización. */
import type { SyncRemoteClient } from '../lib/sync/queue';

export type Row = Record<string, unknown>;

/**
 * Cliente de datos falso en memoria (patrón T3, recortado):
 * select/insert/update/delete con eq/in/order/limit/single
 * y thenable. En cada insert asigna `created_at` secuenciales
 * si la fila no lo trae; un campo explícito en la fila gana.
 */
export function fakeDb(
  seed: Record<string, Row[]>,
  userId: string | null,
) {
  const tables: Record<string, Row[]> = {};
  for (const [key, rows] of Object.entries(seed)) {
    tables[key] = rows.map((r) => ({ ...r }));
  }
  let counter = 0;
  const base = Date.parse('2026-12-14T17:00:00.000Z');
  const nextId = () => `fake-id-${++counter}`;

  const query = (table: string) => {
    let op: 'select' | 'insert' | 'update' | 'delete' = 'select';
    let insertRows: Row[] = [];
    let updatePatch: Row = {};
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
          return {
            id: nextId(),
            created_at: stamp,
            updated_at: stamp,
            ...r,
          };
        });
        rows.push(...inserted);
        return { data: inserted, error: null };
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
          const cmp = String(a[col] ?? '').localeCompare(
            String(b[col] ?? ''),
            'es',
          );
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
    client: client as unknown as SyncRemoteClient,
    tables,
  };
}
