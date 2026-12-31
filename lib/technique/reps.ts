/** De la posición del disco a repeticiones y medidas. Puro. */
import type { Analysis, Lift, Rep, Spot } from './types';

/** cm/s: menos que esto es estar quieto. */
const STILL = 4;
/** Segundos sin ver el disco a partir de los que una medida es dudosa. */
const HIDDEN_S = 0.35;
/** Segundos quieto arriba que separan el final de la subida de lo que venga después. */
const SETTLED_S = 0.4;
/** Centímetros que deben faltar, como poco, para llamar corta a una repetición. */
const SHORT_CM = 2;
/** Parte del recorrido que falta para decir que no llegó arriba. */
const FAILED_PART = 0.25;
/** Segundos quieto abajo, al final del video, para decir que ya no subió. */
const GAVE_UP_S = 0.7;
/** Menos movimiento de cámara que esto es ruido de la medida. */
const CAMERA_CM = 0.6;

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

/** Las muestras a ritmo fijo, sin las perdidas y ya sin el movimiento de la cámara. */
function resample(path: Spot[], steady: boolean): { fps: number; start: number; x: number[]; y: number[] } {
  const gaps = path.slice(1).map((s, i) => s.t - path[i].t).filter((gap) => gap > 0).sort((a, b) => a - b);
  const fps = gaps.length ? Math.max(24, Math.min(60, 1 / gaps[Math.floor(gaps.length / 2)])) : 30;
  const seen = path
    .filter((s) => !s.lost)
    .map((s) => (steady ? s : { ...s, x: s.x - (s.camX ?? 0), y: s.y - (s.camY ?? 0) }));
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

/** Cuánto va y viene una serie, sin contar los extremos raros. */
function spread(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length * 0.98)] - sorted[Math.floor(sorted.length * 0.02)];
}

/** Con un número par, el menor de los dos de en medio: sacar la barra del rack la sube de más. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)];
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

interface Ascent {
  rise: number;
  end: number;
  /** Altura a la que se quedó arriba. */
  top: number;
}

/**
 * La subida que va del punto bajo `low` al alto `high`. `high` es lo más alto antes de volver a
 * bajar, y puede venir después de la repetición: al guardar la barra se sube unos centímetros.
 * `usual` es la altura a la que terminan las demás; decide cuando no está claro.
 * `racks`: el ejercicio termina guardando la barra arriba; el peso muerto no.
 */
function ascent(
  h: number[],
  v: number[],
  fps: number,
  { low, high, usual, racks }: { low: number; high: number; usual: number | null; racks: boolean },
): Ascent {
  const full = h[high] - h[low];
  const fastest = highest(v, low, high);
  let end = high;
  let top = h[high];
  for (let i = fastest; i < high; i++) {
    if (v[i] >= STILL || h[high] - h[i] >= Math.max(6, full * 0.12)) continue;
    let calm = i;
    while (calm < high && Math.abs(v[calm + 1]) < STILL) calm++;
    const stop = h[highest(h, i, calm)];
    // Frenarse casi arriba y terminar de subir es una repetición difícil, no el final.
    const settled =
      usual === null
        ? racks && (calm - i) / fps >= SETTLED_S
        : Math.abs(stop - usual) <= Math.abs(h[high] - usual) + Math.max(1, full * 0.04);
    if (settled) {
      end = i;
      top = stop;
      break;
    }
    i = calm;
  }
  // Empieza la última vez que estuvo quieto abajo; un temblor antes de jalar no cuenta.
  let rise = low;
  for (let i = low; i < fastest; i++) {
    if (v[i] < STILL && h[i] - h[low] < (top - h[low]) * 0.06) rise = i + 1;
  }
  while (end > rise && v[end] < STILL) end--;
  return { rise, end, top };
}

/** Dónde empieza de verdad la bajada: la última vez que estuvo quieto cerca de arriba. */
function descentStart(h: number[], v: number[], top: number, bottom: number): number {
  const level = h[bottom] + (h[top] - h[bottom]) * 0.85;
  for (let i = bottom; i > top; i--) if (h[i] >= level && v[i] > -STILL) return i;
  return top;
}

