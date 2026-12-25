/** Dibuja el cuerpo sobre el video: pierna, espalda y qué tan abajo llegó. */
import type { Look } from './look';
import type { Body, Dot, Skeleton } from './types';

type Ctx = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
type Joint = Exclude<keyof Skeleton, 't'>;

const BONES: [Joint, Joint][] = [
  ['shoulder', 'hip'],
  ['hip', 'knee'],
  ['knee', 'ankle'],
  ['ankle', 'toe'],
];
/** Con más separación que esto entre dos posturas, no se adivina lo de en medio. */
const GAP_S = 0.6;

/**
 * El cuerpo en el segundo `t`. Cada articulación va entre las dos posturas más cercanas
 * donde se vio: si falta en una sola, la línea no parpadea.
 */
export function skeletonAt(skeleton: Skeleton[], t: number): Skeleton | null {
  const next = skeleton.findIndex((one) => one.t >= t);
  if (next < 0) return null;
  const place = (joint: Joint): Dot | null => {
    let after = next;
    while (after < skeleton.length && !skeleton[after][joint]) after++;
    let before = skeleton[next].t === t ? next : next - 1;
    while (before >= 0 && !skeleton[before][joint]) before--;
    const [a, b] = [skeleton[before], skeleton[after]];
    if (!a || !b || b.t - a.t > GAP_S) return null;
    const [p, q] = [a[joint]!, b[joint]!];
    const part = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
    return { x: p.x + (q.x - p.x) * part, y: p.y + (q.y - p.y) * part };
  };
  return {
    t,
    shoulder: place('shoulder'),
    hip: place('hip'),
    knee: place('knee'),
    ankle: place('ankle'),
    toe: place('toe'),
  };
}

/** Qué tan abajo llegó, como se lee en el video. */
export const DEPTH_WORDS = { good: 'Fondo bien', close: 'Fondo justo', high: 'Le faltó fondo' };

/** `place` lleva un punto de la imagen de trabajo al lienzo. */
export function drawFigure(ctx: Ctx, body: Body, t: number, look: Look, place: (dot: Dot) => Dot): void {
  const now = skeletonAt(body.skeleton, t);
  if (!now) return;
  const stroke = (width: number, color: string, alpha: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    for (const [from, to] of BONES) {
      const [a, b] = [now[from], now[to]];
      if (!a || !b) continue;
      const [p, q] = [place(a), place(b)];
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
    }
    ctx.stroke();
  };
  // Orilla oscura y línea clara: se distingue sobre cualquier fondo.
  stroke(11, look.bg, 0.55);
  stroke(5, look.text, 0.95);
  ctx.globalAlpha = 1;
  for (const joint of ['hip', 'knee', 'ankle'] as const) {
    const dot = now[joint];
    if (!dot) continue;
    const { x, y } = place(dot);
    ctx.fillStyle = look.bg;
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = look.text;
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, 2 * Math.PI);
    ctx.fill();
  }
}
