/** Lo que una pantalla le pasa a otra se entrega una vez y a quien va. */
import { expect, test } from 'vitest';
import { hand, takeHanded } from '../lib/ai/handoff';

test('se entrega una sola vez, y solo a su destino', () => {
  hand({ to: 'comida', text: 'tres tacos' });
  expect(takeHanded('precios')).toBeNull();
  expect(takeHanded('comida')).toEqual({ to: 'comida', text: 'tres tacos' });
  expect(takeHanded('comida')).toBeNull();
});

test('lo último reemplaza a lo que nadie recogió', () => {
  hand({ to: 'comida', text: 'tacos' });
  hand({ to: 'precios' });
  expect(takeHanded('comida')).toBeNull();
  expect(takeHanded('precios')).toEqual({ to: 'precios' });
});
