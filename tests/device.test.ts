/** Lo que queda en el teléfono al salir o al cambiar de cuenta. */
import { expect, test } from 'vitest';
import { forgetPerson, isAnotherAccount, rememberAccount } from '../lib/device';
import { THEME_KEY } from '../lib/theme';

function memory(seed: Record<string, string>) {
  const map = new Map(Object.entries(seed));
  return {
    map,
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}

const PERSONAL = {
  'h83-nutriplan-draft': '{"draft":{"weightText":"90"}}',
  'h83-planner-draft': '{}',
  'h83-program': '1',
  'hierro83-menu-2026-12-24': '{}',
  'hierro83-creatina-2026-12-24': '1',
  'hierro83:rir-help': '1',
};

test('al salir se borra todo lo de la persona y queda el tema y lo ajeno', () => {
  const storage = memory({ ...PERSONAL, [THEME_KEY]: 'dark', otra: 'x' });
  forgetPerson(storage);
  expect(Object.fromEntries(storage.map)).toEqual({ [THEME_KEY]: 'dark', otra: 'x' });
});

test('lo contestado antes de entrar se conserva', async () => {
  const storage = memory(PERSONAL);
  await rememberAccount(storage, 'ana@example.com');
  for (const [key, value] of Object.entries(PERSONAL)) expect(storage.getItem(key), key).toBe(value);
  // También después de cerrar sesión: ya no hay cuenta anterior.
  forgetPerson(storage);
  storage.setItem('h83-nutriplan-draft', 'nuevo');
  await rememberAccount(storage, 'beto@example.com');
  expect(storage.getItem('h83-nutriplan-draft')).toBe('nuevo');
});

test('la misma cuenta conserva sus borradores; otra no los hereda', async () => {
  const storage = memory({});
  await rememberAccount(storage, 'ana@example.com');
  for (const [key, value] of Object.entries(PERSONAL)) storage.setItem(key, value);
  await rememberAccount(storage, ' Ana@Example.com ');
  expect(storage.getItem('h83-nutriplan-draft')).toBe(PERSONAL['h83-nutriplan-draft']);
  await rememberAccount(storage, 'beto@example.com');
  for (const key of Object.keys(PERSONAL)) expect(storage.getItem(key), key).toBeNull();
  // Ni la huella deja ver el correo.
  expect(JSON.stringify([...storage.map])).not.toMatch(/ana|beto|@/i);
});

test('antes de entrar se sabe si es otra cuenta, sin tocar nada', async () => {
  const storage = memory({ 'h83-entrenos': '{}' });
  expect(await isAnotherAccount(storage, 'ana@example.com')).toBe(false);
  await rememberAccount(storage, 'ana@example.com');
  expect(await isAnotherAccount(storage, ' Ana@Example.com')).toBe(false);
  expect(await isAnotherAccount(storage, 'beto@example.com')).toBe(true);
  expect(storage.getItem('h83-entrenos')).toBe('{}');
});
