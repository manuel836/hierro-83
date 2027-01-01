/** Lo que dejaron versiones anteriores se mira sin Dexie, pero se lee, se sube y se borra igual. */
import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { db, localSets, localSyncQueue } from '../lib/db/dexie';
import { deleteOld, oldOnlyLocal, oldPending, pushOld } from '../lib/db/old-queue';

beforeEach(async () => {
  await db.delete();
});
afterEach(() => vi.unstubAllGlobals());

const change = { entity: 'sets' as const, entityClientId: 'c1', operation: 'create' as const, payload: '{}' };

test('en un teléfono nuevo no hay nada, y mirar no crea la base', async () => {
  expect([await oldPending(), await oldOnlyLocal(), await pushOld()]).toEqual([0, 0, 0]);
  expect(await Dexie.exists('hierro83')).toBe(false);
  await deleteOld();
});

test('cuenta lo mismo que Dexie: lo pendiente y lo que quedó en conflicto', async () => {
  await db.open();
  expect(await oldPending()).toBe(0);
  await localSyncQueue.enqueue(change);
  await localSyncQueue.enqueue({ ...change, entityClientId: 'c2' });
  const id = await localSets.add({ clientId: 'c3', weightKg: 100, reps: 5 });
  await db.sets.update(id, { syncState: 'conflict' });
  await localSets.add({ clientId: 'c4', weightKg: 100, reps: 5 });
  expect([await oldPending(), await oldOnlyLocal()]).toEqual([2, 3]);
  expect(await oldOnlyLocal()).toBe(await localSyncQueue.onlyLocalCount());
});

test('lo pendiente sube como siempre, y si falla se queda', async () => {
  vi.stubGlobal('window', new EventTarget());
  // Tras `delete`, Dexie no se abre sola.
  await db.open();
  const payload = JSON.stringify({ operation: 'create', payload: { weightKg: 100, reps: 5 }, updatedAt: '2026-01-01T00:00:00Z' });
  await localSyncQueue.enqueue({ ...change, payload });
  const down = vi.fn(async () => new Response('{}', { status: 503 }));
  vi.stubGlobal('fetch', down);
  await pushOld().catch(() => {});
  expect(down).toHaveBeenCalled();
  expect(await oldPending()).toBe(1);
  vi.stubGlobal('fetch', async () => Response.json({ applied: [{ entity: 'sets', clientId: 'c1' }], conflicts: [] }));
  expect(await pushOld()).toBe(0);
});

test('borrar quita la base aunque Dexie la tenga abierta', async () => {
  await db.open();
  await localSyncQueue.enqueue(change);
  await deleteOld();
  expect(await Dexie.exists('hierro83')).toBe(false);
});

test('borrar a media subida no la deja renacer', async () => {
  vi.stubGlobal('window', new EventTarget());
  await db.open();
  const payload = JSON.stringify({ operation: 'create', payload: { weightKg: 100, reps: 5 }, updatedAt: '2026-01-01T00:00:00Z' });
  await localSyncQueue.enqueue({ ...change, payload });
  let answer = (_: Response) => {};
  const asked = new Promise<void>((started) => {
    vi.stubGlobal('fetch', () => {
      started();
      return new Promise<Response>((resolve) => (answer = resolve));
    });
  });
  const pushing = pushOld().catch(() => {});
  await asked;
  await deleteOld();
  answer(Response.json({ applied: [{ entity: 'sets', clientId: 'c1' }], conflicts: [] }));
  await pushing;
  expect(await Dexie.exists('hierro83')).toBe(false);
});
