/**
 * Encuadra a quien levanta para dárselo al modelo que reconoce el cuerpo. Puro.
 *
 * El primer encuadre sale del disco, que ya se sabe dónde está y cuánto mide. Después
 * se ancla al piso y al hombro. Seguir solo lo que se ve no sirve: cuando el disco tapa
 * las piernas el encuadre se encoge, las deja fuera y ya no las recupera.
 */
import type { Box, Lift, Spot } from './types';

export interface Crop {
  /** Esquina y tamaño, en pixeles de trabajo; puede salirse del cuadro. */
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Puntos por postura: el juego Halpe de 26, con x, y y confianza. */
export const POINTS = 26;
const SHOULDERS = [5, 6];
const HIPS = [11, 12];
const FEET = [15, 16, 20, 21, 24, 25];
/** Los que dicen si de verdad se está viendo a la persona. */
const BODY = [5, 6, 11, 12, 13, 14, 15, 16];

/** Confianza desde la que se cree un punto: a la vista dan 0.5 a 0.7; tapados, 0.2 a 0.35. */
export const SURE = 0.4;
/** El que pide el modelo: 192 × 256. */
const RATIO = 3 / 4;
/** El disco está más cerca de la cámara que el cuerpo, y se ve más grande. */
const NEARER = 1.2;
/** Del hombro a lo alto de la cabeza, en centímetros. */
const HEAD_CM = 34;
const LEAST_CM = 120;
/** Posturas seguidas sin ver a la persona antes de volver a empezar. */
const PATIENCE = 5;
/** Cuántas veces se recuerda dónde están los pies: la cámara en mano se mueve despacio. */
const MEMORY = 8;

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

export class Person {
  /** Pixeles por centímetro a la distancia del cuerpo. */
  private readonly px: number;
  private readonly radius: number;
  private top = 0;
  private floor = 0;
  private middle = 0;
  private feet: { x: number; y: number }[] = [];
  private missing = 0;

  constructor(
    private readonly lift: Lift,
    box: Box,
    cmPerPx: number,
  ) {
    this.px = 1 / cmPerPx / NEARER;
    this.radius = box.ry;
    this.restart({ x: box.cx, y: box.cy });
  }

  /** Dónde buscar a la persona cuando la barra está en `spot`. */
  crop(spot: Pick<Spot, 'x' | 'y'>): Crop {
    // La barra nunca baja del piso.
    if (this.lift === 'deadlift') this.floor = Math.max(this.floor, spot.y + this.radius);
    const bottom = this.floor + 5 * this.px;
    const height = Math.max((bottom - this.top) * 1.12, LEAST_CM * this.px);
    const width = height * RATIO;
    return { x: this.middle - width / 2, y: (this.top + bottom - height) / 2, width, height };
  }

  /** Aprende de lo que se reconoció, para el siguiente encuadre. */
  learn(points: ArrayLike<number>, spot: Pick<Spot, 'x' | 'y'>): void {
    const at = (i: number) => ({ x: points[i * 3], y: points[i * 3 + 1], sure: points[i * 3 + 2] });
    if (BODY.filter((i) => at(i).sure >= SURE).length < 3) {
      if (++this.missing >= PATIENCE) this.restart(spot);
      return;
    }
    this.missing = 0;
    // El hombro se cree con menos: el disco casi siempre lo tapa un poco.
    const shoulders = SHOULDERS.map(at).filter((p) => p.sure >= 0.3);
    if (shoulders.length) this.top = Math.min(...shoulders.map((p) => p.y)) - HEAD_CM * this.px;
    else if (this.lift === 'squat') this.top = spot.y - (HEAD_CM + 6) * this.px;

    const feet = FEET.map(at).filter((p) => p.sure >= SURE);
    if (feet.length >= 3) {
      this.feet.push({ x: feet.reduce((sum, p) => sum + p.x, 0) / feet.length, y: Math.max(...feet.map((p) => p.y)) });
      if (this.feet.length > MEMORY) this.feet.shift();
      this.middle = median(this.feet.map((p) => p.x));
      this.floor = median(this.feet.map((p) => p.y));
    } else if (!this.feet.length) {
      const hips = HIPS.map(at).filter((p) => p.sure >= SURE);
      if (hips.length) this.middle = (hips[0].x + spot.x) / 2;
    }
  }

  private restart(spot: Pick<Spot, 'x' | 'y'>): void {
    this.missing = 0;
    this.feet = [];
    this.middle = spot.x;
    if (this.lift === 'deadlift') {
      this.floor = spot.y + this.radius;
      this.top = this.floor - 195 * this.px;
    } else {
      this.floor = spot.y + 160 * this.px;
      this.top = spot.y - 45 * this.px;
    }
  }
}
