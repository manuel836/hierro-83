/** Borrar la cuenta no depende del almacén de copias. */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const ME = '11111111-1111-4111-8111-111111111111';
const steps: string[] = [];
const removeAll = vi.fn();
let photosFail = false;

vi.mock('../lib/db/server', () => ({
  getServerClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: ME } } }) },
    storage: {
      removeAll: async () => {
        steps.push('fotos');
        if (photosFail) throw new Error('caído');
      },
    },
  }),
}));
vi.mock('../lib/auth/session', () => ({ signOut: async () => void steps.push('salir') }));
vi.mock('../lib/import/strong', () => ({
  deleteMe: async () => (steps.push('datos'), { deleted: { sets: 3 }, anonymizedReviews: 0 }),
}));
vi.mock('../lib/backup/shelf', () => ({
  backupReady: () => true,
  userShelf: () => ({ removeAll: async () => (steps.push('copias'), removeAll()) }),
}));

const { DELETE } = await import('../app/api/me/route');
const remove = async () => {
  const res = await DELETE(new Request('http://x/api/me', { method: 'DELETE', body: '{"confirm":true}' }));
  return { status: res.status, body: await res.json() };
};

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  steps.length = 0;
  photosFail = false;
  removeAll.mockReset();
  logged = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

test('las copias se borran antes y otra vez después de los datos', async () => {
  const { status, body } = await remove();
  expect(status).toBe(200);
  expect(body).not.toHaveProperty('backupsLeft');
  expect(steps).toEqual(['fotos', 'copias', 'datos', 'copias', 'salir']);
});

test('si el almacén falla, los datos se borran igual y se dice, sin escribir de quién', async () => {
  removeAll.mockRejectedValue(new Error(`no se pudo ${ME}`));
  expect(await remove()).toMatchObject({ status: 200, body: { backupsLeft: true, deleted: { sets: 3 } } });
  expect(steps).toContain('datos');
  expect(logged).toHaveBeenCalled();
  expect(JSON.stringify(logged.mock.calls)).not.toContain(ME);
});

test('si solo falló la primera vez, no quedó ninguna', async () => {
  removeAll.mockRejectedValueOnce(new Error('caído'));
  expect((await remove()).body).not.toHaveProperty('backupsLeft');
});

test('si fallan las fotos, no se borra nada más', async () => {
  photosFail = true;
  expect((await remove()).status).toBe(500);
  expect(steps).toEqual(['fotos']);
});
