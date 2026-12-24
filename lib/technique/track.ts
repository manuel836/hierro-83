/**
 * Seguir el disco cuadro por cuadro con correlación normalizada y plantilla elíptica.
 * Puro. Corre en cada cuadro de video: en las comparaciones no se crea nada por punto.
 */
import type { Box, Spot } from './types';

/** Lado largo de la imagen de trabajo. */
export const WORK_SIDE = 640;

export function workSize(width: number, height: number): { width: number; height: number; scale: number } {
  const scale = WORK_SIDE / Math.max(width, height);
  return { width: Math.round(width * scale), height: Math.round(height * scale), scale };
}

/** Luminancia de una imagen RGBA; llena `out` y lo devuelve. */
export function toGray(rgba: Uint8ClampedArray, out: Uint8Array): Uint8Array {
  for (let i = 0, j = 0; j < out.length; i += 4, j++) {
    out[j] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
  }
  return out;
}

/** Píxeles de la elipse: dónde están respecto al centro, su brillo sin la media y su octavo. */
interface Template {
  offsets: Int16Array;
  values: Float32Array;
  sectors: Uint8Array;
}

function cutTemplate(
  img: Uint8Array,
  width: number,
  height: number,
  { cx, cy, rx, ry }: Box,
  step: number,
): Template {
  const most = (Math.floor((2 * Math.ceil(rx)) / step) + 1) * (Math.floor((2 * Math.ceil(ry)) / step) + 1);
  const offsets = new Int16Array(most * 2);
  const values = new Float32Array(most);
  const sectors = new Uint8Array(most);
  let n = 0;
  let sum = 0;
  for (let dy = -Math.ceil(ry); dy <= ry; dy += step) {
    for (let dx = -Math.ceil(rx); dx <= rx; dx += step) {
      if ((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) > 1) continue;
      const x = Math.round(cx + dx);
      const y = Math.round(cy + dy);
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      offsets[n * 2] = dx;
      offsets[n * 2 + 1] = dy;
      values[n] = img[y * width + x];
      sectors[n] = Math.min(7, Math.floor(((Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI)) * 8));
      sum += values[n];
      n++;
    }
  }
  for (let i = 0; i < n; i++) values[i] -= sum / n;
  return { offsets: offsets.subarray(0, n * 2), values: values.subarray(0, n), sectors: sectors.subarray(0, n) };
}

/** Correlación de la plantilla con la imagen en (cx, cy); los puntos fuera del cuadro no cuentan. */
function correlate(img: Uint8Array, width: number, height: number, t: Template, cx: number, cy: number): number {
  const { offsets, values } = t;
  let n = 0, sv = 0, svv = 0, svq = 0, sq = 0, sqq = 0;
  for (let i = 0, j = 0; i < values.length; i++, j += 2) {
    const x = cx + offsets[j];
    const y = cy + offsets[j + 1];
    if (x < 0 || y < 0 || x >= width || y >= height) continue;
    const v = img[y * width + x];
    const q = values[i];
    n++;
    sv += v;
    svv += v * v;
    svq += v * q;
    sq += q;
    sqq += q * q;
  }
  if (n === 0 || n < values.length * 0.5) return -1;
  const cross = svq - (sv * sq) / n;
  const image = svv - (sv * sv) / n;
  const own = sqq - (sq * sq) / n;
  return image < 1 || own < 1 ? -1 : cross / Math.sqrt(image * own);
}

/** Pasos a los ocho vecinos, en pares (x, y). */
const NEAR = new Int8Array([1, 0, -1, 0, 0, 1, 0, -1, 1, 1, -1, -1, 1, -1, -1, 1]);

/** Corrimiento de menos de un píxel según la parábola que pasa por tres parecidos. */
function peak(left: number, center: number, right: number): number {
  const curve = left - 2 * center + right;
  return curve >= 0 ? 0 : Math.max(-0.5, Math.min(0.5, (0.5 * (left - right)) / curve));
}

interface Match {
  score: number;
  x: number;
  y: number;
}

type Score = (x: number, y: number) => number;

/** Sigue el disco sin guardar los cuadros anteriores. */
export class Tracker {
  private readonly width: number;
  private readonly height: number;
  private readonly rx: number;
  private readonly ry: number;
  private readonly coarse: number;
  private readonly firstFine: Template;
  private readonly firstRough: Template;
  private fine: Template;
  private rough: Template;
  /** Última posición vista y velocidad en píxeles por cuadro. */
  private x: number;
  private y: number;
  private vx = 0;
  private vy = 0;
  private lost = 0;
  private frames = 0;
  /** Sumas por octavo, reutilizadas en cada comparación por partes. */
  private readonly n = new Float64Array(8);
  private readonly sv = new Float64Array(8);
  private readonly svv = new Float64Array(8);
  private readonly sq = new Float64Array(8);
  private readonly sqq = new Float64Array(8);
  private readonly svq = new Float64Array(8);
  private readonly best = new Float64Array(8);

