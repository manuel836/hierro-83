/** Cuentas de la pantalla del análisis por video: acercamiento, recorte y textos. Puro. */

import type { BodyProblem, Lift, Progress, Spot, TechniqueErrorCode } from './types';

/** Cómo cae la imagen de trabajo en el lienzo: pantalla = imagen × scale + (x, y). */
export interface View {
  width: number;
  height: number;
  scale: number;
  x: number;
  y: number;
}

/** El disco marcado: centro y alto del anillo, en pixeles de trabajo. */
export interface Mark {
  cx: number;
  cy: number;
  ry: number;
  /** Ancho que halló el ajuste automático; al mover la marca se vuelve a medir. */
  rx?: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

const MIN_RY = 0.015;
const MAX_RY = 0.3;
/** Cuánto puede salirse del cuadro el centro de un disco cortado, sobre el lado largo. */
const OUTSIDE = 0.1;
const MIN_TRIM = 1;
const MAX_TRIM = 90;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** La imagen completa, centrada en la vista. */
export function fit(viewW: number, viewH: number, imgW: number, imgH: number): View {
  const scale = Math.min(viewW / imgW, viewH / imgH);
  return {
    width: viewW,
    height: viewH,
    scale,
    x: (viewW - imgW * scale) / 2,
    y: (viewH - imgH * scale) / 2,
  };
}

/** El punto (cx, cy) al centro, con `ry` del tamaño del anillo. */
export function zoomTo(view: View, cx: number, cy: number, ry: number, ringRadius: number): View {
  const scale = ringRadius / ry;
  return { ...view, scale, x: view.width / 2 - cx * scale, y: view.height / 2 - cy * scale };
}

export function toImage(view: View, px: number, py: number): Point {
  return { x: (px - view.x) / view.scale, y: (py - view.y) / view.scale };
}

/** `side` es el lado largo de la imagen. */
export function clampRy(ry: number, side: number): number {
  return clamp(ry, MIN_RY * side, MAX_RY * side);
}

export function markAt(point: Point, ry: number, image: Size): Mark {
  const side = Math.max(image.width, image.height);
  const spare = OUTSIDE * side;
  return {
    cx: clamp(point.x, -spare, image.width + spare),
    cy: clamp(point.y, -spare, image.height + spare),
    ry: clampRy(ry, side),
  };
}

/**
 * Mueve y acerca el video bajo el anillo, que no se mueve: lo que estaba en
 * `from` queda en `to`, y `factor` mayor que 1 acerca.
 */
export function moveMark(
  view: View,
  mark: Mark,
  ringRadius: number,
  from: Point,
  to: Point,
  factor: number,
  image: Size,
): Mark {
  const anchor = toImage(zoomTo(view, mark.cx, mark.cy, mark.ry, ringRadius), from.x, from.y);
  const ry = clampRy(mark.ry / factor, Math.max(image.width, image.height));
  const scale = ringRadius / ry;
  const center = {
    x: anchor.x - (to.x - view.width / 2) / scale,
    y: anchor.y - (to.y - view.height / 2) / scale,
  };
  return markAt(center, ry, image);
}

/** Posición del control «Acercar», de 0 a 100: cada paso acerca la misma proporción. */
export function zoomOfRy(ry: number, side: number): number {
  const position = Math.log(clampRy(ry, side) / (MAX_RY * side)) / Math.log(MIN_RY / MAX_RY);
  return Math.round(position * 100);
}

export function ryOfZoom(zoom: number, side: number): number {
  return clampRy(MAX_RY * side * (MIN_RY / MAX_RY) ** (zoom / 100), side);
}

const tenth = (value: number) => Math.round(value * 10) / 10;

/** Último segundo que se puede elegir: hacia abajo, para no pedir un cuadro que no existe. */
export function trimEnd(duration: number): number {
  return Math.floor(duration * 10) / 10;
}

/** El extremo que se mueve manda; el otro lo sigue para dejar entre 1 y 90 s. */
export function trim(
  range: { from: number; to: number },
  edge: 'from' | 'to',
  value: number,
  duration: number,
): { from: number; to: number } {
  const end = trimEnd(duration);
  const min = Math.min(MIN_TRIM, end);
  if (edge === 'from') {
    const from = tenth(clamp(value, 0, end - min));
    return { from, to: tenth(clamp(range.to, from + min, Math.min(end, from + MAX_TRIM))) };
  }
  const to = tenth(clamp(value, min, end));
  return { from: tenth(clamp(range.from, Math.max(0, to - MAX_TRIM), to - min)), to };
}

/** Último segundo donde se puede marcar el disco: un poco antes del final del recorte. */
export function momentEnd({ from, to }: { from: number; to: number }): number {
  return Math.max(from, tenth(to - 0.1));
}

/** El momento elegido para marcar, si cabe en el recorte; si no, el inicio. */
export function momentIn(range: { from: number; to: number }, t: number | null): number {
  return t !== null && t >= range.from && t <= momentEnd(range) ? t : range.from;
}

/** Dónde estaba en el segundo `t`, entre los dos puntos más cercanos de `spots`, en orden. */
export function spotAt(spots: Spot[], t: number): Spot {
  let i = 0;
  while (i < spots.length - 2 && spots[i + 1].t <= t) i++;
  const a = spots[i];
  const b = spots[Math.min(i + 1, spots.length - 1)];
  const part = b.t > a.t ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 0;
  return { ...(part < 0.5 ? a : b), t, x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part };
}

/** 75.34 → «1:15.3». */
export function clock(seconds: number): string {
  const tenths = Math.round(seconds * 10);
  const rest = ((tenths % 600) / 10).toFixed(1).padStart(4, '0');
  return `${Math.floor(tenths / 600)}:${rest}`;
}

const SLUG: Record<Lift, string> = {
  squat: 'sentadilla',
  bench: 'banca',
  deadlift: 'peso-muerto',
};

export function videoName(lift: Lift, date: string, type: string): string {
  return `${SLUG[lift]}-${date}.${type.includes('webm') ? 'webm' : 'mp4'}`;
}

const WORK_TITLES: Record<Progress['stage'], string> = {
  model: 'Preparando…',
  track: 'Siguiendo la barra…',
  render: 'Armando tu video…',
};

export function workTitle(stage: Progress['stage']): string {
  return WORK_TITLES[stage];
}

const BODY_PROBLEMS: Record<BodyProblem, string> = {
  angle: 'la cámara está casi de frente. Ponla más de lado, o revisa que el anillo rodee bien el disco.',
  hidden: 'algo lo tapa. Que se vean la cadera, la rodilla y el pie de tu lado.',
  model: 'no pude bajar lo que lo reconoce. Inténtalo con internet; solo se baja una vez.',
  failed: 'tu teléfono no pudo con esa parte. Cierra otras apps e inténtalo otra vez.',
};

/** `partial`: alcanzó a medirlo en algunas repeticiones. */
export function bodyProblemText(problem: BodyProblem, partial: boolean): string {
  return `${partial ? 'No terminé de medir tu cuerpo' : 'No medí tu cuerpo'}: ${BODY_PROBLEMS[problem]}`;
}

export function errorText(code: TechniqueErrorCode): string {
  switch (code) {
    case 'codec':
      return 'Tu teléfono no puede leer este formato. Graba en Ajustes → Cámara → Formatos → Más compatible.';
    case 'unreadable':
      return 'No pude abrir ese archivo. Prueba con otro video.';
    case 'no_video':
      return 'Ese archivo no tiene video.';
    default:
      return 'Algo falló al analizar el video. Inténtalo de nuevo.';
  }
}

/** Dónde buscar: donde tocó o, si ya llevó el anillo a otro lado, donde lo dejó. */
export function aim(tap: Point | null, mark: Mark, image: Size): Point {
  const inside =
    tap && ((tap.x * image.width - mark.cx) / (mark.rx ?? mark.ry)) ** 2 + ((tap.y * image.height - mark.cy) / mark.ry) ** 2 <= 1;
  if (tap && inside) return tap;
  const share = (value: number) => Math.min(1, Math.max(0, value));
  return { x: share(mark.cx / image.width), y: share(mark.cy / image.height) };
}
