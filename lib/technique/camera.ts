/**
 * Cuánto se ha movido la cámara, siguiendo pedazos del fondo. Con el teléfono en la mano, la
 * barra parece subir y bajar lo que en realidad se movió quien graba. Puro.
 */
import type { Box } from './types';

/** Medio lado de cada pedazo y separación de sus muestras, en pixeles. */
const HALF = 20;
const STEP = 2;
const SAMPLES = (HALF / STEP) * 2 + 1;
/** Se reparte el cuadro en zonas y se toma el mejor pedazo de cada una; luego se completa. */
const ZONES = 5;
const WANTED = 16;
/**
 * Cuánto se evita a cada lado del disco, en radios. Con un video vertical y el disco cerca, lo primero
 * no deja nada: se acepta mirar más cerca, y lo que se mueva con la persona se descarta después.
 */
const AWAY = [2.2, 1.6, 1.1];
/** Pedazos con los que ya no hace falta acercarse. */
const PLENTY = 10;
/** Pedazos que deben moverse juntos para creer que son el fondo. */
const ENOUGH = 4;
/** Pixeles que puede fallar cada uno. */
const TOGETHER = 2.5;
/** Parte del video en que debe verse un pedazo para contar: el disco y la gente lo tapan a ratos. */
const OFTEN = 0.6;
/** Qué tan separados deben estar para notar un giro, en pixeles. */
const WIDE = 45;
const MOST_TURN = 0.2;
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

/** Movimiento de la cámara: giro y tamaño (`a`, `b`) y corrimiento. */
interface Motion {
  a: number;
  b: number;
  tx: number;
  ty: number;
}
const NONE: Motion = { a: 1, b: 0, tx: 0, ty: 0 };

/** Un pedazo: dónde estaba al principio (x, y) y dónde se ve ahora (u, v). */
interface Pair {
  i: number;
  x: number;
  y: number;
  u: number;
  v: number;
}

/** Cuánto se aparta un pedazo de lo que diría ese movimiento. */
const off = ({ a, b, tx, ty }: Motion, { x, y, u, v }: Pair) => Math.hypot(a * x - b * y + tx - u, b * x + a * y + ty - v);

/** El movimiento que mejor explica a esos pedazos. Si están juntos no se nota el giro: solo se corre. */
function fit(pairs: Pair[]): Motion {
  const mean = (value: (pair: Pair) => number) => pairs.reduce((sum, pair) => sum + value(pair), 0) / pairs.length;
  const [mx, my, mu, mv] = [mean((p) => p.x), mean((p) => p.y), mean((p) => p.u), mean((p) => p.v)];
  let own = 0;
  let along = 0;
  let across = 0;
  for (const { x, y, u, v } of pairs) {
    own += (x - mx) ** 2 + (y - my) ** 2;
    along += (x - mx) * (u - mu) + (y - my) * (v - mv);
    across += (x - mx) * (v - mv) - (y - my) * (u - mu);
  }
  const wide = own / pairs.length > WIDE ** 2;
  const [a, b] = wide ? [along / own, across / own] : [1, 0];
  return { a, b, tx: mu - (a * mx - b * my), ty: mv - (b * mx + a * my) };
}

/** El movimiento en que coincide la mayoría; null si no hay suficientes de acuerdo. */
function consensus(pairs: Pair[]): Motion | null {
  if (pairs.length < ENOUGH) return null;
  let best: Pair[] = [];
  let error = Infinity;
  for (let i = 0; i < pairs.length; i++) {
    for (let j = i + 1; j < pairs.length; j++) {
      const motion = fit([pairs[i], pairs[j]]);
      // Nadie gira ni acerca tanto el teléfono entre el inicio y el final.
      if (Math.abs(motion.b) > MOST_TURN || Math.abs(motion.a - 1) > MOST_TURN) continue;
      const agree = pairs.filter((pair) => off(motion, pair) < TOGETHER);
      const sum = agree.reduce((all, pair) => all + off(motion, pair), 0) / agree.length;
      if (agree.length > best.length || (agree.length === best.length && sum < error)) [best, error] = [agree, sum];
    }
  }
  if (best.length < Math.max(ENOUGH, pairs.length * 0.5)) return null;
  // Uno a medio tapar jala un poco a los demás: se ajusta otra vez con los que mejor coinciden.
  let motion = fit(best);
  for (const limit of [TOGETHER / 2, TOGETHER / 4]) {
    const closest = best.filter((pair) => off(motion, pair) < limit);
    if (closest.length < Math.max(ENOUGH, best.length * 0.6)) break;
    motion = fit(closest);
  }
  return motion;
}

/** Si un pedazo sube y baja con el disco: es la persona, no el fondo. */
function follows(path: (Point | null)[], disc: number[]): boolean {
  const seen = path.flatMap((spot, i) => (spot ? [[spot.y, disc[i]]] : []));
  const mean = (k: number) => seen.reduce((sum, pair) => sum + pair[k], 0) / seen.length;
  const [my, md] = [mean(0), mean(1)];
  let cross = 0;
  let own = 0;
  let bar = 0;
  for (const [y, d] of seen) {
    cross += (y - my) * (d - md);
    own += (y - my) ** 2;
    bar += (d - md) ** 2;
  }
  // La cámara de quien sigue el movimiento va al revés: el fondo sube cuando la barra baja.
  return own > 0 && bar > 0 && cross / bar > 0.1 && cross / Math.sqrt(own * bar) > 0.6;
}

