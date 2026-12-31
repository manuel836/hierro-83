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
  /** Fracción de pixel que se perdió al recortarla; se suma a lo que se encuentre con ella. */
  restX: number;
  restY: number;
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
  return {
    offsets: offsets.subarray(0, n * 2),
    values: values.subarray(0, n),
    sectors: sectors.subarray(0, n),
    restX: cx - Math.round(cx),
    restY: cy - Math.round(cy),
  };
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
  /** Se encontró por pedazos. */
  partial?: boolean;
}

/** Cuadros seguidos con poco parecido antes de darlo por perdido. */
const WEAK_FRAMES = 15;
/** Con menos parecido que esto, la plantilla se hizo vieja o algo tapa el disco. */
const AGED = 0.8;
/** Lo que conserva de su velocidad en cada cuadro sin verla. */
const COASTING = 0.85;
/** Cuadros sin verla en que sigue a la misma velocidad. */
const COASTS = 6;

type Score = (x: number, y: number) => number;

/** Rayos con los que se mira la orilla del disco, y sus octavos. */
const RIM = 48;
const RIM_X = Float64Array.from({ length: RIM }, (_, i) => Math.cos((2 * Math.PI * i) / RIM));
const RIM_Y = Float64Array.from({ length: RIM }, (_, i) => Math.sin((2 * Math.PI * i) / RIM));
/** Contraste de la orilla que ya basta: más no lo hace más disco. */
const RIM_CAP = 40;
/** Parte de lo que suele verse la orilla para creer que el disco está completo ahí. */
const RIM_CLEAR = 0.7;
/** Cuánto se corrige el centro para que la orilla coincida, contra el alto. */
const RIM_REACH = 0.08;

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
  /** Dónde estaba, a lo ancho, la última vez que se vio. */
  private column = 0;
  private weak = 0;
  /** Algo parecido al disco que apareció tras perderlo y falta confirmar. */
  private trial: { x: number; y: number; vx: number; vy: number; good: number } | null = null;
  /** Si al marcarlo ya se salía del cuadro, se acepta igual de cortado. */
  private readonly leastVisible: number;
  /** Cuánto puede salirse del cuadro lo que se espera: nada, salvo que se marcara con el centro fuera. */
  private readonly spare: number;
  private frames = 0;
  /** Qué tan clara suele verse la orilla del disco. */
  private usualRim: number;
  /** Sumas por octavo, reutilizadas en cada comparación por partes. */
  private readonly n = new Float64Array(8);
  private readonly sv = new Float64Array(8);
  private readonly svv = new Float64Array(8);
  private readonly sq = new Float64Array(8);
  private readonly sqq = new Float64Array(8);
  private readonly svq = new Float64Array(8);
  private readonly best = new Float64Array(8);

  /** `hasRim`: la caja es un disco completo. Al buscarlo se sigue solo un pedazo, que no tiene orilla. */
  constructor(
    img: Uint8Array,
    width: number,
    height: number,
    box: Box,
    private readonly hasRim = true,
  ) {
    this.width = width;
    this.height = height;
    this.rx = box.rx;
    this.ry = box.ry;
    this.x = box.cx;
    this.y = box.cy;
    const outside = box.cx < 0 || box.cy < 0 || box.cx > width - 1 || box.cy > height - 1;
    this.spare = outside ? 0.1 * Math.max(width, height) : 0;
    this.leastVisible = Math.min(0.85, this.visible(box.cx, box.cy) - 0.1);
    this.coarse = Math.max(2, Math.round(Math.min(box.rx, box.ry) / 10));
    this.firstFine = this.fine = this.cut(img, box.cx, box.cy, 2);
    this.firstRough = this.rough = this.cut(img, box.cx, box.cy, this.coarse);
    this.usualRim = this.rim(img, box.cx, box.cy);
  }

  next(img: Uint8Array): Omit<Spot, 't'> {
    this.frames++;
    return this.lost > 0 ? this.recover(img) : this.follow(img);
  }

  /** Lo normal: el disco está cerca de donde se espera. */
  private follow(img: Uint8Array): Omit<Spot, 't'> {
    const guess = this.guess(1);
    const match = this.find(img, guess, this.radius(this.vx, this.vy));
    // Un parecido a medias solo vale si está donde se esperaba, y por poco tiempo.
    const jump = Math.hypot(match.x - guess.x, match.y - guess.y);
    this.weak = match.score < 0.6 ? this.weak + 1 : 0;
    if (match.score < (jump > this.ry * 0.35 ? 0.7 : 0.45) || this.weak > WEAK_FRAMES) {
      this.lost = 1;
      this.weak = 0;
      this.column = this.x;
      this.x = guess.x;
      this.y = guess.y;
      return { ...guess, score: match.score, lost: true };
    }
    const aged = match.partial || match.score < AGED;
    // El disco gira sobre la barra y la punta cambia de vista, pero su orilla no: si cambió parejo y la
    // orilla se ve, la plantilla se hizo vieja. Solo entonces: con discos apilados, la orilla engaña.
    const spot = aged && this.hasRim && this.changedAllOver(img, match) ? this.snap(img, match) : null;
    if (spot) Object.assign(match, spot, { partial: false });
    if (spot || (!match.partial && this.renews(img, match))) {
      this.fine = this.cut(img, match.x, match.y, 2);
      this.rough = this.cut(img, match.x, match.y, this.coarse);
    }
    if (!aged && this.frames % 5 === 0) this.usualRim += (this.rim(img, match.x, match.y) - this.usualRim) * 0.1;
    this.move(match, 1);
    return match.partial
      ? { x: match.x, y: match.y, score: match.score, partial: true }
      : { x: match.x, y: match.y, score: match.score };
  }

  /**
   * Si toca volver a tomar la plantilla. De vez en cuando siempre; y enseguida si el disco cambió
   * parejo, porque giró o se movió la luz. Si solo cambió un lado, algo lo está tapando.
   */
  private renews(img: Uint8Array, { x, y, score }: Match): boolean {
    if (score > 0.8 && this.frames % 5 === 0) return true;
    if (score < 0.7 || score > 0.92) return false;
    return this.changedAllOver(img, { x, y });
  }

  /** Si algo lo tapa, la parte que se ve sigue igual; si giró o cambió la luz, cambió todo. */
  private changedAllOver(img: Uint8Array, { x, y }: { x: number; y: number }): boolean {
    return this.byParts(img, this.fine, Math.round(x), Math.round(y)) < 0.93;
  }

  /**
   * Lo tapó algo. Lo que se parece tiene que verse casi completo y aguantar tres cuadros antes de
   * creerle: si no, el seguidor se cuelga de un poste o de la orilla y mide otra cosa.
   */
  private recover(img: Uint8Array): Omit<Spot, 't'> {
    const guess = this.guess(1);
    const usual = this.radius(this.vx, this.vy);
    const { trial } = this;
    const near = trial && { x: trial.x + trial.vx, y: trial.y + trial.vy };
    let match = near && this.find(img, near, this.radius(trial.vx, trial.vy));
    if (trial && match && this.convincing(match)) {
      this.trial = { x: match.x, y: match.y, vx: match.x - trial.x, vy: match.y - trial.y, good: trial.good + 1 };
    } else {
      match = this.find(img, guess, Math.min(this.ry * 2.5, usual * (1 + this.lost * 0.5)));
      this.trial = this.convincing(match) ? { x: match.x, y: match.y, vx: 0, vy: 0, good: 1 } : null;
    }
    if (this.trial && this.trial.good >= 3) {
      const { x, y, vx, vy } = this.trial;
      Object.assign(this, { x, y, vx, vy, lost: 0, trial: null });
      return { x, y, score: match.score };
    }
    this.lost++;
    // Un momento sigue como iba; después se frena, o el supuesto se iría del cuadro y ya no la hallaría.
    if (this.lost > COASTS) {
      this.vx *= COASTING;
      this.vy *= COASTING;
    }
    this.x += this.vx;
    this.y += this.vy;
    return { x: this.x, y: this.y, score: match.score, lost: true };
  }

  private convincing({ x, y, score, partial }: Match): boolean {
    // La barra sube y baja en su columna: un disco igual más allá es otro, guardado en el rack.
    const aside = Math.abs(x - this.column) > this.ry * 0.8;
    return !aside && score >= (partial ? 0.8 : 0.7) && this.visible(x, y) >= this.leastVisible;
  }

  /** Qué tan marcada está la orilla del disco con el centro ahí. Pesan más los lados donde menos se ve. */
  private rim(img: Uint8Array, cx: number, cy: number): number {
    const { width, height, rx, ry } = this;
    const gap = Math.max(1.5, ry * 0.05);
    const sums = this.sv.fill(0);
    const seen = this.n.fill(0);
    for (let k = 0; k < RIM; k++) {
      const x = cx + RIM_X[k] * rx;
      const y = cy + RIM_Y[k] * ry;
      const length = Math.hypot(RIM_X[k] / rx, RIM_Y[k] / ry);
      const nx = (RIM_X[k] / rx / length) * gap;
      const ny = (RIM_Y[k] / ry / length) * gap;
      const ax = Math.round(x - nx), ay = Math.round(y - ny);
      const bx = Math.round(x + nx), by = Math.round(y + ny);
      if (Math.min(ax, bx, ay, by) < 0 || Math.max(ax, bx) >= width || Math.max(ay, by) >= height) continue;
      const sector = (k * 8 / RIM) | 0;
      sums[sector] += Math.min(RIM_CAP, Math.abs(img[by * width + bx] - img[ay * width + ax]));
      seen[sector]++;
    }
    const { best } = this;
    let count = 0;
    for (let k = 0; k < 8; k++) if (seen[k] >= 3) best[count++] = sums[k] / seen[k];
    if (count < 4) return 0;
    const sorted = best.subarray(0, count).sort();
    let low = 0;
    const half = count >> 1;
    for (let k = 0; k < half; k++) low += sorted[k];
    return low / half;
  }

  /** Lleva el centro a donde la orilla coincide; null si no se ve casi completa. */
  private snap(img: Uint8Array, { x, y }: Match): { x: number; y: number } | null {
    const reach = Math.max(2, this.ry * RIM_REACH);
    let best = { x, y };
    let top = this.rim(img, x, y);
    for (let step = reach / 2; step >= 0.5; step /= 2) {
      for (let moved = true, turn = 0; moved && turn < 4; turn++) {
        moved = false;
        for (let i = 0; i < NEAR.length; i += 2) {
          const at = { x: best.x + NEAR[i] * step, y: best.y + NEAR[i + 1] * step };
          if (Math.hypot(at.x - x, at.y - y) > reach) continue;
          const value = this.rim(img, at.x, at.y);
          if (value > top) {
            [best, top, moved] = [at, value, true];
          }
        }
      }
    }
    return top < this.usualRim * RIM_CLEAR ? null : best;
  }

  /** Parte del disco que cabe en el cuadro si su centro está en (x, y). */
  private visible(x: number, y: number): number {
    const share = (at: number, half: number, size: number) =>
      Math.max(0, Math.min(size, at + half) - Math.max(0, at - half)) / (2 * half);
    return share(x, this.rx, this.width) * share(y, this.ry, this.height);
  }

  private guess(frames: number): { x: number; y: number } {
    const { spare } = this;
    return {
      x: Math.max(-spare, Math.min(this.width - 1 + spare, this.x + this.vx * frames)),
      y: Math.max(-spare, Math.min(this.height - 1 + spare, this.y + this.vy * frames)),
    };
  }

  private move({ x, y }: Match, frames: number): void {
    this.vx = 0.5 * this.vx + (0.5 * (x - this.x)) / frames;
    this.vy = 0.5 * this.vy + (0.5 * (y - this.y)) / frames;
    this.x = x;
    this.y = y;
  }

  /** Lo más parecido al disco alrededor de un punto. */
  private find(img: Uint8Array, at: { x: number; y: number }, radius: number): Match {
    const [x0, y0, reach] = [Math.round(at.x), Math.round(at.y), Math.round(radius)];
    const whole = this.scorer(img, this.fine, this.firstFine, false);
    const rough = this.scorer(img, this.rough, this.firstRough, false);
    const match = this.climb(whole, this.search(rough, x0, y0, reach));
    if (match.score < 0.75) {
      // Tapado en parte: se busca otra vez, por octavos.
      const parts = this.scorer(img, this.fine, this.firstFine, true);
      const again = this.climb(parts, this.search(parts, x0, y0, reach));
      if (again.score > 0.7) {
        const { restX, restY } = this.closest(img, again, true);
        return { score: again.score, x: again.x + restX, y: again.y + restY, partial: true };
      }
    }
    const { x, y, score } = match;
    const { restX, restY } = this.closest(img, match, false);
    return {
      score,
      x: x + restX + peak(whole(x - 1, y), score, whole(x + 1, y)),
      y: y + restY + peak(whole(x, y - 1), score, whole(x, y + 1)),
    };
  }

  /** Con cuál de las dos plantillas finas se encontró. */
  private closest(img: Uint8Array, { x, y }: Match, byParts: boolean): Template {
    const { fine, firstFine } = this;
    if (fine === firstFine) return fine;
    const one = (t: Template) =>
      byParts ? this.byParts(img, t, x, y) : correlate(img, this.width, this.height, t, x, y);
    return one(fine) >= one(firstFine) + 0.02 ? fine : firstFine;
  }

  private cut(img: Uint8Array, cx: number, cy: number, step: number): Template {
    // Un 4 % de más para que el borde del disco entre en la plantilla.
    const box = { cx, cy, rx: this.rx * 1.04, ry: this.ry * 1.04 };
    return cutTemplate(img, this.width, this.height, box, step);
  }

  /** Cuánto se busca alrededor de donde se espera, según qué tan rápido va. */
  private radius(vx: number, vy: number): number {
    const { ry } = this;
    return Math.max(8, Math.min(ry * 0.9, Math.hypot(vx, vy) * 0.8 + ry * 0.22));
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
