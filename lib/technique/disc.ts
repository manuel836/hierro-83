/** Proponer el círculo del disco a partir de un toque. Puro. */
import type { Box } from './types';

const RAYS = 64;
const COS = Float64Array.from({ length: RAYS }, (_, i) => Math.cos((2 * Math.PI * i) / RAYS));
const SIN = Float64Array.from({ length: RAYS }, (_, i) => Math.sin((2 * Math.PI * i) / RAYS));
/** Tamaños que tiene un disco en un video de cuerpo entero, contra el lado largo. */
const SMALLEST = 0.045;
const LARGEST = 0.135;
/** Contraste mínimo: con menos, la escena está revuelta y suele señalar otra cosa (9 tomas reales). */
const CLEAR = 26;
/** Un borde muy marcado no compensa a uno que no se ve. */
const CAP = 36;
/** Cambios que se prueban al afinar: centro, ancho, alto y tamaño. */
const MOVES = [
  [1, 0, 0, 0], [-1, 0, 0, 0], [0, 1, 0, 0], [0, -1, 0, 0],
  [0, 0, 1, 0], [0, 0, -1, 0], [0, 0, 0, 1], [0, 0, 0, -1],
  [0, 0, 1, 1], [0, 0, -1, -1],
] as const;

interface Guess extends Box {
  score: number;
}

/** Qué tan claro se ve un borde a lo largo de toda la elipse. */
function edgeScorer(img: Uint8Array, width: number, height: number) {
  const sum = new Float64Array(8);
  const seen = new Int32Array(8);
  const means = new Float64Array(8);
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
      const sector = (k * 8 / RAYS) | 0;
      sum[sector] += Math.min(CAP, Math.abs(img[by * width + bx] - img[ay * width + ax]));
      seen[sector]++;
      inside++;
    }
    if (inside < RAYS * 0.55) return 0;
    let count = 0;
    let total = 0;
    for (let s = 0; s < 8; s++) {
      if (seen[s] < 3) continue;
      means[count] = sum[s] / seen[s];
      total += means[count++];
    }
    // Pesa más la mitad con menos borde: un poste del rack marca un lado, no el contorno.
    const sorted = means.subarray(0, count).sort();
    const half = Math.max(2, count >> 1);
    let weakest = 0;
    for (let s = 0; s < half; s++) weakest += sorted[s];
    return ((0.2 * total) / count + (0.8 * weakest) / half) * (inside < RAYS ? 0.93 : 1);
  };
}

/** El disco que rodea al punto tocado, o null si no se distingue con claridad. */
export function findDisc(img: Uint8Array, width: number, height: number, cx: number, cy: number): Box | null {
  const side = Math.max(width, height);
  const score = edgeScorer(img, width, height);
  const slack = side * 0.04;
  const rough: Guess[] = [];
  for (let ry = SMALLEST * side; ry < LARGEST * side; ry *= 1.09) {
    for (const ratio of [1, 0.9, 0.8, 0.7, 0.6, 0.5]) {
      const step = Math.max(2, ry * 0.1);
      let best: Guess | null = null;
      for (let dy = -slack; dy <= slack; dy += step) {
        for (let dx = -slack; dx <= slack; dx += step) {
          const box = { cx: cx + dx, cy: cy + dy, rx: ry * ratio, ry };
          const value = score(box, Math.max(1.5, ry * 0.05));
          if (value > (best?.score ?? 0)) best = { ...box, score: value };
        }
      }
      if (best) rough.push(best);
    }
  }
  rough.sort((a, b) => b.score - a.score);

  const refine = (start: Guess): Guess => {
    const reach = Math.max(1, start.ry * 0.03);
    let now: Guess = { ...start, score: score(start, reach) };
    for (let step = Math.max(1, start.ry * 0.05); step >= 0.4; step /= 1.7) {
      for (let moved = true, tries = 0; moved && tries < 30; tries++) {
        moved = false;
        for (const [mx, my, mrx, mry] of MOVES) {
          const box = { cx: now.cx + mx * step, cy: now.cy + my * step, rx: now.rx + mrx * step, ry: now.ry + mry * step };
          if (box.rx > box.ry * 1.06 || box.rx < box.ry * 0.47) continue;
          if (box.ry < SMALLEST * side * 0.8 || box.ry > LARGEST * side * 1.1) continue;
          const value = score(box, reach);
          if (value > now.score + 1e-6) {
            now = { ...box, score: value };
            moved = true;
            break;
          }
        }
      }
    }
    return now;
  };
  const fine = rough.slice(0, 12).map(refine);
  const top = Math.max(0, ...fine.map((guess) => guess.score));
  if (top < CLEAR) return null;
  // Entre las casi iguales gana la más grande: el disco también tiene aros por dentro.
  const chosen = fine.filter((guess) => guess.score >= top * 0.96).sort((a, b) => b.ry - a.ry)[0];
  return { cx: chosen.cx, cy: chosen.cy, rx: chosen.rx, ry: chosen.ry };
}