  constructor(img: Uint8Array, width: number, height: number, box: Box) {
    this.width = width;
    this.height = height;
    this.rx = box.rx;
    this.ry = box.ry;
    this.x = box.cx;
    this.y = box.cy;
    this.coarse = Math.max(2, Math.round(Math.min(box.rx, box.ry) / 10));
    this.firstFine = this.fine = this.cut(img, box.cx, box.cy, 2);
    this.firstRough = this.rough = this.cut(img, box.cx, box.cy, this.coarse);
  }

  next(img: Uint8Array): Omit<Spot, 't'> {
    this.frames++;
    const ahead = this.lost + 1;
    const guessX = Math.max(0, Math.min(this.width - 1, this.x + this.vx * ahead));
    const guessY = Math.max(0, Math.min(this.height - 1, this.y + this.vy * ahead));

    const whole = this.scorer(img, this.fine, this.firstFine, false);
    const rough = this.scorer(img, this.rough, this.firstRough, false);
    const radius = this.radius();
    let match = this.climb(whole, this.search(rough, Math.round(guessX), Math.round(guessY), radius));
    let partial = false;
    if (match.score < 0.75) {
      // Tapado en parte: se busca otra vez, por octavos.
      const parts = this.scorer(img, this.fine, this.firstFine, true);
      const again = this.climb(parts, this.search(parts, Math.round(guessX), Math.round(guessY), radius));
      if (again.score > 0.7) {
        match = again;
        partial = true;
      }
    }

    const { score } = match;
    // Un parecido a medias solo vale si está donde se esperaba: si no, es otra cosa.
    const jump = Math.hypot(match.x - guessX, match.y - guessY);
    if (score < (this.lost > 0 || jump > this.ry * 0.35 ? 0.7 : 0.45)) {
      this.lost++;
      return { x: guessX, y: guessY, score, lost: true };
    }

    let { x, y } = match;
    if (!partial) {
      x += peak(whole(match.x - 1, match.y), score, whole(match.x + 1, match.y));
      y += peak(whole(match.x, match.y - 1), score, whole(match.x, match.y + 1));
    }
    this.vx = 0.5 * this.vx + (0.5 * (x - this.x)) / ahead;
    this.vy = 0.5 * this.vy + (0.5 * (y - this.y)) / ahead;
    this.x = x;
    this.y = y;
    this.lost = 0;
    if (!partial && score > 0.8 && this.frames % 5 === 0) {
      this.fine = this.cut(img, x, y, 2);
      this.rough = this.cut(img, x, y, this.coarse);
    }
    return partial ? { x, y, score, partial } : { x, y, score };
  }

  private cut(img: Uint8Array, cx: number, cy: number, step: number): Template {
    // Un 4 % de más para que el borde del disco entre en la plantilla.
    const box = { cx, cy, rx: this.rx * 1.04, ry: this.ry * 1.04 };
    return cutTemplate(img, this.width, this.height, box, step);
  }

  /** Cuánto se busca alrededor de donde se espera; crece mientras no aparece. */
  private radius(): number {
    const { ry, lost } = this;
    const usual = Math.max(8, Math.min(ry * 0.9, Math.hypot(this.vx, this.vy) * 0.8 + ry * 0.22));
    return Math.round(Math.min(ry * 2.5, usual * (1 + lost * 0.5)));
  }

  /** Parecido con el disco de hace poco o con el marcado al inicio, que no se desvía. */
  private scorer(img: Uint8Array, recent: Template, first: Template, byParts: boolean): Score {
    const one = (t: Template, x: number, y: number) =>
      byParts ? this.byParts(img, t, x, y) : correlate(img, this.width, this.height, t, x, y);
    if (recent === first) return (x, y) => one(first, x, y);
    return (x, y) => Math.max(one(recent, x, y), one(first, x, y) + 0.02);
  }

