import { describe, expect, test } from 'vitest';
import {
  aim,
  bodyProblemText,
  clampRy,
  clock,
  errorText,
  fit,
  markAt,
  momentEnd,
  momentIn,
  moveMark,
  spotAt,
  ryOfZoom,
  toImage,
  trim,
  videoName,
  workTitle,
  zoomOfRy,
  zoomTo,
} from '../lib/technique/view';

const IMAGE = { width: 640, height: 360 };
const VIEW = fit(320, 240, IMAGE.width, IMAGE.height);
const RADIUS = 86;

describe('vista del disco', () => {
  test('fit muestra la imagen completa y centrada', () => {
    expect(VIEW).toMatchObject({ scale: 0.5, x: 0, y: 30 });
  });

  test('toImage deshace a zoomTo', () => {
    const view = zoomTo(VIEW, 200, 100, 40, RADIUS);
    expect(toImage(view, 160, 120)).toEqual({ x: 200, y: 100 });
    const edge = toImage(view, 160, 120 + RADIUS);
    expect(edge.y).toBeCloseTo(140);
  });

  test('clampRy va de 1.5 % a 30 % del lado largo', () => {
    expect(clampRy(1, 640)).toBeCloseTo(9.6);
    expect(clampRy(1000, 640)).toBeCloseTo(192);
    expect(clampRy(50, 640)).toBe(50);
  });

  test('arrastrar mueve el video y no el anillo', () => {
    const mark = { cx: 300, cy: 180, ry: 43 };
    const next = moveMark(VIEW, mark, RADIUS, { x: 100, y: 100 }, { x: 120, y: 90 }, 1, IMAGE);
    expect(next.cx).toBeCloseTo(290);
    expect(next.cy).toBeCloseTo(185);
    expect(next.ry).toBeCloseTo(43);
  });

  test('con dos dedos, lo que estaba entre ellos sigue ahí', () => {
    const mark = { cx: 300, cy: 180, ry: 43 };
    const from = { x: 200, y: 150 };
    const to = { x: 210, y: 140 };
    const next = moveMark(VIEW, mark, RADIUS, from, to, 2, IMAGE);
    expect(next.ry).toBeCloseTo(21.5);
    const before = toImage(zoomTo(VIEW, mark.cx, mark.cy, mark.ry, RADIUS), from.x, from.y);
    const after = toImage(zoomTo(VIEW, next.cx, next.cy, next.ry, RADIUS), to.x, to.y);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  test('el centro sale del cuadro a lo más una décima del lado largo: un disco cortado', () => {
    const mark = { cx: 5, cy: 355, ry: 40 };
    const next = moveMark(VIEW, mark, RADIUS, { x: 0, y: 200 }, { x: 300, y: 0 }, 1, IMAGE);
    expect(next).toMatchObject({ cx: -64, cy: 424 });
    expect(markAt({ x: 900, y: -200 }, 40, IMAGE)).toMatchObject({ cx: 704, cy: -64 });
    expect(markAt({ x: 300, y: 390 }, 0.23 * 640, IMAGE)).toEqual({ cx: 300, cy: 390, ry: 0.23 * 640 });
  });

  test('«Acercar»: más es un anillo más chico en la imagen, ida y vuelta', () => {
    expect(ryOfZoom(0, 640)).toBeCloseTo(192);
    expect(ryOfZoom(100, 640)).toBeCloseTo(9.6);
    expect(zoomOfRy(ryOfZoom(37, 640), 640)).toBe(37);
  });
});

describe('recorte', () => {
  test('mover un extremo deja al menos 1 s', () => {
    expect(trim({ from: 0, to: 10 }, 'from', 9.8, 20)).toEqual({ from: 9.8, to: 10.8 });
    expect(trim({ from: 5, to: 10 }, 'to', 3, 20)).toEqual({ from: 2, to: 3 });
    expect(trim({ from: 0, to: 10 }, 'from', 20, 14.37)).toEqual({ from: 13.3, to: 14.3 });
  });

  test('nunca más de 90 s', () => {
    expect(trim({ from: 0, to: 90 }, 'to', 120, 200)).toEqual({ from: 30, to: 120 });
    expect(trim({ from: 100, to: 150 }, 'from', 0, 200)).toEqual({ from: 0, to: 90 });
  });

  test('un video de menos de 1 s se toma completo', () => {
    expect(trim({ from: 0, to: 0.6 }, 'from', 0.4, 0.66)).toEqual({ from: 0, to: 0.6 });
  });
});

describe('textos', () => {
  test('el tiempo se lee m:ss.d', () => {
    expect(clock(0)).toBe('0:00.0');
    expect(clock(75.34)).toBe('1:15.3');
    expect(clock(59.96)).toBe('1:00.0');
  });

  test('nombre del video', () => {
    expect(videoName('squat', '2026-12-24', 'video/mp4')).toBe('sentadilla-2026-12-24.mp4');
    expect(videoName('deadlift', '2026-12-24', '')).toBe('peso-muerto-2026-12-24.mp4');
  });

  test('cada error dice qué hacer', () => {
    expect(errorText('no_video')).toBe('Ese archivo no tiene video.');
    expect(errorText('unsupported')).toBe(errorText('failed'));
  });

  test('cada etapa del trabajo tiene su título', () => {
    expect(workTitle('model')).toBe('Preparando…');
    expect(workTitle('track')).toBe('Siguiendo la barra…');
    expect(workTitle('render')).toBe('Armando tu video…');
  });

  test('si no se midió el cuerpo, dice por qué y qué hacer', () => {
    expect(bodyProblemText('angle', false)).toBe(
      'No medí tu cuerpo: la cámara está casi de frente. Ponla más de lado, o revisa que el anillo rodee bien el disco.',
    );
    expect(bodyProblemText('hidden', false)).toBe(
      'No medí tu cuerpo: algo lo tapa. Que se vean la cadera, la rodilla y el pie de tu lado.',
    );
    expect(bodyProblemText('model', false)).toBe(
      'No medí tu cuerpo: no pude bajar lo que lo reconoce. Inténtalo con internet; solo se baja una vez.',
    );
    expect(bodyProblemText('failed', true)).toBe(
      'No terminé de medir tu cuerpo: tu teléfono no pudo con esa parte. Cierra otras apps e inténtalo otra vez.',
    );
  });
});

describe('el momento donde se marca', () => {
  const range = { from: 2, to: 8 };

  test('solo vale dentro del recorte; si no, el inicio', () => {
    expect(momentEnd(range)).toBe(7.9);
    expect(momentIn(range, 5.5)).toBe(5.5);
    expect(momentIn(range, null)).toBe(2);
    expect(momentIn(range, 1.9)).toBe(2);
    expect(momentIn(range, 8)).toBe(2);
  });

  test('entre dos puntos seguidos hacia atrás, la posición va en proporción al tiempo', () => {
    const spots = [
      { t: 0, x: 10, y: 100, score: 1 },
      { t: 1, x: 20, y: 200, score: 0.5, lost: true },
      { t: 2, x: 30, y: 300, score: 1 },
    ];
    expect(spotAt(spots, 0.25)).toEqual({ t: 0.25, x: 12.5, y: 125, score: 1 });
    expect(spotAt(spots, 0.75)).toEqual({ t: 0.75, x: 17.5, y: 175, score: 0.5, lost: true });
    expect(spotAt(spots, 2)).toEqual({ t: 2, x: 30, y: 300, score: 1 });
    expect(spotAt(spots.slice(0, 1), 5)).toEqual({ t: 5, x: 10, y: 100, score: 1 });
  });
});

describe('dónde busca la IA el disco', () => {
  const image = { width: 400, height: 800 };
  const mark = { cx: 200, cy: 400, ry: 50 };
  test('donde se tocó, si sigue dentro del anillo', () => {
    expect(aim({ x: 0.55, y: 0.5 }, mark, image)).toEqual({ x: 0.55, y: 0.5 });
  });
  test('donde quedó el anillo, si lo llevó a otro lado o lo puso con el teclado', () => {
    expect(aim({ x: 0.1, y: 0.1 }, mark, image)).toEqual({ x: 0.5, y: 0.5 });
    expect(aim(null, mark, image)).toEqual({ x: 0.5, y: 0.5 });
  });
  test('un disco que se sale por la orilla se busca en la orilla', () => {
    expect(aim(null, { cx: -10, cy: 400, ry: 50 }, image).x).toBe(0);
  });
});
