import { toImage, zoomTo, type Mark, type Size, type View } from '../../lib/technique/view';

/** Trazo claro sobre sombra oscura, con los tokens: se ve sobre cualquier fondo. */
function ringColors(): { light: string; dark: string } {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string) => style.getPropertyValue(name).trim();
  return style.colorScheme === 'dark'
    ? { light: read('--color-text'), dark: read('--color-bg') }
    : { light: read('--color-surface'), dark: read('--color-text') };
}

interface Drawing {
  bitmap: ImageBitmap;
  image: Size;
  /** La imagen completa en el lienzo. */
  full: View;
  mark: Mark | null;
  /** Ancho del anillo sobre su alto. */
  ratio: number;
  zoomed: boolean;
  ringRadius: number;
}

export function drawDisc(canvas: HTMLCanvasElement, drawing: Drawing) {
  const { bitmap, image, full, mark, ratio, zoomed, ringRadius } = drawing;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const dpr = window.devicePixelRatio || 1;
  const width = Math.round(full.width * dpr);
  const height = Math.round(full.height * dpr);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, full.width, full.height);
  const view = zoomed && mark ? zoomTo(full, mark.cx, mark.cy, mark.ry, ringRadius) : full;
  ctx.drawImage(bitmap, view.x, view.y, image.width * view.scale, image.height * view.scale);
  if (!mark) return;

  // Dónde cae el centro en el lienzo.
  const origin = toImage(view, 0, 0);
  const x = (mark.cx - origin.x) * view.scale;
  const y = (mark.cy - origin.y) * view.scale;
  const ry = mark.ry * view.scale;
  const arm = Math.min(8, ry / 2);
  const path = new Path2D();
  path.ellipse(x, y, ry * ratio, ry, 0, 0, Math.PI * 2);
  path.moveTo(x - arm, y);
  path.lineTo(x + arm, y);
  path.moveTo(x, y - arm);
  path.lineTo(x, y + arm);
  const { light, dark } = ringColors();
  for (const [color, lineWidth] of [[dark, 5], [light, 2]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.stroke(path);
  }
}
