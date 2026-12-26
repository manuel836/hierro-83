/** Lo que una pantalla le pasa a otra se entrega una vez y a quien va. */
import { afterEach, expect, test, vi } from 'vitest';
import { hand, takeHanded } from '../lib/ai/handoff';

afterEach(() => vi.useRealTimers());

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

test('si nadie lo recoge enseguida, se pierde: al rato puede ser otra persona', () => {
  vi.useFakeTimers({ now: 0 });
  hand({ to: 'comida', text: 'tacos' });
  vi.setSystemTime(31_000);
  expect(takeHanded('comida')).toBeNull();
});
