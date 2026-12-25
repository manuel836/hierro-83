/**
 * Reconoce el cuerpo en un cuadro con RTMPose, dentro del teléfono. Corre en el trabajador.
 * Origen y licencia del modelo: public/pose/NOTICE.
 */
import { type CompiledModel, loadAndCompile, loadLiteRt, Tensor } from '@litertjs/core';
import { POINTS } from './person';

/** Recorte que pide el modelo. */
export const INPUT = { width: 192, height: 256 };
/** Va con la versión del paquete: el teléfono guarda estos archivos para siempre. */
export const LITERT_PATH = '/pose/litert-2.6.0/';
const MODEL_PATH = '/pose/rtmpose-s-halpe26-v1.tflite';
/** Si el servidor no dice cuánto pesa, para el avance. */
const MODEL_BYTES = 11_450_856;
/** Segundos sin que llegue nada antes de seguir sin el modelo. */
const STALLED_S = 25;

/** Colores como los vio el modelo al entrenarse. */
const MEAN = [123.675, 116.28, 103.53];
const SPREAD = [58.395, 57.12, 57.375];
/** El modelo contesta en medios pixeles. */
const BINS = 2;

/** Baja el archivo completo; llama a `onProgress` con cada pedazo. */
async function download(path: string, onProgress: (done: number) => void, signal: AbortSignal): Promise<Uint8Array> {
  const response = await fetch(path, { signal });
  if (!response.ok || !response.body) throw new Error(`${path}: ${response.status}`);
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
    onProgress(Math.min(1, size / MODEL_BYTES));
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.length;
  }
  return all;
}

/** Lugar del valor más alto entre `from` y `from + size`, afinado con sus vecinos. */
function peak(values: ArrayLike<number>, from: number, size: number): { at: number; top: number } {
  let best = from;
  for (let i = from + 1; i < from + size; i++) if (values[i] > values[best]) best = i;
  const top = values[best];
  if (best === from || best === from + size - 1) return { at: best - from, top };
  const before = values[best - 1];
  const after = values[best + 1];
  const bend = before - 2 * top + after;
  return { at: best - from + (bend < 0 ? (0.5 * (before - after)) / bend : 0), top };
}

/** LiteRT solo se puede cargar una vez; si falla, se vuelve a intentar. */
let engine: Promise<unknown> | null = null;
function start(): Promise<unknown> {
  const quiet = () => {};
  const scope = self as unknown as { Module?: object };
  scope.Module = { locateFile: (file: string) => LITERT_PATH + file, print: quiet, printErr: quiet };
  return loadLiteRt(LITERT_PATH).catch((error: unknown) => {
    engine = null;
    throw error;
  });
}

export class PoseModel {
  private readonly input = new Float32Array(INPUT.width * INPUT.height * 3);

  private constructor(private readonly model: CompiledModel) {}

  /** Con la red trabada se rinde, para no detener el análisis de la barra. */
  static async load(onProgress: (done: number) => void): Promise<PoseModel> {
    const control = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stalled = new Promise<never>((_, reject) => {
      control.signal.addEventListener('abort', () => reject(new Error('la descarga no avanza')));
    });
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(() => control.abort(), STALLED_S * 1000);
    };
    const news = (done: number) => {
      wait();
      onProgress(done);
    };
    wait();
    try {
      engine ??= start();
      const files = Promise.all([download(MODEL_PATH, news, control.signal), engine]);
      const [weights] = await Promise.race([files, stalled]);
      return new PoseModel(await loadAndCompile(weights, { accelerator: 'wasm' }));
    } finally {
      clearTimeout(timer);
    }
  }

  /** x, y y confianza de cada punto; x y y, en pixeles del recorte. */
  async read(rgba: ArrayLike<number>): Promise<Float32Array> {
    const { input } = this;
    for (let from = 0, to = 0; to < input.length; from += 4, to += 3) {
      input[to] = (rgba[from] - MEAN[0]) / SPREAD[0];
      input[to + 1] = (rgba[from + 1] - MEAN[1]) / SPREAD[1];
      input[to + 2] = (rgba[from + 2] - MEAN[2]) / SPREAD[2];
    }
    const image = new Tensor(input, [1, INPUT.height, INPUT.width, 3]);
    const outputs = await this.model.run(image);
    const values = await Promise.all(outputs.map((output) => output.data()));
    image.delete();
    outputs.forEach((output) => output.delete());
    // Primero lo ancho y luego lo alto, que tiene más divisiones.
    const [across, down] = values.sort((a, b) => a.length - b.length);
    const wide = INPUT.width * BINS;
    const tall = INPUT.height * BINS;
    const points = new Float32Array(POINTS * 3);
    for (let i = 0; i < POINTS; i++) {
      const x = peak(across as Float32Array, i * wide, wide);
      const y = peak(down as Float32Array, i * tall, tall);
      points.set([x.at / BINS, y.at / BINS, Math.min(x.top, y.top)], i * 3);
    }
    return points;
  }
}
