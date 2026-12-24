/** Huella de las sugerencias: detecta cifras cambiadas y aguanta la ida y vuelta a la base. */
import { expect, test } from 'vitest';
import { seenOf } from '../lib/reviews';

const max = {
  id: 'max-squat',
  kind: 'max',
  lift: 'squat',
  fromKg: 160,
  toKg: 162.5,
  title: 'Sube a 162.5 kg',
  reason: { title: 'Subiste', text: 'a', evidence: ['x'] },
};

test('cambia con la cifra y no con el texto del porqué ni el orden de las claves', () => {
  expect(seenOf([{ ...max, toKg: 165 }])).not.toBe(seenOf([max]));
  expect(seenOf([])).not.toBe(seenOf([max]));
  // jsonb reordena las claves.
  const { id, kind, ...rest } = max;
  expect(seenOf([{ ...rest, kind, id }])).toBe(seenOf([max]));
  expect(seenOf(JSON.parse(JSON.stringify([max])))).toBe(seenOf([max]));
  expect(seenOf([{ ...max, reason: { title: 'Otro', text: 'b', evidence: [] } }])).toBe(seenOf([max]));
});