  /** Aguanta que tapen parte del disco: compara cada octavo con su propia luz y toma los mejores. */
  private byParts(img: Uint8Array, t: Template, cx: number, cy: number): number {
    const { width, height, n, sv, svv, sq, sqq, svq, best } = this;
    const { offsets, values, sectors } = t;
    n.fill(0);
    sv.fill(0);
    svv.fill(0);
    sq.fill(0);
    sqq.fill(0);
    svq.fill(0);
    for (let i = 0, j = 0; i < values.length; i++, j += 2) {
      const x = cx + offsets[j];
      const y = cy + offsets[j + 1];
      if (x < 0 || y < 0 || x >= width || y >= height) continue;
      const v = img[y * width + x];
      const q = values[i];
      const k = sectors[i];
      n[k]++;
      sv[k] += v;
      svv[k] += v * v;
      sq[k] += q;
      sqq[k] += q * q;
      svq[k] += v * q;
    }
    let count = 0;
    for (let k = 0; k < 8; k++) {
      if (n[k] < 8) continue;
      const cross = svq[k] - (sv[k] * sq[k]) / n[k];
      const image = svv[k] - (sv[k] * sv[k]) / n[k];
      const own = sqq[k] - (sq[k] * sq[k]) / n[k];
      const score = image < n[k] * 2 || own < n[k] * 2 ? 0 : cross / Math.sqrt(image * own);
      // Se inserta en orden, de mayor a menor.
      let at = count++;
      for (; at > 0 && best[at - 1] < score; at--) best[at] = best[at - 1];
      best[at] = score;
    }
    return count < 4 ? -1 : (best[0] + best[1] + best[2] + best[3]) / 4;
  }

  /** Mejor punto de una rejilla, con una leve preferencia por donde se esperaba. */
  private search(score: Score, px: number, py: number, radius: number): Match {
    const step = this.coarse;
    const match = { score: -2, x: px, y: py };
    for (let dy = -radius; dy <= radius; dy += step) {
      for (let dx = -radius; dx <= radius; dx += step) {
        const value = score(px + dx, py + dy) - (0.0015 * Math.hypot(dx, dy)) / step;
        if (value > match.score) {
          match.score = value;
          match.x = px + dx;
          match.y = py + dy;
        }
      }
    }
    return match;
  }

  /** Sube de vecino en vecino hasta que ninguno se parece más. */
  private climb(score: Score, from: Match): Match {
    let { x, y } = from;
    let top = score(x, y);
    for (let moved = true, turn = 0; moved && turn < 14; turn++) {
      moved = false;
      for (let i = 0; i < NEAR.length && !moved; i += 2) {
        const value = score(x + NEAR[i], y + NEAR[i + 1]);
        if (value > top) {
          top = value;
          x += NEAR[i];
          y += NEAR[i + 1];
          moved = true;
        }
      }
    }
    return { score: top, x, y };
  }
}

/** Ángulos de cada costado donde se mira el borde: de -50° a 50°, de 4 en 4. */
const ANGLES = Array.from({ length: 26 }, (_, i) => ((i * 4 - 50) * Math.PI) / 180);

/**
 * `rx` aparente del disco, que de lado y en ángulo se ve angosto: la elipse de alto `ry`
 * cuyos costados caen sobre los bordes más marcados.
 */
export function discWidth(
  img: Uint8Array,
  width: number,
  height: number,
  cx: number,
  cy: number,
  ry: number,
): number {
  const gap = Math.max(1.5, ry * 0.05); // a cada lado del borde
  const edges = new Float32Array(ANGLES.length);
  const read = (x: number, y: number) => {
    const px = Math.round(x);
    const py = Math.round(y);
    return px < 0 || py < 0 || px >= width || py >= height ? -1 : img[py * width + px];
  };
  let bestRatio = 1;
  let bestSum = 0;
  for (let step = 0; step <= 22; step++) {
    const ratio = 0.5 + step * 0.025;
    const rx = ratio * ry;
    let sum = 0;
    for (let side = -1; side <= 1; side += 2) {
      let n = 0;
      for (const angle of ANGLES) {
        const x = cx + side * rx * Math.cos(angle);
        const y = cy + ry * Math.sin(angle);
        const nx = (side * Math.cos(angle)) / rx;
        const ny = Math.sin(angle) / ry;
        const length = Math.hypot(nx, ny);
        const outer = read(x + (gap * nx) / length, y + (gap * ny) / length);
        const inner = read(x - (gap * nx) / length, y - (gap * ny) / length);
        if (outer >= 0 && inner >= 0) edges[n++] = Math.min(40, Math.abs(outer - inner));
      }
      if (n < 8) continue;
      // Percentiles y no la media: un borde ajeno y fuerte en pocos ángulos no debe ganar.
      const sorted = edges.subarray(0, n).sort();
      sum += sorted[Math.floor(n * 0.35)] + sorted[Math.floor(n * 0.6)];
    }
    if (sum > bestSum) {
      bestSum = sum;
      bestRatio = ratio;
    }
  }
  return bestRatio * ry;
}
