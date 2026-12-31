/**
 * Hallar el disco a partir de un toque. Puro.
 *
 * En una imagen quieta el disco se confunde con el rack, la ropa y otros discos. Por eso se miran
 * varios cuadros alineados con lo que se tocó: lo que va con la barra queda nítido y quieto, y el
 * fondo se borra. El movimiento dice dónde está; el borde de la imagen alineada, su tamaño exacto.
 * Medido con 11 tomas reales y 5 toques en cada una: ver el diseño del 31 dic 2026.
 */
import { Tracker } from './track';
import type { Box } from './types';

const RAYS = 64;
const SECTORS = 8;
const COS = Float64Array.from({ length: RAYS }, (_, i) => Math.cos((2 * Math.PI * i) / RAYS));
const SIN = Float64Array.from({ length: RAYS }, (_, i) => Math.sin((2 * Math.PI * i) / RAYS));

/** Medio alto que puede tener el disco, contra el lado largo: de muy lejos a muy cerca. */
const SMALLEST = 0.022;
const LARGEST = 0.23;
/** Ancho entre alto: 1, de perfil; el menor, casi de frente, cuando solo se ve su canto. */
const RATIOS = [1, 0.85, 0.7, 0.57, 0.45, 0.35, 0.26, 0.18, 0.12];
export const LEAST_RATIO = 0.1;
export const MOST_RATIO = 1.06;
/**
 * Tamaños de lo que se sigue alrededor del toque, contra el lado largo. Se prueban los tres: uno chico
 * puede caer en la punta de la barra, que sobresale y se corre respecto al disco; uno grande, abarcar fondo.
 */
const SEEDS = [0.035, 0.06, 0.09];
/** Más lejos que esto del primer cuadro, el disco ya se ve desde otro ángulo y emborrona la imagen. */
const FAR = 0.16;
/** Dos cuadros enseñan lo mismo si el disco se movió menos que esto. */
const NEW_VIEW = 0.012;
/** Con más cuadros ya no mejora. */
const MOST_VIEWS = 24;
/** Vistas distintas para creerle al movimiento. */
const ENOUGH_VIEWS = 4;
/** Un borde muy marcado no compensa a uno que no se ve. */
const CAP = 36;
/** Puntos mínimos para proponer un anillo: con movimiento y con un solo cuadro. */
const CLEAR = { moving: 30, still: 26 };
/** Cuánto puede cambiar el segundo paso lo que halló el primero. */
const BAND = 0.12;

/** Lo que se agrega alrededor del cuadro, contra el lado largo: al subir, el disco cortado se completa. */
const MARGIN = 0.2;
/** Veces que debe verse un punto de afuera del cuadro para creerle. */
const TWICE = 2;

/** Cuadros alineados con lo que se tocó. */
interface Aligned {
  /** Tamaño con todo y la orilla de más. */
  width: number;
  height: number;
  /** Ancho de esa orilla: el punto (0, 0) del cuadro es el (margin, margin) de aquí. */
  margin: number;
  /** Brillo medio; -1 donde no se vio nada. */
  mean: Float32Array;
  /** Cuánto cambia cada punto, en potencias de dos: bajo en lo que va con la barra. */
  change: Float32Array;
  /** Hubo movimiento suficiente para separar el disco del fondo. */
  moving: boolean;
}

/** Junta los cuadros de uno en uno, sin guardarlos, siguiendo un pedazo de tamaño `r`. */
class Aligner {
  private readonly tracker: Tracker;
  private readonly sum: Float32Array;
  private readonly square: Float32Array;
  private readonly count: Uint8Array;
  private readonly used: { x: number; y: number }[];
  private readonly margin: number;
  /** Ancho de la imagen con su orilla. */
  private readonly across: number;
  private lost = false;

  constructor(
    first: Uint8Array,
    private readonly width: number,
    private readonly height: number,
    private readonly x: number,
    private readonly y: number,
    r: number,
  ) {
    const side = Math.max(width, height);
    this.tracker = new Tracker(first, width, height, { cx: x, cy: y, rx: r, ry: r }, false);
    this.margin = Math.round(MARGIN * side);
    this.across = width + 2 * this.margin;
    const size = this.across * (height + 2 * this.margin);
    this.sum = new Float32Array(size);
    this.square = new Float32Array(size);
    this.count = new Uint8Array(size);
    this.used = [{ x, y }];
    this.stack(first, 0, 0);
  }

