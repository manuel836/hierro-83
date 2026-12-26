/** Las fotos de referencia del súper, y el chambarete que PROFECO publica. */
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { GOOD_BY_ID, GOODS } from '../lib/market/goods';
import { offerOf } from '../lib/market/profeco';

const FOLDER = join(__dirname, '..', 'public', 'super');

describe('las fotos de los productos', () => {
  test('cada producto tiene la suya y no sobra ninguna', () => {
    expect(readdirSync(FOLDER).sort()).toEqual(GOODS.map((good) => `${good.id}.webp`).sort());
  });

  test('ninguna pasa de 20 KB', () => {
    const heavy = readdirSync(FOLDER).filter((file) => statSync(join(FOLDER, file)).size > 20 * 1024);
    expect(heavy).toEqual([]);
  });
});

test('el chambarete con hueso se reconoce a granel', () => {
  const row = {
    producto: 'CHAMBARETE CON HUESO, S/M, 1 KG. GRANEL. CHAMBARETE CON HUESO',
    precio: 165,
    fecha_observacion: '2026-12-22T00:00:00',
    cadena_comercial: 'SORIANA',
  };
  expect(offerOf(GOOD_BY_ID.get('chambarete')!, row, 'local')).toMatchObject({
    good: 'chambarete',
    store: 'soriana',
    grams: 1000,
    loose: true,
    price: 165,
  });
});