export class Steady {
  private patches: Patch[] = [];
  /** Corrimiento de cada pedazo en cada cuadro; null si no se vio. */
  private readonly seen: (Point | null)[][] = [];
  private readonly width: number;
  private readonly height: number;

  constructor(img: Uint8Array, width: number, height: number, { cx, ry }: Box) {
    this.width = width;
    this.height = height;
    for (const away of AWAY) {
      this.patches = this.choose(img, cx, ry * away);
      if (this.patches.length >= PLENTY) break;
    }
  }

  /** Los pedazos con más contraste, repartidos, a más de `away` del disco. */
  private choose(img: Uint8Array, cx: number, away: number): Patch[] {
    const { width, height } = this;
    const margin = HALF + REACH * 2;
    const found: { x: number; y: number; texture: number }[] = [];
    for (let y = margin; y < height - margin; y += HALF) {
      for (let x = margin; x < width - margin; x += HALF) {
        // Cerca del disco van la barra y la persona, que sí se mueven.
        if (Math.abs(x - cx) < away) continue;
        found.push({ x, y, texture: this.texture(img, x, y) });
      }
    }
    found.sort((a, b) => b.texture - a.texture);
    const zone = Math.max(width, height) / ZONES;
    const taken = new Set<string>();
    const patches: Patch[] = [];
    // Solo por textura se irían todos a la persona, que suele ser lo que más contrasta.
    for (const byZone of [true, false]) {
      for (const spot of found) {
        if (spot.texture < 4 || patches.length >= WANTED) break;
        const key = `${Math.floor(spot.x / zone)},${Math.floor(spot.y / zone)}`;
        const near = patches.some((p) => Math.hypot(p.x - spot.x, p.y - spot.y) < HALF * 2.5);
        if (near || (byZone && taken.has(key))) continue;
        taken.add(key);
        patches.push(this.cut(img, spot.x, spot.y));
      }
    }
    return patches;
  }

  /** Un cuadro más. */
  add(img: Uint8Array): void {
    const before = this.seen[this.seen.length - 1];
    const known = before?.filter((spot) => spot !== null) ?? [];
    const usual = known.length ? { x: median(known.map((p) => p.x)), y: median(known.map((p) => p.y)) } : STILL;
    this.seen.push(this.patches.map((patch, i) => this.locate(img, patch, before?.[i] ?? usual)));
  }

  /**
   * Cuánto se corrió el fondo en el lugar del disco, en cada cuadro, o null si no hay fondo que
   * seguir. `disc`: dónde está el disco en cada cuadro. Quien sostiene el teléfono también lo gira y
   * lo acerca, así que cada pedazo se corre distinto: se busca el movimiento que explica a la mayoría.
   * Lo que sube y baja con la barra es la persona o el disco del otro lado, y no cuenta.
   */
  shifts(disc: Point[]): Point[] | null {
    const frames = this.seen.length;
    const heights = disc.map((spot) => spot.y);
    const often = this.patches.flatMap((_, i) => {
      const path = this.seen.map((spots) => spots[i]);
      if (path.filter((spot) => spot !== null).length < frames * OFTEN) return [];
      return follows(path, heights) ? [] : [i];
    });
    if (often.length < ENOUGH) return null;
    // Primero, quiénes van con el fondo casi siempre: alguien que pasa se mueve por su cuenta.
    const agrees = new Int32Array(this.patches.length);
    const present = new Int32Array(this.patches.length);
    for (const spots of this.seen) {
      const pairs = this.pairs(spots, often);
      const found = consensus(pairs);
      for (const pair of pairs) {
        present[pair.i]++;
        if (found && off(found, pair) < TOGETHER) agrees[pair.i]++;
      }
    }
    const still = often.filter((i) => agrees[i] >= present[i] * 0.7);
    if (still.length < ENOUGH) return null;
    let last: Motion = NONE;
    let explained = 0;
    const out = this.seen.map((spots, k) => {
      const found = consensus(this.pairs(spots, still));
      if (found) {
        last = found;
        explained++;
      }
      // El lugar que tendría el disco si la cámara no se hubiera movido.
      const x = disc[k].x - last.tx;
      const y = disc[k].y - last.ty;
      const size = last.a * last.a + last.b * last.b;
      return {
        x: disc[k].x - (last.a * x + last.b * y) / size,
        y: disc[k].y - (last.a * y - last.b * x) / size,
      };
    });
    return explained >= frames * 0.8 ? out : null;
  }

  /** Dónde estaba y dónde está cada pedazo que se vio en un cuadro. */
  private pairs(spots: (Point | null)[], which: number[]): Pair[] {
    return which.flatMap((i) => {
      const spot = spots[i];
      const { x, y } = this.patches[i];
      return spot ? [{ i, x, y, u: x + spot.x, v: y + spot.y }] : [];
    });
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
