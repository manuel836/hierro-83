/** El encuadre de quien levanta, que se le da al modelo. */
import { describe, expect, test } from 'vitest';
import { type Crop, Person, POINTS } from '../lib/technique/person';

/** Disco de 45 cm visto de 90 pixeles: 2 pixeles por centímetro, y el cuerpo a 1.67. */
const BOX = { cx: 180, cy: 200, rx: 45, ry: 45 };
const CM = 45 / 90;

/** Puntos de una persona de pie: hombro, cadera, rodilla y pies a esas alturas, todos en `x`. */
function points(x: number, y: { shoulder: number; hip: number; knee: number; foot: number }, sure = 0.6, legs = sure) {
  const out = new Float32Array(POINTS * 3);
  const put = (ids: number[], at: number, c: number) => ids.forEach((i) => out.set([x, at, c], i * 3));
  put([5, 6], y.shoulder, sure);
  put([11, 12], y.hip, sure);
  put([13, 14], y.knee, legs);
  put([15, 16, 20, 21, 24, 25], y.foot, legs);
  return out;
}

const STANDING = { shoulder: 205, hip: 290, knee: 360, foot: 430 };
const inside = ({ x, y, width, height }: Crop, px: number, py: number) =>
  px > x && px < x + width && py > y && py < y + height;

describe('primer encuadre', () => {
  test('en sentadilla cabe la persona completa debajo de la barra', () => {
    const crop = new Person('squat', BOX, CM).crop({ x: 180, y: 200 });
    expect(inside(crop, 180, 200 - 34 * 1.67)).toBe(true);
    expect(inside(crop, 180, 200 + 150 * 1.67)).toBe(true);
    expect(crop.width / crop.height).toBeCloseTo(0.75, 5);
  });

  test('en peso muerto, el piso es la orilla de abajo del disco', () => {
    const crop = new Person('deadlift', { ...BOX, cy: 400 }, CM).crop({ x: 180, y: 400 });
    expect(inside(crop, 180, 445)).toBe(true);
    expect(inside(crop, 180, 445 - 185 * 1.67)).toBe(true);
    expect(crop.y + crop.height).toBeLessThan(520);
  });
});

test('se ajusta a la persona que ve', () => {
  const person = new Person('squat', BOX, CM);
  person.learn(points(150, STANDING), { x: 180, y: 200 });
  const crop = person.crop({ x: 180, y: 200 });
  expect(crop.x + crop.width / 2).toBeCloseTo(150, 5);
  expect(inside(crop, 150, 430)).toBe(true);
  expect(inside(crop, 150, 150)).toBe(true);
  expect(crop.height).toBeLessThan(360);
});

test('cuando el disco tapa las piernas no pierde el piso', () => {
  const person = new Person('deadlift', { ...BOX, cy: 385 }, CM);
  for (let i = 0; i < 4; i++) person.learn(points(150, STANDING), { x: 150, y: 300 });
  // Agachado: el modelo ya no ve piernas ni pies.
  const low = { shoulder: 300, hip: 330, knee: 380, foot: 200 };
  for (let i = 0; i < 20; i++) person.learn(points(150, low, 0.6, 0.25), { x: 150, y: 385 });
  const crop = person.crop({ x: 150, y: 385 });
  expect(inside(crop, 150, 430)).toBe(true);
  expect(inside(crop, 150, 300)).toBe(true);
});

test('un solo cuadro sin ver a nadie no lo mueve; varios lo regresan al disco', () => {
  const person = new Person('squat', BOX, CM);
  const bar = { x: 180, y: 200 };
  const start = person.crop(bar);
  person.learn(points(60, STANDING), bar);
  const found = person.crop(bar);
  person.learn(points(300, STANDING, 0.1), bar);
  expect(person.crop(bar)).toEqual(found);
  for (let i = 0; i < 5; i++) person.learn(points(300, STANDING, 0.1), bar);
  expect(person.crop(bar)).toEqual(start);
});

test('en el fondo de la sentadilla el encuadre baja con el hombro, pero nunca se cierra de más', () => {
  const person = new Person('squat', BOX, CM);
  person.learn(points(180, STANDING), { x: 180, y: 200 });
  const tall = person.crop({ x: 180, y: 200 });
  person.learn(points(180, { ...STANDING, shoulder: 300, hip: 355 }), { x: 180, y: 300 });
  const low = person.crop({ x: 180, y: 300 });
  expect(low.height).toBeLessThan(tall.height);
  expect(low.height).toBeGreaterThanOrEqual(120 * 1.66);
  expect(inside(low, 180, 430)).toBe(true);
});
