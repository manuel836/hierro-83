/** De la posición del disco a repeticiones y medidas. Puro. */
import type { Analysis, Lift, Rep, Spot } from './types';

/** cm/s: menos que esto es estar quieto. */
const STILL = 4;
/** Segundos sin ver el disco a partir de los que una medida es dudosa. */
const HIDDEN_S = 0.25;

/** Pasa bajas Butterworth de 2.º orden, ida y vuelta: suaviza sin retrasar. */
export function smooth(values: number[], fps: number, hz = 5): number[] {
  const n = values.length;
  if (n < 8) return [...values];
  const cut = Math.min(hz, fps * 0.22);
  const k = Math.tan((Math.PI * cut) / fps);
  const d = 1 + Math.SQRT2 * k + k * k;
  const b0 = (k * k) / d;
  const a1 = (2 * (k * k - 1)) / d;
  const a2 = (1 - Math.SQRT2 * k + k * k) / d;
  const pass = (input: number[]) => {
    let x1 = input[0], x2 = input[0], y1 = input[0], y2 = input[0];
    return input.map((x) => {
      const y = b0 * (x + 2 * x1 + x2) - a1 * y1 - a2 * y2;
      x2 = x1;
      x1 = x;
      y2 = y1;
      y1 = y;
      return y;
    });
  };
  // Las puntas se prolongan en espejo para que el filtro no las jale.
  const pad = Math.min(n - 1, Math.round(fps));
  const head = Array.from({ length: pad }, (_, i) => 2 * values[0] - values[pad - i]);
  const tail = Array.from({ length: pad }, (_, i) => 2 * values[n - 1] - values[n - 2 - i]);
  const back = pass(pass([...head, ...values, ...tail]).reverse()).reverse();
  return back.slice(pad, pad + n);
}

interface Turn {
  i: number;
  top: boolean;
}

/** Puntos donde cambia de sentido con al menos `min` cm de recorrido. */
function turns(h: number[], min: number): Turn[] {
  const out: Turn[] = [];
  let hi = 0, lo = 0, direction = 0;
  for (let i = 1; i < h.length; i++) {
    if (h[i] > h[hi]) hi = i;
    if (h[i] < h[lo]) lo = i;
    if (direction >= 0 && h[hi] - h[i] >= min) {
      out.push({ i: hi, top: true });
      direction = -1;
      lo = hi = i;
    } else if (direction <= 0 && h[i] - h[lo] >= min) {
      out.push({ i: lo, top: false });
      direction = 1;
      hi = lo = i;
    }
  }
  if (direction > 0) out.push({ i: hi, top: true });
  else if (direction < 0) out.push({ i: lo, top: false });
  return out;
}

/** Las muestras a ritmo fijo, sin las perdidas; el video del teléfono no siempre lo lleva. */
function resample(path: Spot[]): { fps: number; start: number; x: number[]; y: number[] } {
  const gaps = path.slice(1).map((s, i) => s.t - path[i].t).filter((gap) => gap > 0).sort((a, b) => a - b);
  const fps = gaps.length ? Math.max(24, Math.min(60, 1 / gaps[Math.floor(gaps.length / 2)])) : 30;
  const seen = path.filter((s) => !s.lost);
  const x: number[] = [];
  const y: number[] = [];
  if (!seen.length) return { fps, start: 0, x, y };
  const start = seen[0].t;
  const count = Math.floor((seen[seen.length - 1].t - start) * fps + 1e-6) + 1;
  for (let i = 0, j = 0; i < count; i++) {
    const t = start + i / fps;
    while (j < seen.length - 2 && seen[j + 1].t < t) j++;
    const a = seen[j];
    const b = seen[Math.min(seen.length - 1, j + 1)];
    const part = b.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 0;
    x.push(a.x + (b.x - a.x) * part);
    y.push(a.y + (b.y - a.y) * part);
  }
  return { fps, start, x, y };
}

/** En cm/s, con la muestra de cada lado. */
function velocity(h: number[], fps: number): number[] {
  return h.map((_, i) => {
    const before = Math.max(0, i - 1);
    const after = Math.min(h.length - 1, i + 1);
    return after > before ? ((h[after] - h[before]) * fps) / (after - before) : 0;
  });
}

/** Índice del valor más alto entre `from` y `to`, incluidos. */
function highest(values: number[], from: number, to: number): number {
  let best = from;
  for (let i = from; i <= to; i++) if (values[i] > values[best]) best = i;
  return best;
}

/** Dónde empieza y termina la subida que va del punto bajo `low` al alto `high`. */
function ascent(h: number[], v: number[], low: number, high: number): { rise: number; end: number } {
  const range = h[high] - h[low];
  // Empieza la última vez que estuvo quieto abajo; un temblor antes de jalar no cuenta.
  let rise = low;
  const fastest = highest(v, low, high);
  for (let i = low; i < fastest; i++) {
    if (v[i] < STILL && h[i] - h[low] < range * 0.06) rise = i + 1;
  }
  // Termina al frenarse ya casi arriba: mecerse de pie no es parte de la subida.
  let end = high;
  for (let i = rise; i < high; i++) {
    if (h[i] - h[low] > range * 0.93 && v[i] < STILL) {
      end = i;
      break;
    }
  }
  while (end > rise && v[end] < STILL) end--;
  return { rise, end };
}

