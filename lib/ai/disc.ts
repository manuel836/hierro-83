/**
 * Hallar el disco en una imagen a partir de un toque, cuando la app no lo distingue. Puro.
 * Medido con 17 escenas reales: 16 bien; la que falla es un disco cortado por la orilla.
 */
import type { Box } from '../technique/types';

/** En inglés: así se entrenó para dar cajas. Las coordenadas van de 0 a 1000. */
export const discPrompt = (x: number, y: number): string =>
  `This is a frame of a barbell lift. The person tapped a weight plate at point [y, x] = [${Math.round(y * 1000)}, ${Math.round(x * 1000)}] (normalized 0-1000). Find the outer rim of that plate: the largest plate of the stack the tap falls on, at that end of the barbell. Ignore the plates at the other end of the bar and those stored on racks or the floor. If the image border cuts the plate, estimate the full circle: values may be below 0 or above 1000.
Answer only JSON: {"box_2d":[ymin,xmin,ymax,xmax]}, normalized to 0-1000, tight to the outer rim, without the bar sleeve. If there is no plate there: {"box_2d":null}`;

/** Ancho entre alto y medio alto contra el lado largo que puede tener un disco. */
const RATIO = [0.1, 1.15] as const;
const TALL = [0.015, 0.3] as const;

/** El anillo en pixeles de una imagen de `width` × `height`; null si no lo halló o no tiene sentido. */
export function readDisc(text: string, width: number, height: number, tap: { x: number; y: number }): Box | null {
  let box: unknown;
  try {
    box = (JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')) as { box_2d?: unknown } | null)?.box_2d;
  } catch {
    return null;
  }
  if (!Array.isArray(box) || box.length !== 4 || !box.every((one) => typeof one === 'number' && Number.isFinite(one))) return null;
  const [top, left, bottom, right] = box as number[];
  const rx = ((right - left) / 2000) * width;
  const ry = ((bottom - top) / 2000) * height;
  const cx = ((left + right) / 2000) * width;
  const cy = ((top + bottom) / 2000) * height;
  if (!(rx > 0 && ry > 0) || rx / ry < RATIO[0] || rx / ry > RATIO[1]) return null;
  const share = ry / Math.max(width, height);
  if (share < TALL[0] || share > TALL[1]) return null;
  // Lo tocado tiene que caer dentro: si no, halló el otro disco.
  const inside = ((tap.x * width - cx) / rx) ** 2 + ((tap.y * height - cy) / ry) ** 2;
  return inside <= 1.2 ? { cx, cy, rx: Math.min(rx, ry * 1.06), ry } : null;
}