  add(img: Uint8Array): void {
    if (this.done) return;
    const spot = this.tracker.next(img);
    if (spot.lost) {
      this.lost = true;
      return;
    }
    const side = Math.max(this.width, this.height);
    if (Math.hypot(spot.x - this.x, spot.y - this.y) > FAR * side) return;
    // Quieto no dice nada: solo cuentan las posiciones nuevas.
    const near = NEW_VIEW * side;
    if (this.used.every((one) => Math.hypot(spot.x - one.x, spot.y - one.y) > near)) {
      this.used.push({ x: spot.x, y: spot.y });
      this.stack(img, Math.round(spot.x - this.x), Math.round(spot.y - this.y));
    }
  }

  get moving(): boolean {
    return this.used.length >= ENOUGH_VIEWS;
  }

  get done(): boolean {
    return this.lost || this.used.length >= MOST_VIEWS;
  }

  result(): Aligned {
    const { across, height, margin, sum, square, count } = this;
    const mean = new Float32Array(sum.length).fill(-1);
    const change = new Float32Array(sum.length);
    for (let i = 0; i < sum.length; i++) {
      if (count[i] < (this.used.length > TWICE ? TWICE : 1)) continue;
      mean[i] = sum[i] / count[i];
      change[i] = Math.log2(Math.sqrt(Math.max(0, square[i] / count[i] - mean[i] * mean[i])) + 2);
    }
    return { width: across, height: height + 2 * margin, margin, mean, change, moving: this.moving };
  }

  /** Suma el cuadro corrido, de modo que lo tocado caiga siempre en el mismo lugar. */
  private stack(img: Uint8Array, dx: number, dy: number): void {
    const { width, height, across, margin, sum, square, count } = this;
    const tall = height + 2 * margin;
    const left = margin - dx;
    for (let y = Math.max(0, dy - margin); y < Math.min(height, tall + dy - margin); y++) {
      const row = (y - dy + margin) * across;
      for (let x = Math.max(0, -left); x < Math.min(width, across - left); x++) {
        const value = img[y * width + x];
        const to = row + left + x;
        sum[to] += value;
        square[to] += value * value;
        count[to]++;
      }
    }
  }
}

interface Guess extends Box {
  score: number;
}

/** Cuánto pesan, al recorrer el contorno, el cambio de movimiento y el lado que menos se ve. */
interface Weights {
  motion: number;
  weakest: number;
}
const PLACE: Weights = { motion: 12, weakest: 0.8 };
const SIZE: Weights = { motion: 3, weakest: 0.6 };

/** Qué tan claro se ve un borde a lo largo de toda la elipse. */
function edgeScorer({ width, height, mean, change, moving }: Aligned, { motion, weakest }: Weights) {
  const sum = new Float64Array(SECTORS);
  const seen = new Int32Array(SECTORS);
  const means = new Float64Array(SECTORS);
  return ({ cx, cy, rx, ry }: Box, reach: number): number => {
    sum.fill(0);
    seen.fill(0);
    let inside = 0;
    for (let k = 0; k < RAYS; k++) {
      const length = Math.hypot(COS[k] / rx, SIN[k] / ry);
      const nx = (COS[k] / rx / length) * reach;
      const ny = (SIN[k] / ry / length) * reach;
      const x = cx + COS[k] * rx;
      const y = cy + SIN[k] * ry;
      const ax = Math.round(x - nx), ay = Math.round(y - ny);
      const bx = Math.round(x + nx), by = Math.round(y + ny);
      if (Math.min(ax, bx, ay, by) < 0 || Math.max(ax, bx) >= width || Math.max(ay, by) >= height) continue;
      const inner = ay * width + ax;
      const outer = by * width + bx;
      if (mean[inner] < 0 || mean[outer] < 0) continue;
      const sector = ((k * SECTORS) / RAYS) | 0;
      sum[sector] += Math.min(CAP, Math.abs(mean[outer] - mean[inner]));
      if (moving) sum[sector] += motion * Math.max(0, Math.min(3, change[outer] - change[inner]));
      seen[sector]++;
      inside++;
    }
    if (inside < RAYS * 0.55) return 0;
    let count = 0;
    let total = 0;
    for (let s = 0; s < SECTORS; s++) {
      if (seen[s] < 3) continue;
      means[count] = sum[s] / seen[s];
      total += means[count++];
    }
    // Pesa más la mitad con menos borde: un poste del rack marca un lado, no el contorno.
    const sorted = means.subarray(0, count).sort();
    const half = Math.max(2, count >> 1);
    let low = 0;
    for (let s = 0; s < half; s++) low += sorted[s];
    return (((1 - weakest) * total) / count + (weakest * low) / half) * (inside < RAYS ? 0.93 : 1);
  };
}

