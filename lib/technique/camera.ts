/**
 * Cuánto se ha movido la cámara, siguiendo pedazos del fondo. Con el teléfono en la mano, la
 * barra parece subir y bajar lo que en realidad se movió quien graba. Puro.
 */
import type { Box } from './types';

/** Medio lado de cada pedazo y separación de sus muestras, en pixeles. */
const HALF = 20;
const STEP = 2;
const SAMPLES = (HALF / STEP) * 2 + 1;
const WANTED = 12;
/** Cuánto puede correrse el fondo entre dos cuadros. */
const REACH = 8;
/** Parecido mínimo para creerle a un pedazo. */
const SURE = 0.8;

interface Point {
  x: number;
  y: number;
}
const STILL: Point = { x: 0, y: 0 };

interface Patch {
  x: number;
  y: number;
  /** Brillo sin la media, y su norma. */
  values: Float32Array;
  norm: number;
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

export class Steady {
  private readonly patches: Patch[] = [];
  /** Corrimiento de cada pedazo en cada cuadro; null si no se vio. */
  private readonly seen: (Point | null)[][] = [];
  private readonly width: number;
  private readonly height: number;

  constructor(img: Uint8Array, width: number, height: number, { cx, ry }: Box) {
    this.width = width;
    this.height = height;
    const margin = HALF + REACH * 2;
    const found: { x: number; y: number; texture: number }[] = [];
    for (let y = margin; y < height - margin; y += HALF) {
      for (let x = margin; x < width - margin; x += HALF) {
        // Cerca del disco van la barra y la persona, que sí se mueven.
        if (Math.abs(x - cx) < ry * 2.2) continue;
        found.push({ x, y, texture: this.texture(img, x, y) });
      }
    }
    found.sort((a, b) => b.texture - a.texture);
    for (const spot of found) {
      if (spot.texture < 4 || this.patches.length >= WANTED) break;
      // Repartidos: si alguien pasa caminando, que no los tape todos.
      const near = this.patches.some((p) => Math.hypot(p.x - spot.x, p.y - spot.y) < HALF * 2.5);
      if (!near) this.patches.push(this.cut(img, spot.x, spot.y));
    }
  }

  /** Un cuadro más. */
  add(img: Uint8Array): void {
    const before = this.seen[this.seen.length - 1];
    const known = before?.filter((spot) => spot !== null) ?? [];
    const usual = known.length ? { x: median(known.map((p) => p.x)), y: median(known.map((p) => p.y)) } : STILL;
    this.seen.push(this.patches.map((patch, i) => this.locate(img, patch, before?.[i] ?? usual)));
  }

  /**
   * Corrimiento del fondo en cada cuadro, o null si no hay fondo que seguir. Los pedazos se eligen
   * al final: el fondo se ve casi siempre; un brazo o el disco del otro lado, solo a ratos.
   */
  shifts(): Point[] | null {
    const frames = this.seen.length;
    const steady = this.patches.flatMap((_, i) =>
      this.seen.filter((spots) => spots[i] !== null).length >= frames * 0.8 ? [i] : [],
    );
    if (steady.length < 3) return null;
    let last = STILL;
    let agreed = 0;
    const out = this.seen.map((spots) => {
      const now = steady.flatMap((i) => spots[i] ?? []);
      if (now.length < 3) return last;
      const middle = { x: median(now.map((p) => p.x)), y: median(now.map((p) => p.y)) };
      const close = now.filter((p) => Math.hypot(p.x - middle.x, p.y - middle.y) < 1.5).length;
      if (close >= now.length * 0.6) {
        last = middle;
        agreed++;
      }
      return last;
    });
    return agreed >= frames * 0.7 ? out : null;
  }

  /** Contraste en la dirección donde menos tiene: un poste no dice cuánto se subió. */
  private texture(img: Uint8Array, cx: number, cy: number): number {
    const { width } = this;
    let across = 0;
    let down = 0;
    let n = 0;
    for (let y = cy - HALF; y < cy + HALF; y += 4) {
      for (let x = cx - HALF; x < cx + HALF; x += 4) {
        const at = y * width + x;
        across += Math.abs(img[at + 2] - img[at - 2]);
        down += Math.abs(img[at + 2 * width] - img[at - 2 * width]);
        n++;
      }
    }
    return Math.min(across, down) / n;
  }

  private cut(img: Uint8Array, cx: number, cy: number): Patch {
    const values = new Float32Array(SAMPLES * SAMPLES);
    let sum = 0;
    let i = 0;
    for (let dy = -HALF; dy <= HALF; dy += STEP) {
      for (let dx = -HALF; dx <= HALF; dx += STEP) {
        values[i] = img[(cy + dy) * this.width + cx + dx];
        sum += values[i++];
      }
    }
    let square = 0;
    for (i = 0; i < values.length; i++) {
      values[i] -= sum / values.length;
      square += values[i] * values[i];
    }
    return { x: cx, y: cy, values, norm: Math.sqrt(square) };
  }

  /** Parecido del pedazo con la imagen, corrido (ox, oy). */
  private match(img: Uint8Array, { x, y, values, norm }: Patch, ox: number, oy: number): number {
    const { width, height } = this;
    const left = x + ox - HALF;
    const top = y + oy - HALF;
    if (left < 0 || top < 0 || left + 2 * HALF >= width || top + 2 * HALF >= height) return -1;
    let sum = 0;
    let square = 0;
    let cross = 0;
    let i = 0;
    for (let row = 0; row < SAMPLES; row++) {
      let at = (top + row * STEP) * width + left;
      for (let column = 0; column < SAMPLES; column++, at += STEP) {
        const value = img[at];
        sum += value;
        square += value * value;
        cross += value * values[i++];
      }
    }
    const spread = square - (sum * sum) / values.length;
    return spread < 1 ? -1 : cross / (Math.sqrt(spread) * norm);
  }

  private locate(img: Uint8Array, patch: Patch, near: Point): Point | null {
    let bx = Math.round(near.x);
    let by = Math.round(near.y);
    const [x0, y0] = [bx, by];
    let best = this.match(img, patch, bx, by);
    // Casi siempre sigue donde estaba: solo si no, se busca alrededor.
    if (best < 0.97) {
      for (let dy = -REACH; dy <= REACH; dy += 2) {
        for (let dx = -REACH; dx <= REACH; dx += 2) {
          const score = this.match(img, patch, x0 + dx, y0 + dy);
          if (score > best) [best, bx, by] = [score, x0 + dx, y0 + dy];
        }
      }
    }
    for (let moved = true, tries = 0; moved && tries < 8; tries++) {
      moved = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const score = this.match(img, patch, bx + dx, by + dy);
        if (score > best) {
          [best, bx, by, moved] = [score, bx + dx, by + dy, true];
          break;
        }
      }
    }
    if (best < SURE) return null;
    // Fracción de pixel con la parábola que pasa por los vecinos.
    const part = (before: number, after: number) => {
      const curve = before - 2 * best + after;
      return curve >= 0 ? 0 : Math.max(-0.5, Math.min(0.5, (0.5 * (before - after)) / curve));
    };
    return {
      x: bx + part(this.match(img, patch, bx - 1, by), this.match(img, patch, bx + 1, by)),
      y: by + part(this.match(img, patch, bx, by - 1), this.match(img, patch, bx, by + 1)),
    };
  }
}
