/** Anotar un precio a mano o corregir uno del ticket: unidades y límites. */
import { describe, expect, test } from 'vitest';
import { defaultUnit, entryOf, readEntry, unitsOf, type Unit } from '../lib/market/entry';
import { GOOD_BY_ID, GOODS } from '../lib/market/goods';
import { amountText } from '../lib/market/needs';
import { contentText } from '../lib/market/week';

const good = (id: string) => GOOD_BY_ID.get(id)!;
const read = (id: string, content: string, unit: Unit, price = '28') =>
  readEntry(good(id), { price, content, unit });

describe('unidades', () => {
  test('la leche y el aceite van en litros, nunca a granel ni en gramos', () => {
    for (const id of ['leche', 'leche-soya', 'aceite', 'aceite-oliva']) {
      expect(unitsOf(good(id)).map(([unit]) => unit)).toEqual(['L', 'ml']);
      expect(defaultUnit(good(id))).toBe('L');
    }
  });

  test('lo demás, como se vende', () => {
    expect(defaultUnit(good('huevo'))).toBe('pieces');
    expect(defaultUnit(good('jitomate'))).toBe('loose');
    expect(defaultUnit(good('arroz'))).toBe('g');
    expect(unitsOf(good('huevo')).map(([, label]) => label)).toContain('huevos');
    expect(unitsOf(undefined).map(([unit]) => unit)).toEqual(['loose', 'kg', 'g']);
  });
});

describe('lo que se escribe', () => {
  test.each([
    ['leche', '1', 'L', 1000, false],
    ['leche', '946', 'ml', 946, false],
    ['aceite', '1', 'L', 920, false],
    ['aceite-oliva', '500', 'ml', 460, false],
    ['huevo', '30', 'pieces', 1500, false],
    ['jitomate', '1', 'loose', 1000, true],
    ['arroz', '900', 'g', 900, false],
    ['arroz', '1.5', 'kg', 1500, false],
  ] as const)('%s, %s %s', (id, content, unit, grams, loose) => {
    expect(read(id, content, unit)).toEqual({ price: 28, grams, loose });
  });

  test('un contenido absurdo casi siempre es la unidad equivocada', () => {
    for (const result of [read('leche', '1', 'ml'), read('arroz', '1', 'g'), read('arroz', '900', 'kg')]) {
      expect(result).toHaveProperty('error');
    }
  });

  test('sin precio o sin contenido dice qué falta', () => {
    expect(read('arroz', '900', 'g', '')).toEqual({ error: expect.stringContaining('precio') });
    expect(read('arroz', 'mucho', 'g')).toEqual({ error: expect.stringContaining('cuánto trae') });
    expect(read('leche', '', 'L')).toEqual({ error: expect.stringContaining('litros') });
  });

  test('corregir sin cambiar nada deja lo mismo, en cualquier producto', () => {
    for (const item of GOODS) {
      for (const loose of item.liquid ? [false] : [false, true]) {
        const line = { price: 41.5, grams: loose ? 1000 : (item.piece?.grams ?? 1) * 12 * (item.liquid ?? 1), loose };
        const back = readEntry(item, entryOf(item, line));
        if ('error' in back) throw new Error(`${item.id}: ${back.error}`);
        expect(back.loose).toBe(loose);
        expect(back.price).toBe(41.5);
        expect(Math.abs(back.grams - line.grams)).toBeLessThanOrEqual(0.5);
      }
    }
  });
});

describe('cómo se dice', () => {
  test('los líquidos, en litros y mililitros', () => {
    expect(contentText({ good: 'aceite', grams: 920 })).toBe('1 L');
    expect(contentText({ good: 'leche', grams: 1500 })).toBe('1.5 L');
    expect(contentText({ good: 'aceite-oliva', grams: 460 })).toBe('500 ml');
    expect(amountText({ good: 'aceite', grams: 138 })).toBe('150 ml');
    expect(amountText({ good: 'leche', grams: 3430 })).toBe('3.5 L');
    expect(amountText({ good: 'arroz', grams: 3430 })).toBe('3.5 kg');
  });
});