/** Por dentro todo va con la barra y por fuera no: descarta los anillos que abarcan fondo. */
function rigidity({ width, height, mean, change, moving }: Aligned) {
  const ring = ({ cx, cy, rx, ry }: Box, part: number) => {
    let sum = 0;
    let n = 0;
    for (let k = 0; k < RAYS; k += 4) {
      const x = Math.round(cx + COS[k] * rx * part);
      const y = Math.round(cy + SIN[k] * ry * part);
      if (x < 0 || y < 0 || x >= width || y >= height || mean[y * width + x] < 0) continue;
      sum += change[y * width + x];
      n++;
    }
    return n ? sum / n : 0;
  };
  return (box: Box): number => {
    if (!moving) return 0;
    const inner = (ring(box, 0.3) + ring(box, 0.55) + ring(box, 0.8)) / 3;
    return 8 * Math.max(-3, Math.min(3, ring(box, 1.2) - Math.max(inner, ring(box, 0.88))));
  };
}

/** Cambios que se prueban al afinar: centro, ancho y alto. */
const MOVES = [
  [1, 0, 0, 0], [-1, 0, 0, 0], [0, 1, 0, 0], [0, -1, 0, 0],
  [0, 0, 1, 0], [0, 0, -1, 0], [0, 0, 0, 1], [0, 0, 0, -1],
  [0, 0, 1, 1], [0, 0, -1, -1], [0, 1, 0, 1], [0, -1, 0, 1],
] as const;

/** Sube paso a paso hasta que ningún cambio mejora. */
function climb(start: Box, from: number, to: number, score: (box: Box) => number, allowed: (box: Box) => boolean): Guess {
  let now: Guess = { ...start, score: score(start) };
  for (let step = from; step >= to; step /= 1.7) {
    for (let moved = true, tries = 0; moved && tries < 40; tries++) {
      moved = false;
      for (const [mx, my, mrx, mry] of MOVES) {
        const box = { cx: now.cx + mx * step, cy: now.cy + my * step, rx: now.rx + mrx * step, ry: now.ry + mry * step };
        if (!allowed(box)) continue;
        const value = score(box);
        if (value > now.score + 1e-6) {
          now = { ...box, score: value };
          moved = true;
          break;
        }
      }
    }
  }
  return now;
}

/** Halla el disco que contiene al punto `(x, y)` del primer cuadro, conforme recibe los demás. */
export class DiscFinder {
  private readonly aligners: Aligner[];

  constructor(
    first: Uint8Array,
    width: number,
    height: number,
    private readonly x: number,
    private readonly y: number,
  ) {
    const side = Math.max(width, height);
    this.aligners = SEEDS.map((seed) => new Aligner(first, width, height, x, y, seed * side));
  }

  /** El cuadro que sigue; `false` si ya no hacen falta más. */
  add(img: Uint8Array): boolean {
    for (const aligner of this.aligners) aligner.add(img);
    return this.aligners.some((aligner) => !aligner.done);
  }

  /** Ya se movió lo suficiente para separar el disco del fondo. */
  get moving(): boolean {
    return this.aligners.some((aligner) => aligner.moving);
  }

  /** El disco, o null si no se distingue con claridad. */
  find(): Box | null {
    const useful = this.moving ? this.aligners.filter((aligner) => aligner.moving) : this.aligners.slice(0, 1);
    let best: Guess | null = null;
    for (const aligner of useful) {
      const found = findIn(aligner.result(), this.x, this.y);
      if (found && found.score > (best?.score ?? 0)) best = found;
    }
    return best && { cx: best.cx, cy: best.cy, rx: best.rx, ry: best.ry };
  }
}

