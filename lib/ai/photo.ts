/**
 * Prepara una foto antes de mandarla. La de un ticket la recorta al papel y la parte en bandas,
 * porque uno largo en una sola imagen no se alcanza a leer; la de una etiqueta va entera y con
 * acercamientos; la de una comida, entera. Volver a dibujarla le quita también la ubicación y los demás datos ocultos.
 */

/** Ancho al que se manda cada banda; más no mejora la lectura. */
const BAND_WIDTH = 1000;
/** Bandas de una foto. */
const PHOTO_BANDS = 5;
/** Bandas de todo el ticket y tamaño de cada una en base64: Vercel recibe 4.5 MB. */
export const MAX_BANDS = 10;
export const MAX_BAND_CHARS = 420_000;
/** De más a menos nítida, hasta que la banda quepa. */
const QUALITIES = [0.72, 0.55, 0.4, 0.25];
/** Lo que se repite entre una banda y la siguiente, para no partir un renglón. */
const OVERLAP = 0.12;
const SAMPLE_WIDTH = 160;

/** Brillo que mejor separa el papel de lo demás (método de Otsu). */
function threshold(light: ArrayLike<number>): number {
  const count = new Array<number>(256).fill(0);
  let sum = 0;
  for (let i = 0; i < light.length; i += 1) {
    count[light[i]] += 1;
    sum += light[i];
  }
  let best = 127;
  let spread = -1;
  let below = 0;
  let sumBelow = 0;
  for (let level = 0; level < 256; level += 1) {
    below += count[level];
    sumBelow += level * count[level];
    const above = light.length - below;
    if (below === 0 || above === 0) continue;
    const gap = sumBelow / below - (sum - sumBelow) / above;
    const between = below * above * gap * gap;
    if (between > spread) {
      spread = between;
      best = level;
    }
  }
  return best;
}

/**
 * Entre qué columnas está el papel, de 0 a 1. Si no se distingue bien del fondo
 * devuelve la foto completa: cortar un precio es peor que no recortar.
 */
export function paperColumns(
  light: ArrayLike<number>,
  width: number,
  height: number,
): [left: number, right: number] {
  const limit = threshold(light);
  const bright = Array.from({ length: width }, (_, x) => {
    let n = 0;
    for (let y = 0; y < height; y += 1) if (light[y * width + x] > limit) n += 1;
    return n / height;
  });
  let best: [number, number] = [0, 0];
  let from = -1;
  for (let x = 0; x <= width; x += 1) {
    if (x < width && bright[x] >= 0.4) {
      if (from < 0) from = x;
    } else if (from >= 0) {
      if (x - from > best[1] - best[0]) best = [from, x];
      from = -1;
    }
  }
  const [left, right] = best;
  const share = (right - left) / width;
  if (share < 0.2 || share > 0.92) return [0, 1];
  const mean = (test: (x: number) => boolean) => {
    let sum = 0;
    let n = 0;
    for (let i = 0; i < light.length; i += 1) {
      if (!test(i % width)) continue;
      sum += light[i];
      n += 1;
    }
    return sum / Math.max(1, n);
  };
  const inside = (x: number) => x >= left && x < right;
  if (mean(inside) - mean((x) => !inside(x)) < 35) return [0, 1];
  // Junto al corte hay algo más claro que la orilla: papel en sombra, con sus precios.
  const strip = Math.max(2, Math.round(width * 0.08));
  const between = (from: number, to: number) => mean((x) => x >= from && x < to);
  const shadeLeft = left >= strip && between(left - strip, left) - between(0, strip) > 15;
  const shadeRight =
    width - right >= strip && between(right, right + strip) - between(width - strip, width) > 15;
  if (shadeLeft || shadeRight) return [0, 1];
  // Un margen, por si el papel está chueco.
  return [Math.max(0, left / width - 0.05), Math.min(1, right / width + 0.05)];
}

