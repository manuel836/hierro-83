/**
 * Reconoce el cuerpo en un cuadro con RTMPose, dentro del teléfono. Corre en el trabajador.
 * Origen y licencia del modelo: public/pose/NOTICE.
 */
import { type CompiledModel, loadAndCompile, loadLiteRt, supportsFeature, Tensor } from '@litertjs/core';
import { POINTS } from './person';

/** Recorte que pide el modelo. */
export const INPUT = { width: 192, height: 256 };
/** Va con la versión del paquete: el teléfono guarda estos archivos para siempre. */
export const LITERT_PATH = '/pose/litert-2.6.0/';
const MODEL_PATH = '/pose/rtmpose-s-halpe26-v1.tflite';
/** Lo que pesan juntos el modelo y su programa, para el avance. */
const ALL_BYTES = 22_700_000;
/** Segundos sin que llegue nada antes de seguir sin el modelo. */
const STALLED_S = 25;

/** Cada cuánto se avisa de la descarga. Si todo carga antes, ya estaba en el teléfono y no se avisa. */
const BEAT_MS = 400;

/** No se pudo bajar: con internet sí funcionaría. */
export class NotDownloaded extends Error {}

/** Colores como los vio el modelo al entrenarse. */
const MEAN = [123.675, 116.28, 103.53];
const SPREAD = [58.395, 57.12, 57.375];
/** El modelo contesta en medios pixeles. */
const BINS = 2;

/** Baja el archivo completo; llama a `onBytes` con cada pedazo. */
async function download(path: string, onBytes: (bytes: number) => void, signal: AbortSignal): Promise<Uint8Array> {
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
    onBytes(value.length);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.length;
  }
  return all;
}

/**
 * Baja todo a la vez. Si deja de llegar, se rinde para no detener el análisis de la barra.
 * Mientras tanto avisa cada tanto, aunque no llegue nada: la pantalla creería que se trabó.
 */
async function downloadAll(paths: string[], onProgress: (done: number) => void): Promise<Uint8Array[]> {
  const control = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let bytes = 0;
  const news = (more: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => control.abort(), STALLED_S * 1000);
    bytes += more;
  };
  news(0);
  const beat = setInterval(() => onProgress(Math.min(1, bytes / ALL_BYTES)), BEAT_MS);
  try {
    return await Promise.all(paths.map((path) => download(path, news, control.signal)));
  } catch (error) {
    control.abort();
    throw new NotDownloaded(String(error));
  } finally {
    clearTimeout(timer);
    clearInterval(beat);
  }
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
/** Con su programa ya bajado: así no espera a la red, que dejaría trabado al trabajador. */
function start(program: string, wasm: Uint8Array): Promise<unknown> {
  const quiet = () => {};
  const scope = self as unknown as { Module?: object };
  const loaded = new Promise((resolve, reject) => {
    scope.Module = {
      print: quiet,
      printErr: quiet,
      locateFile: (file: string) => LITERT_PATH + file,
      instantiateWasm(imports: WebAssembly.Imports, ready: (instance: WebAssembly.Instance) => void) {
        // LiteRT no se entera de un error aquí: se rechaza por fuera.
        WebAssembly.instantiate(wasm as BufferSource, imports).then(({ instance }) => ready(instance), reject);
        return {};
      },
    };
    loadLiteRt(`${program}.js`).then(resolve, reject);
  });
  return loaded.catch((error: unknown) => {
    engine = null;
    throw error;
  });
}

export class PoseModel {
  private readonly input = new Float32Array(INPUT.width * INPUT.height * 3);

  private constructor(private readonly model: CompiledModel) {}

  /** Rechaza con `NotDownloaded` si faltó internet. */
  static async load(onProgress: (done: number) => void): Promise<PoseModel> {
    // Safari no tiene SIMD relajado: usa el otro programa.
    const kind = (await supportsFeature('relaxedSimd')) ? '' : 'compat_';
    const program = `${LITERT_PATH}litert_wasm_${kind}internal`;
    // El .js lo vuelve a pedir LiteRT, y ya sale de lo guardado.
    const files = engine ? [MODEL_PATH] : [MODEL_PATH, `${program}.wasm`, `${program}.js`];
    const [weights, wasm] = await downloadAll(files, onProgress);
    engine ??= start(program, wasm);
    await engine;
    return new PoseModel(await loadAndCompile(weights, { accelerator: 'wasm' }));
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
    let outputs: Tensor[] = [];
    let values: ArrayLike<number>[];
    try {
      outputs = await this.model.run(image);
      values = await Promise.all(outputs.map((output) => output.data() as Promise<Float32Array>));
    } finally {
      // Su memoria no se libera sola.
      [image, ...outputs].forEach((tensor) => tensor.delete());
    }
    // Primero lo ancho y luego lo alto, que tiene más divisiones.
    const [across, down] = values.sort((a, b) => a.length - b.length);
    const wide = INPUT.width * BINS;
    const tall = INPUT.height * BINS;
    const points = new Float32Array(POINTS * 3);
    for (let i = 0; i < POINTS; i++) {
      const x = peak(across, i * wide, wide);
      const y = peak(down, i * tall, tall);
      points.set([x.at / BINS, y.at / BINS, Math.min(x.top, y.top)], i * 3);
    }
    return points;
  }
}