/** Punto de atasco: el valle de velocidad entre dos picos, en porcentaje de la subida. */
function sticking(h: number[], v: number[], low: number, range: number, rise: number, end: number): number | null {
  let first = rise;
  while (first < end && v[first + 1] >= v[first]) first++;
  let dip = first;
  for (let i = first; i <= end; i++) {
    if (v[i] < v[dip]) dip = i;
    if (v[i] > v[dip] * 1.12 && i > dip + 1) break;
  }
  const again = v[highest(v, dip, end)];
  const part = (h[dip] - h[low]) / range;
  const stuck = part > 0.08 && part < 0.92 && v[dip] < v[first] * 0.85 && again > v[dip] * 1.12 && dip > first;
  return stuck ? Math.round(part * 100) : null;
}

/** Ratos en que no se vio el disco, cuando son largos como para perder un cambio de sentido. */
function blanks(path: Spot[]): { from: number; to: number }[] {
  const seen = path.filter((spot) => !spot.lost);
  return seen.slice(1).flatMap((spot, i) =>
    spot.t - seen[i].t > HIDDEN_S ? [{ from: seen[i].t, to: spot.t }] : [],
  );
}

export function analyze(path: Spot[], cmPerPx: number, lift: Lift, lostAt: number | null): Analysis {
  const moved = path.filter((s) => !s.lost);
  const cameraCm =
    Math.max(spread(moved.map((s) => s.camX ?? 0)), spread(moved.map((s) => s.camY ?? 0))) * cmPerPx;
  const steady = cameraCm < CAMERA_CM;
  const { fps, start, x, y } = resample(path, steady);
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
    missed: false,
    cameraCm: steady ? 0 : cameraCm,
  };
  if (h.length < 8) return analysis;

  const found = turns(h, Math.max(8, spread(h) * 0.4));
  const time = (i: number) => start + i / fps;
  const deadlift = lift === 'deadlift';
  const gaps = blanks(path);
  const last = h.length - 1;
  // Las subidas: de un punto bajo al alto que sigue.
  let pairs = found.flatMap((turn, k) => (!turn.top && found[k + 1]?.top ? [k] : []));
  const height = (k: number) => h[found[k + 1].i] - h[found[k].i];
  // Subir la barra desde el piso o de unos ganchos bajos antes de empezar no es una repetición.
  if (!deadlift && !found[pairs[0] - 1]?.top && pairs.length > 1) {
    const usual = median(pairs.slice(1).map(height));
    if (height(pairs[0]) > usual * 1.25) pairs = pairs.slice(1);
  }
  const firstLook = pairs.map(
    (k) => ascent(h, v, fps, { low: found[k].i, high: found[k + 1].i, usual: null, racks: !deadlift }).top,
  );

  pairs.forEach((k, n) => {
    const low = found[k].i;
    const high = found[k + 1].i;
    const before = found[k - 1]?.top ? found[k - 1].i : null;
    // En sentadilla y banca, de donde bajó también dice a qué altura se termina.
    const others = firstLook.filter((_, i) => i !== n);
    if (!deadlift && before !== null && others.length < 2) others.push(h[descentStart(h, v, before, low)]);
    const usual = others.length ? median(others) : null;
    const { rise, end, top } = ascent(h, v, fps, { low, high, usual, racks: !deadlift });
    if (end <= rise) return;
    const range = top - h[low];

    let still = low;
    while (still > 0 && Math.abs(v[still - 1]) < STILL) still--;

    let begin = rise;
    let downS: number | null = null;
    const bottom = found[k + 2]?.i;
    if (deadlift) {
      if (bottom !== undefined) {
        const from = descentStart(h, v, high, bottom);
        // Lo que descansa en el piso no es parte de la bajada.
        let to = bottom;
        while (to > from && Math.abs(v[to - 1]) < STILL) to--;
        downS = (to - from) / fps;
      }
    } else if (before !== null) {
      begin = descentStart(h, v, before, low);
      // Hasta quedarse quieto abajo: la pausa se cuenta aparte. Si el video empieza ya bajando, no se sabe.
      downS = before <= 2 && v[before] < -2 * STILL ? null : Math.max(0, still - begin) / fps;
    } else {
      begin = low;
    }

    const cutEnd = high >= last - 1 && v[last] > 2 * STILL;
    const cutStart = before === null && low <= 2 && v[low] > 2 * STILL;
    const covered = gaps.some((gap) => gap.to > time(begin) && gap.from < time(end));
    const doubt = covered || (cutEnd && lostAt !== null) ? 'hidden' : cutEnd || cutStart ? 'cut' : null;
    // En peso muerto, desde que despega: acomodar la barra en el piso no es desvío.
    const across = side.slice(deadlift ? rise : begin, end + 1);
    const upS = (end - rise) / fps;
    const rep: Rep = {
      start: time(begin),
      low: time(low),
      rise: time(rise),
      end: time(end),
      rangeCm: range,
      speed: (h[end] - h[rise]) / upS / 100,
      peakSpeed: v[highest(v, rise, end)] / 100,
      upS,
      downS,
      pauseS: deadlift && n === 0 ? null : (rise - still) / fps,
      stickPct: sticking(h, v, low, range, rise, end),
      driftCm: Math.max(...across) - Math.min(...across),
      doubt,
      failed:
        doubt === null && usual !== null && usual - top > (usual - h[low]) * FAILED_PART && bottom !== undefined,
    };
    analysis.reps.push(rep);
  });

  // Bajó, se quedó abajo y el video siguió: un intento que no subió.
  const final = found[found.length - 1];
  const usualRange = analysis.reps.length ? median(analysis.reps.map((rep) => rep.rangeCm)) : 0;
  const usualLow = pairs.length ? median(pairs.map((k) => h[found[k].i])) : 0;
  let quiet = last;
  while (quiet > 0 && Math.abs(v[quiet - 1]) < STILL) quiet--;
  analysis.missed =
    !deadlift && lostAt === null && usualRange > 0 && !analysis.reps[analysis.reps.length - 1].failed &&
    final !== undefined && !final.top &&
    // Tan abajo como las demás: el rack queda más arriba que el pecho, y el piso, mucho más abajo.
    h[final.i] < usualLow + usualRange * 0.15 && h[final.i] > usualLow - usualRange * 0.3 &&
    h[last] - h[final.i] < 5 && last - quiet > fps * GAVE_UP_S;
  return analysis;
}