function findIn(look: Aligned, x: number, y: number): Guess | null {
  const { margin } = look;
  const side = Math.max(look.width, look.height) - 2 * margin;
  const placed = place(look, x + margin, y + margin, side);
  if (!placed) return null;
  const { cx, cy, rx, ry } = resize(look, placed);
  return { cx: cx - margin, cy: cy - margin, rx, ry, score: placed.score };
}

/** Primer paso: dónde está y más o menos de qué tamaño. */
function place(look: Aligned, x: number, y: number, side: number): Guess | null {
  const edge = edgeScorer(look, PLACE);
  const rigid = rigidity(look);
  const score = (box: Box, reach: number) => {
    const value = edge(box, reach);
    return value > 0 ? value + rigid(box) : 0;
  };
  const rough: Guess[] = [];
  for (let ry = SMALLEST * side; ry < LARGEST * side; ry *= 1.09) {
    for (const ratio of RATIOS) {
      const rx = ry * ratio;
      if (rx < 2.5) continue;
      const stepX = Math.max(1.5, rx * 0.12);
      const stepY = Math.max(1.5, ry * 0.12);
      const reach = Math.max(1.5, rx * 0.06);
      let best: Guess | null = null;
      // El toque cae dentro del disco, aunque no justo en el centro.
      for (let dy = -0.6 * ry; dy <= 0.6 * ry; dy += stepY) {
        for (let dx = -0.6 * rx; dx <= 0.6 * rx; dx += stepX) {
          const box = { cx: x + dx, cy: y + dy, rx, ry };
          const value = score(box, reach);
          if (value > (best?.score ?? 0)) best = { ...box, score: value };
        }
      }
      if (best) rough.push(best);
    }
  }
  rough.sort((a, b) => b.score - a.score);
  const fine = rough.slice(0, 16).map((guess) => {
    const reach = Math.max(1, guess.rx * 0.035);
    return climb(guess, Math.max(1, guess.rx * 0.06), 0.4, (box) => score(box, reach), ({ rx, ry }) =>
      rx <= ry * MOST_RATIO && rx >= ry * LEAST_RATIO && ry >= SMALLEST * side * 0.8 && ry <= LARGEST * side * 1.1,
    );
  });
  const top = Math.max(0, ...fine.map((guess) => guess.score));
  if (top < (look.moving ? CLEAR.moving : CLEAR.still)) return null;
  // Entre las casi iguales gana la más grande: el disco también tiene aros por dentro.
  return fine.filter((guess) => guess.score >= top * 0.96).sort((a, b) => b.ry - a.ry)[0];
}

/** Segundo paso: del alto salen los centímetros, y eso lo dice el puro borde. */
function resize(look: Aligned, found: Guess): Box {
  const edge = edgeScorer(look, SIZE);
  const wide = Math.max(1.2, found.rx * 0.05);
  let best: Guess = { ...found, score: 0 };
  for (const tall of [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1]) {
    for (const broad of [-1, -0.5, 0, 0.5, 1]) {
      for (const dx of [-0.06, 0, 0.06]) {
        for (const dy of [-0.06, 0, 0.06]) {
          const box = {
            cx: found.cx + dx * found.rx,
            cy: found.cy + dy * found.ry,
            rx: found.rx * (1 + BAND * broad),
            ry: found.ry * (1 + BAND * tall),
          };
          const value = edge(box, wide);
          if (value > best.score) best = { ...box, score: value };
        }
      }
    }
  }
  const reach = Math.max(1, found.rx * 0.03);
  const { cx, cy, rx, ry } = climb(best, Math.max(1, found.rx * 0.04), 0.3, (box) => edge(box, reach), (box) =>
    Math.abs(box.ry / found.ry - 1) <= BAND * 1.3 &&
    Math.abs(box.rx / found.rx - 1) <= BAND * 1.6 &&
    box.rx <= box.ry * MOST_RATIO,
  );
  return { cx, cy, rx, ry };
}