/** Punto de atasco: el valle de velocidad entre dos picos, en porcentaje de la subida. */
function sticking(h: number[], v: number[], low: number, high: number, rise: number, end: number): number | null {
  let first = rise;
  while (first < end && v[first + 1] >= v[first]) first++;
  let dip = first;
  for (let i = first; i <= end; i++) {
    if (v[i] < v[dip]) dip = i;
    if (v[i] > v[dip] * 1.12 && i > dip + 1) break;
  }
  const again = v[highest(v, dip, end)];
  const part = (h[dip] - h[low]) / (h[high] - h[low]);
  const stuck = part > 0.08 && part < 0.92 && v[dip] < v[first] * 0.85 && again > v[dip] * 1.12 && dip > first;
  return stuck ? Math.round(part * 100) : null;
}

/** Primer cuadro desde `top` en que ya va bajando. */
function descentStart(v: number[], top: number, bottom: number): number {
  let i = top;
  while (i < bottom && v[i] > -STILL) i++;
  return i;
}

/** Ratos en que no se vio el disco, cuando son largos como para perder un cambio de sentido. */
function blanks(path: Spot[]): { from: number; to: number }[] {
  const seen = path.filter((spot) => !spot.lost);
  return seen.slice(1).flatMap((spot, i) =>
    spot.t - seen[i].t > HIDDEN_S ? [{ from: seen[i].t, to: spot.t }] : [],
  );
}

export function analyze(path: Spot[], cmPerPx: number, lift: Lift, lostAt: number | null): Analysis {
  const { fps, start, x, y } = resample(path);
  const h = smooth(y.map((value) => -value * cmPerPx), fps);
  const side = smooth(x.map((value) => value * cmPerPx), fps);
  const v = velocity(h, fps);
  const analysis: Analysis = {
    lift,
    fps,
    heightCm: h,
    sideCm: side,
    speed: v.map((value) => value / 100),
    reps: [],
    lostAt,
  };
  if (h.length < 8) return analysis;

  const sorted = [...h].sort((a, b) => a - b);
  const span = sorted[Math.floor(sorted.length * 0.98)] - sorted[Math.floor(sorted.length * 0.02)];
  const found = turns(h, Math.max(8, span * 0.4));
  const time = (i: number) => start + i / fps;
  const deadlift = lift === 'deadlift';
  const gaps = blanks(path);

  for (let k = 0; k + 1 < found.length; k++) {
    if (found[k].top || !found[k + 1].top) continue; // la subida: de abajo a arriba
    const low = found[k].i;
    const high = found[k + 1].i;
    const { rise, end } = ascent(h, v, low, high);
    if (end <= rise) continue;

    let still = low;
    while (still > 0 && Math.abs(v[still - 1]) < STILL) still--;

    const top = found[k - 1]?.top ? found[k - 1].i : null;
    let begin = rise;
    let downS: number | null = null;
    if (deadlift) {
      const bottom = found[k + 2]?.i;
      if (bottom !== undefined) {
        const from = descentStart(v, high, bottom);
        // Lo que descansa en el piso no es parte de la bajada.
        let to = bottom;
        while (to > from && Math.abs(v[to - 1]) < STILL) to--;
        downS = (to - from) / fps;
      }
    } else if (top !== null) {
      begin = descentStart(v, top, low);
      // Hasta quedarse quieto abajo: la pausa se cuenta aparte.
      downS = Math.max(0, still - begin) / fps;
    } else {
      begin = low;
    }

    // En peso muerto, desde que despega: acomodar la barra en el piso no es desvío.
    const across = side.slice(deadlift ? rise : begin, end + 1);
    const upS = (end - rise) / fps;
    const rep: Rep = {
      start: time(begin),
      low: time(low),
      rise: time(rise),
      end: time(end),
      rangeCm: h[high] - h[low],
      speed: (h[end] - h[rise]) / upS / 100,
      peakSpeed: v[highest(v, rise, end)] / 100,
      upS,
      downS,
      pauseS: deadlift && !analysis.reps.length ? null : (rise - still) / fps,
      stickPct: sticking(h, v, low, high, rise, end),
      driftCm: Math.max(...across) - Math.min(...across),
      hidden: gaps.some((gap) => gap.to > time(begin) && gap.from < time(end)),
    };
    analysis.reps.push(rep);
  }
  return analysis;
}

/** La serie de un vistazo: la mejor, las que se quedaron cortas y cuánto se frenó la última. */
export function overview(a: Analysis): {
  bestCm: number;
  fastest: number;
  short: number[];
  lossPct: number | null;
} {
  // Una medida dudosa no sirve de referencia ni se juzga.
  const sure = a.reps.some((rep) => !rep.hidden) ? a.reps.filter((rep) => !rep.hidden) : a.reps;
  const bestCm = Math.max(0, ...sure.map((rep) => rep.rangeCm));
  const fastest = Math.max(0, ...sure.map((rep) => rep.speed));
  const short = a.reps.flatMap((rep, i) => (!rep.hidden && rep.rangeCm < bestCm * 0.95 ? [i] : []));
  const last = a.reps.at(-1);
  const lossPct =
    sure.length > 1 && last && !last.hidden && fastest > 0 ? (1 - last.speed / fastest) * 100 : null;
  return { bestCm, fastest, short, lossPct };
}