/** Repeticiones que sí se terminaron. */
export const completed = (a: Analysis) => a.reps.filter((rep) => !rep.failed).length;

/**
 * Lo que puede variar el recorrido sin decir nada: en los cortos, el 5 % es menos que el error. En peso
 * muerto, el doble: solo se ve una punta de la barra, que sube o baja si se ladea, y el piso y el bloqueo
 * ya fijan el recorrido.
 */
const slack = (lift: Lift, cm: number) => Math.max(SHORT_CM, cm * (lift === 'deadlift' ? 0.1 : 0.05));

/**
 * Contra cuál se comparan las demás. En peso muerto el recorrido lo fijan el piso y el bloqueo: una
 * más larga que ninguna otra confirma es error de la medida, y contra ella todas saldrían cortas.
 */
function longest(lift: Lift, ranges: number[]): number {
  const down = [...ranges].sort((x, y) => y - x);
  const confirmed = (cm: number, i: number) => down[i + 1] >= cm - slack(lift, cm);
  return (lift === 'deadlift' ? down.find(confirmed) : undefined) ?? down[0] ?? 0;
}

/** La serie de un vistazo: la mejor, las que se quedaron cortas y cuánto se frenó la última. */
export function overview(a: Analysis): {
  bestCm: number;
  fastest: number;
  short: number[];
  /** Más largas de lo que puede ser: su medida falló. */
  long: number[];
  lossPct: number | null;
} {
  // Una medida dudosa o un intento fallido no sirven de referencia ni se juzgan.
  const sure = a.reps.filter((rep) => !rep.doubt && !rep.failed);
  const usable = sure.length ? sure : a.reps;
  const bestCm = longest(a.lift, usable.map((rep) => rep.rangeCm));
  const enough = bestCm - slack(a.lift, bestCm);
  const fastest = Math.max(0, ...usable.map((rep) => rep.speed));
  const which = (test: (rep: Rep) => boolean) =>
    a.reps.flatMap((rep, i) => (sure.includes(rep) && test(rep) ? [i] : []));
  const short = which((rep) => rep.rangeCm < enough);
  const long = which((rep) => rep.rangeCm > bestCm);
  // La última que sí subió; si su medida es dudosa, no se compara.
  const last = a.reps.filter((rep) => !rep.failed).at(-1);
  const lossPct = sure.length > 1 && last && !last.doubt && fastest > 0 ? (1 - last.speed / fastest) * 100 : null;
  return { bestCm, fastest, short, long, lossPct };
}
