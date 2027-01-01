/** Lo que una pantalla pinta al abrir, antes de que conteste el servidor (lib/offline/view.ts). */
import { expect, test } from 'vitest';
import { forgetPerson } from '../lib/device';
import { keepView, readView, viewOwner } from '../lib/offline/view';

function phone(entries: [string, string][] = [['h83-cuenta', 'una']]) {
  const box = new Map(entries);
  return {
    box,
    get length() {
      return box.size;
    },
    key: (i: number) => [...box.keys()][i] ?? null,
    getItem: (key: string) => box.get(key) ?? null,
    setItem: (key: string, value: string) => void box.set(key, value),
    removeItem: (key: string) => void box.delete(key),
  };
}

test('guarda y devuelve; lo ilegible es como si no hubiera', () => {
  const storage = phone();
  expect(readView('metas', storage)).toBeNull();
  keepView('metas', { n: 1 }, viewOwner(storage), storage);
  expect(readView('metas', storage)).toEqual({ n: 1 });
  storage.setItem('h83-vista:1:metas', '{mal');
  expect(readView('metas', storage)).toBeNull();
});

test('si cambió la cuenta mientras llegaba, no se guarda; al salir, se borra', () => {
  const storage = phone();
  const owner = viewOwner(storage);
  storage.setItem('h83-cuenta', 'otra');
  keepView('metas', { n: 1 }, owner, storage);
  expect(readView('metas', storage)).toBeNull();
  keepView('metas', { n: 2 }, 'otra', storage);
  forgetPerson(storage);
  expect([...storage.box.keys()]).toEqual([]);
});

test('con el teléfono lleno no truena', () => {
  const storage = phone();
  storage.setItem = () => {
    throw new DOMException('lleno', 'QuotaExceededError');
  };
  expect(() => keepView('metas', {}, 'una', storage)).not.toThrow();
});
