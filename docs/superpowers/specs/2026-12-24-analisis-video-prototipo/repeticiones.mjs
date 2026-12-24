// De la posición del disco a repeticiones y medidas. Puro.
/** Pasa bajas Butterworth de 2.º orden, ida y vuelta: suaviza sin retrasar. */
export function smooth(v, fps, hz = 5) {
  const n = v.length; if (n < 8) return [...v]; const c = Math.min(hz, fps * 0.22);
  const k = Math.tan((Math.PI * c) / fps), q = Math.SQRT2, d = 1 + q * k + k * k, b0 = (k * k) / d, a1 = (2 * (k * k - 1)) / d, a2 = (1 - q * k + k * k) / d;
  const pad = Math.min(n - 1, Math.round(fps)); const ext = [...Array.from({ length: pad }, (_, i) => 2 * v[0] - v[pad - i]), ...v, ...Array.from({ length: pad }, (_, i) => 2 * v[n - 1] - v[n - 2 - i])];
  const run = (x) => { const y = new Array(x.length); let x1 = x[0], x2 = x[0], y1 = x[0], y2 = x[0]; for (let i = 0; i < x.length; i++) { const o = b0 * (x[i] + 2 * x1 + x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = o; y[i] = o; } return y; };
  return run(run(ext).reverse()).reverse().slice(pad, pad + n);
}
/** Puntos donde cambia de sentido con al menos `min` cm de recorrido. */
function turns(h, min) {
  const out = []; let hi = 0, lo = 0, dir = 0;
  for (let i = 1; i < h.length; i++) {
    if (h[i] > h[hi]) hi = i; if (h[i] < h[lo]) lo = i;
    if (dir >= 0 && h[hi] - h[i] >= min) { out.push({ i: hi, top: true }); dir = -1; lo = i; hi = i; }
    else if (dir <= 0 && h[i] - h[lo] >= min) { out.push({ i: lo, top: false }); dir = 1; hi = i; lo = i; }
  }
  if (dir > 0) out.push({ i: hi, top: true }); else if (dir < 0) out.push({ i: lo, top: false });
  return out;
}
const STILL = 4; // cm/s: menos que esto es estar quieto
export function analyze(path, fps, cmPerPx) {
  const h = smooth(path.map((p) => -p.y * cmPerPx), fps), x = smooth(path.map((p) => p.x * cmPerPx), fps);
  const v = h.map((_, i) => ((h[Math.min(h.length - 1, i + 1)] - h[Math.max(0, i - 1)]) * fps) / (Math.min(h.length - 1, i + 1) - Math.max(0, i - 1)));
  const s = [...h].sort((a, b) => a - b), span = s[Math.floor(s.length * 0.98)] - s[Math.floor(s.length * 0.02)];
  const t = turns(h, Math.max(8, span * 0.4)); const reps = [];
  for (let k = 0; k + 1 < t.length; k++) {
    if (t[k].top || !t[k + 1].top) continue; // la subida: de abajo a arriba
    let a = t[k].i, b = t[k + 1].i; const low = a, high = b;
    // Empieza la última vez que estuvo quieto abajo; un temblor antes de jalar no cuenta.
    let top0 = a; for (let i = a; i <= b; i++) if (v[i] > v[top0]) top0 = i;
    for (let i = a; i < top0; i++) if (v[i] < STILL && h[i] - h[low] < (h[high] - h[low]) * 0.06) a = i + 1;
    // Termina al frenarse ya casi arriba: mecerse de pie no es parte de la subida.
    for (let i = a; i < b; i++) if (h[i] - h[low] > (h[high] - h[low]) * 0.93 && v[i] < STILL) { b = i; break; }
    while (b > a && v[b] < STILL) b--;
    const up = h[b] - h[a], secs = (b - a) / fps; let pk = a; for (let i = a; i <= b; i++) if (v[i] > v[pk]) pk = i;
    let from = low; while (from > 0 && Math.abs(v[from - 1]) < STILL) from--; // pausa abajo
    // Punto de atasco: el valle de velocidad entre dos picos.
    let first = a; while (first < b && v[first + 1] >= v[first]) first++; let dip = first; for (let i = first; i <= b; i++) { if (v[i] < v[dip]) dip = i; if (v[i] > v[dip] * 1.12 && i > dip + 1) break; }
    const again = Math.max(...v.slice(dip, b + 1)); const part = (h[dip] - h[low]) / (h[high] - h[low]); const stick = part > 0.08 && part < 0.92 && v[dip] < v[first] * 0.85 && again > v[dip] * 1.12 && dip > first ? Math.round(((h[dip] - h[low]) / (h[high] - h[low])) * 100) : null;
    const prev = t[k - 1]?.top ? t[k - 1].i : null; let d0 = prev; if (d0 !== null) while (d0 < low && v[d0] > -STILL) d0++;
    const xs = x.slice(prev ?? low, high + 1);
    reps.push({ low, high, end: b, rom: h[high] - h[low], mean: up / secs / 100, peak: v[pk] / 100, up: secs, down: d0 === null ? null : (low - d0) / fps, pause: (a - from) / fps, stick, drift: Math.max(...xs) - Math.min(...xs) });
  }
  return { h, x, v, reps };
}