/** Bandas de arriba a abajo, de 0 a 1, más o menos cuadradas; `most` como mucho. */
export function bandsOf(
  width: number,
  height: number,
  most = PHOTO_BANDS,
): [top: number, bottom: number][] {
  const n = Math.min(most, PHOTO_BANDS, Math.max(1, Math.round(height / width)));
  const step = 1 / n;
  const extra = n > 1 ? (step * OVERLAP) / 2 : 0;
  return Array.from({ length: n }, (_, i) => [
    Math.max(0, i * step - extra),
    Math.min(1, (i + 1) * step + extra),
  ]);
}

function canvasOf(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('no_canvas');
  return { canvas, context };
}

export function jpegOf(canvas: HTMLCanvasElement): string {
  let url = '';
  for (const quality of QUALITIES) {
    url = canvas.toDataURL('image/jpeg', quality);
    if (url.length <= MAX_BAND_CHARS) break;
  }
  return url;
}

/** Abre la foto y la suelta al terminar. Lanza si el teléfono no la puede abrir. */
async function withImage<T>(file: File, use: (image: HTMLImageElement) => T): Promise<T> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    // El navegador la endereza según cómo se tomó.
    await image.decode();
    return use(image);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Lado mayor de cada imagen de una etiqueta. */
export const LABEL_SIDE = 1200;
const PART = 0.58;
/**
 * La foto completa y sus cuatro esquinas, que se enciman: el modelo ve cada imagen con el mismo detalle,
 * sea toda la etiqueta o un pedazo. Con una sola imagen acertaba en la mitad. [x, y, ancho, alto], de 0 a 1.
 */
export const LABEL_PARTS: readonly [x: number, y: number, width: number, height: number][] = [
  [0, 0, 1, 1],
  [0, 0, PART, PART],
  [1 - PART, 0, PART, PART],
  [0, 1 - PART, PART, PART],
  [1 - PART, 1 - PART, PART, PART],
];

/** La foto de una etiqueta, lista para mandar: la primera es la completa. */
export const labelPhotos = (file: File): Promise<string[]> =>
  withImage(file, (image) => {
    const { naturalWidth, naturalHeight } = image;
    return LABEL_PARTS.map(([x, y, w, h]) => {
      const [width, height] = [w * naturalWidth, h * naturalHeight];
      const scale = Math.min(1, LABEL_SIDE / Math.max(width, height));
      const { canvas, context } = canvasOf(width * scale, height * scale);
      context.drawImage(image, x * naturalWidth, y * naturalHeight, width, height, 0, 0, canvas.width, canvas.height);
      return jpegOf(canvas);
    });
  });

/** Lado mayor de la foto de una comida: más grande cuesta lo mismo y no se ve mejor. */
const PLATE_SIDE = 1024;

/** La foto de una comida, entera. */
export const platePhoto = (file: File): Promise<string> =>
  withImage(file, (image) => {
    const { naturalWidth: width, naturalHeight: height } = image;
    const scale = Math.min(1, PLATE_SIDE / Math.max(width, height));
    const { canvas, context } = canvasOf(width * scale, height * scale);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return jpegOf(canvas);
  });

/** Las bandas de una foto, listas para mandar. */
export const ticketBands = (file: File, most = PHOTO_BANDS): Promise<string[]> =>
  withImage(file, (image) => {
    const { naturalWidth: width, naturalHeight: height } = image;

    const small = canvasOf(SAMPLE_WIDTH, (SAMPLE_WIDTH * height) / width);
    const { width: w, height: h } = small.canvas;
    small.context.drawImage(image, 0, 0, w, h);
    const { data } = small.context.getImageData(0, 0, w, h);
    const light = Uint8Array.from({ length: w * h }, (_, i) =>
      Math.round(data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114),
    );
    const [left, right] = paperColumns(light, w, h);
    const cutWidth = (right - left) * width;

    return bandsOf(cutWidth, height, most).map(([top, bottom]) => {
      const cutHeight = (bottom - top) * height;
      const scale = Math.min(1, BAND_WIDTH / cutWidth);
      const { canvas, context } = canvasOf(cutWidth * scale, cutHeight * scale);
      context.drawImage(
        image,
        left * width,
        top * height,
        cutWidth,
        cutHeight,
        0,
        0,
        canvas.width,
        canvas.height,
      );
      return jpegOf(canvas);
    });
  });
