// Seguidor de un disco por correlación normalizada (NCC) con plantilla elíptica. Puro: sirve en el navegador y en Node.
/** Plantilla: píxeles dentro de la elipse, muestreados cada `step`. */
export function template(img, W, H, cx, cy, rx, ry, step) {
  const pts = [], vals = [];
  for (let dy = -Math.ceil(ry); dy <= ry; dy += step) for (let dx = -Math.ceil(rx); dx <= rx; dx += step) {
    if ((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) > 1) continue;
    const x = Math.round(cx + dx), y = Math.round(cy + dy);
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    pts.push(dx, dy); vals.push(img[y * W + x]);
  }
  return normal(Int16Array.from(pts), Float32Array.from(vals));
}
function normal(pts, vals) {
  let m = 0; for (const v of vals) m += v; m /= vals.length;
  for (let i = 0; i < vals.length; i++) vals[i] -= m;
  const part = Uint8Array.from({ length: vals.length }, (_, i) => Math.min(7, Math.floor(((Math.atan2(pts[i * 2 + 1], pts[i * 2]) + Math.PI) / (2 * Math.PI)) * 8)));
  return { pts, vals, part };
}
/** Como `ncc`, pero aguanta que tapen parte del disco: compara cada octavo con la misma luz y se queda con los 5 mejores. */
export function robust(img, W, H, t, cx, cy) {
  const { pts, vals, part } = t; const n = new Float64Array(8), e = new Float64Array(8), q2 = new Float64Array(8), s = new Float64Array(8), q1 = new Float64Array(8), sq = new Float64Array(8), ss = new Float64Array(8);
  for (let i = 0, j = 0; i < vals.length; i++, j += 2) {
    const x = cx + pts[j], y = cy + pts[j + 1]; if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const v = img[y * W + x], q = vals[i], k = part[i]; n[k]++; s[k] += v; ss[k] += v * v; q1[k] += q; q2[k] += q * q; sq[k] += v * q;
  }
  const all = [];
  for (let k = 0; k < 8; k++) { if (n[k] < 8) continue; const a = sq[k] - (s[k] * q1[k]) / n[k], b = ss[k] - (s[k] * s[k]) / n[k], c = q2[k] - (q1[k] * q1[k]) / n[k]; all.push(b < n[k] * 2 || c < n[k] * 2 ? 0 : a / Math.sqrt(b * c)); }
  all.sort((a, b) => b - a); if (all.length < 4) return -1; let m = 0; for (let k = 0; k < 4; k++) m += all[k]; return m / 4;
}
/** Correlación de la plantilla con la imagen en (cx, cy); los puntos fuera del cuadro no cuentan. */
export function ncc(img, W, H, t, cx, cy) {
  const { pts, vals } = t; let n = 0, s = 0, ss = 0, st = 0, tt = 0, ts = 0;
  for (let i = 0, j = 0; i < vals.length; i++, j += 2) {
    const x = cx + pts[j], y = cy + pts[j + 1];
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const v = img[y * W + x], q = vals[i]; n++; s += v; ss += v * v; st += v * q; ts += q; tt += q * q;
  }
  if (n < vals.length * 0.5) return -1;
  const a = st - (s * ts) / n, b = ss - (s * s) / n, c = tt - (ts * ts) / n;
  return b < 1 || c < 1 ? -1 : a / Math.sqrt(b * c);
}
const peak = (l, c, r) => { const d = l - 2 * c + r; return d >= 0 ? 0 : Math.max(-0.5, Math.min(0.5, (0.5 * (l - r)) / d)); };
/** Sigue el disco cuadro por cuadro, sin guardar los anteriores. */
export class Tracker {
  constructor(img, W, H, { cx, cy, rx, ry }) {
    Object.assign(this, { W, H, rx, ry, x: cx, y: cy, vx: 0, vy: 0, lost: 0, n: 0 });
    this.coarse = Math.max(2, Math.round(Math.min(rx, ry) / 10));
    this.T0 = this.T = this.cut(img, cx, cy, 2); this.C0 = this.C = this.cut(img, cx, cy, this.coarse);
  }
  cut(img, x, y, step) { return template(img, this.W, this.H, x, y, this.rx * 1.04, this.ry * 1.04, step); }
  next(img) {
    const { W, H, ry, coarse, T, T0, C, C0 } = this; this.n++;
    const px = Math.round(this.x + this.vx), py = Math.round(this.y + this.vy);
    const R = Math.round(Math.max(8, Math.min(ry * 0.9, Math.hypot(this.vx, this.vy) * 0.8 + ry * 0.22)) * (this.lost ? 1 + this.lost * 0.5 : 1));
    const search = (score) => { let best = [-2, px, py]; for (let dy = -R; dy <= R; dy += coarse) for (let dx = -R; dx <= R; dx += coarse) { const s = score(px + dx, py + dy) - 0.0015 * Math.hypot(dx, dy) / coarse; if (s > best[0]) best = [s, px + dx, py + dy]; } return best; };
    const climb = (score, X, Y) => { let s = score(X, Y); for (let moved = true, k = 0; moved && k < 14; k++) { moved = false; for (const [dx, dy] of NEAR) { const v = score(X + dx, Y + dy); if (v > s) { s = v; X += dx; Y += dy; moved = true; break; } } } return [s, X, Y]; };
    const both = (f, a, b) => (X, Y) => (a === b ? f(img, W, H, b, X, Y) : Math.max(f(img, W, H, a, X, Y), f(img, W, H, b, X, Y) + 0.02));
    const at = both(ncc, T, T0); let [, bx, by] = search(both(ncc, C, C0)); let bs; [bs, bx, by] = climb(at, bx, by); let partial = false;
    if (bs < 0.75) { // Tapado en parte: se busca otra vez, por octavos.
      const parts = both(robust, T, T0); const [, X, Y] = search(parts); const [s, X2, Y2] = climb(parts, X, Y); if (s > 0.7) { bs = s; bx = X2; by = Y2; partial = true; }
    }
    if (bs < 0.45) { this.lost++; return { x: this.x + this.vx, y: this.y + this.vy, score: bs, lost: true }; }
    const fx = partial ? bx : bx + peak(at(bx - 1, by), bs, at(bx + 1, by)), fy = partial ? by : by + peak(at(bx, by - 1), bs, at(bx, by + 1));
    this.vx = 0.5 * this.vx + (0.5 * (fx - this.x)) / (this.lost + 1); this.vy = 0.5 * this.vy + (0.5 * (fy - this.y)) / (this.lost + 1); this.x = fx; this.y = fy; this.lost = 0;
    if (!partial && bs > 0.8 && this.n % 5 === 0) { this.T = this.cut(img, fx, fy, 2); this.C = this.cut(img, fx, fy, coarse); }
    return { x: fx, y: fy, score: bs, ...(partial && { partial }) };
  }
}
const NEAR = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
export function track(frames, count, W, H, box, start = 0) {
  const t = new Tracker(frames(start), W, H, box); const out = [{ i: start, x: box.cx, y: box.cy, score: 1 }];
  for (let i = start + 1; i < count; i++) { out.push({ i, ...t.next(frames(i)) }); if (t.lost > 12) break; }
  return out;
}
