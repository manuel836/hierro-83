/** El disco que halla la IA: solo se cree una caja que tenga sentido y contenga lo tocado. */
import { describe, expect, test } from 'vitest';
import { discPrompt, readDisc } from '../lib/ai/disc';

const tap = { x: 0.5, y: 0.5 };
const read = (box: unknown, at = tap) => readDisc(JSON.stringify({ box_2d: box }), 360, 640, at);

describe('el anillo', () => {
  test('de 0 a 1000 pasa a pixeles de la imagen, con o sin ```json', () => {
    const want = { cx: 180, cy: 320, rx: 54, ry: 64 };
    expect(read([400, 350, 600, 650])).toEqual(want);
    expect(readDisc('```json\n{"box_2d":[400,350,600,650]}\n```', 360, 640, tap)).toEqual(want);
  });

  test('un disco cortado por la orilla se acepta con su círculo entero', () => {
    const box = read([400, -200, 600, 160], { x: 0.05, y: 0.5 });
    expect(box!.cx).toBeLessThan(0);
    expect(box!.ry).toBe(64);
  });

  test.each([
    ['el toque queda fuera', [100, 100, 250, 300]],
    ['más ancho que un disco', [450, 200, 550, 800]],
    ['demasiado alto', [0, 0, 1000, 900]],
    ['diminuto', [495, 495, 505, 505]],
    ['al revés', [600, 650, 400, 350]],
    ['le faltan números', [400, 350, 600]],
    ['no lo halló', null],
  ])('%s: no hay anillo', (_, box) => {
    expect(read(box)).toBeNull();
  });

  test('lo que no es JSON tampoco', () => {
    expect(readDisc('No veo ningún disco.', 360, 640, tap)).toBeNull();
    expect(readDisc('null', 360, 640, tap)).toBeNull();
  });

  test('el toque va primero en y, como lo pide el modelo', () => {
    expect(discPrompt(0.2, 0.75)).toContain('[y, x] = [750, 200]');
  });
});
