/** Abrir y usar lo que reconoce el cuerpo: qué pasa con mala red, y cuando falla a medio video. */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Pose } from '../lib/technique/body';
import type { RunOptions, Spot } from '../lib/technique/types';

const litert = vi.hoisted(() => ({
  loadLiteRt: vi.fn(),
  loadAndCompile: vi.fn(),
  supportsFeature: vi.fn(),
  Tensor: vi.fn(),
}));
vi.mock('@litertjs/core', () => litert);

/** Lo que contesta la red: un pedazo y, según el caso, termina o se queda esperando. */
type Network = 'ok' | 'stuck' | 'down' | 404;
let network: (path: string) => Network = () => 'ok';
let asked: string[] = [];

function fakeFetch(path: string, { signal }: { signal: AbortSignal }): Promise<Response> {
  asked.push(path);
  const state = network(path);
  if (state === 'down') return Promise.reject(new TypeError('Failed to fetch'));
  if (state === 404) return Promise.resolve(new Response('no está', { status: 404 }));
  const body = new ReadableStream<Uint8Array>({
    start(control) {
      control.enqueue(new Uint8Array([1, 2, 3]));
      if (state === 'ok') control.close();
      else signal.addEventListener('abort', () => control.error(new Error('abortado')));
    },
  });
  return Promise.resolve(new Response(body));
}

/** Cada prueba empieza sin nada cargado, como un trabajador nuevo. */
async function fresh() {
  vi.resetModules();
  return import('../lib/technique/pose');
}

beforeEach(() => {
  asked = [];
  network = () => 'ok';
  vi.stubGlobal('fetch', fakeFetch);
  vi.stubGlobal('self', {});
  litert.supportsFeature.mockResolvedValue(false);
  litert.loadLiteRt.mockResolvedValue({});
  litert.loadAndCompile.mockResolvedValue({ run: vi.fn() });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('bajar y abrir', () => {
  test.each([
    [false, 'litert_wasm_compat_internal'],
    [true, 'litert_wasm_internal'],
  ])('LiteRT arranca solo cuando su programa ya bajó completo (SIMD relajado: %s)', async (relaxed, name) => {
    litert.supportsFeature.mockResolvedValue(relaxed);
    const { LITERT_PATH, PoseModel } = await fresh();
    litert.loadLiteRt.mockImplementation(async () => {
      // `importScripts` detiene al trabajador: para entonces todo debe estar en el teléfono.
      expect(asked).toContain(`${LITERT_PATH}${name}.js`);
      expect(asked).toContain(`${LITERT_PATH}${name}.wasm`);
      // Y se le da ya bajado: LiteRT, por su cuenta, volvería a pedirlo.
      const instance = {};
      const instantiate = vi.spyOn(WebAssembly, 'instantiate').mockResolvedValue({ instance } as never);
      const { Module } = self as unknown as { Module: { instantiateWasm: (i: object, r: unknown) => object } };
      const ready = await new Promise((resolve) => Module.instantiateWasm({ env: 1 }, resolve));
      expect(ready).toBe(instance);
      expect(instantiate).toHaveBeenCalledWith(new Uint8Array([1, 2, 3]), { env: 1 });
      instantiate.mockRestore();
    });
    await PoseModel.load(() => {});
    expect(litert.loadLiteRt).toHaveBeenCalledWith(`${LITERT_PATH}${name}.js`);
    expect(litert.loadAndCompile).toHaveBeenCalledOnce();
  });

  test.each(['.js', '.wasm', '.tflite'])('si se traba el %s, se rinde a los 25 s sin arrancar nada', async (which) => {
    vi.useFakeTimers();
    network = (path) => (path.endsWith(which) ? 'stuck' : 'ok');
    const { NotDownloaded, PoseModel } = await fresh();
    const result = PoseModel.load(() => {}).catch((error: unknown) => error);
    let settled = false;
    void result.then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(24_000);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await result).toBeInstanceOf(NotDownloaded);
    expect(litert.loadLiteRt).not.toHaveBeenCalled();
  });

  test.each<Network>(['down', 404])('sin red o sin el archivo (%s) dice que no se bajó', async (state) => {
    network = () => state;
    const { NotDownloaded, PoseModel } = await fresh();
    await expect(PoseModel.load(() => {})).rejects.toBeInstanceOf(NotDownloaded);
  });

  test('si el teléfono no puede abrirlo, no es culpa de la descarga', async () => {
    litert.loadAndCompile.mockRejectedValue(new Error('sin memoria'));
    const { NotDownloaded, PoseModel } = await fresh();
    const error = await PoseModel.load(() => {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(NotDownloaded);
  });

  test('un programa que no se puede abrir se dice: LiteRT se quedaría esperando', async () => {
    litert.loadLiteRt.mockImplementation(() => {
      const { Module } = self as unknown as { Module: { instantiateWasm: (i: object, r: () => void) => object } };
      Module.instantiateWasm({}, () => {});
      return new Promise(() => {});
    });
    const { NotDownloaded, PoseModel } = await fresh();
    // [1, 2, 3] no es un programa.
    const error = await PoseModel.load(() => {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(WebAssembly.CompileError);
    expect(error).not.toBeInstanceOf(NotDownloaded);
  });

  test('avisa del avance cada tanto mientras baja, y al terminar de bajar se calla', async () => {
    vi.useFakeTimers();
    network = (path) => (path.endsWith('.tflite') ? 'stuck' : 'ok');
    const { PoseModel } = await fresh();
    const onProgress = vi.fn();
    const result = PoseModel.load(onProgress).catch(() => {});
    await vi.advanceTimersByTimeAsync(2_000);
    expect(onProgress).toHaveBeenCalledTimes(5);
    await vi.advanceTimersByTimeAsync(24_000);
    await result;
    const told = onProgress.mock.calls.length;
    await vi.advanceTimersByTimeAsync(5_000);
    // Desde aquí, si algo se traba, la pantalla lo nota por el silencio.
    expect(onProgress).toHaveBeenCalledTimes(told);
  });

  test('LiteRT que falla al arrancar se puede volver a intentar; ya cargado, no se repite', async () => {
    const { PoseModel } = await fresh();
    litert.loadLiteRt.mockRejectedValueOnce(new Error('no cargó'));
    await expect(PoseModel.load(() => {})).rejects.toThrow('no cargó');
    await PoseModel.load(() => {});
    await PoseModel.load(() => {});
    expect(litert.loadLiteRt).toHaveBeenCalledTimes(2);
    // La última vez solo hacía falta el modelo.
    expect(asked.at(-1)).toMatch(/\.tflite$/);
    expect(asked).toHaveLength(7);
  });

  test('la memoria de cada cuadro se libera aunque el modelo truene', async () => {
    const image = { delete: vi.fn() };
    litert.Tensor.mockImplementation(function () {
      return image;
    });
    const output = { data: vi.fn().mockRejectedValue(new Error('se dañó')), delete: vi.fn() };
    const run = vi.fn().mockResolvedValueOnce([output]).mockRejectedValueOnce(new Error('sin memoria'));
    litert.loadAndCompile.mockResolvedValue({ run });
    const { PoseModel } = await fresh();
    const model = await PoseModel.load(() => {});
    await expect(model.read([])).rejects.toThrow('se dañó');
    expect(output.delete).toHaveBeenCalledOnce();
    await expect(model.read([])).rejects.toThrow('sin memoria');
    expect(image.delete).toHaveBeenCalledTimes(2);
  });
});

describe('durante el video', () => {
  const options = { lift: 'squat', box: { cx: 180, cy: 200, rx: 45, ry: 45 }, discCm: 45 } as RunOptions;
  const sample = { draw: vi.fn() } as never;

  /** Recorre un segundo de video a 30 cuadros, con la barra a esa altura en cada momento. */
  async function watch(read: () => Promise<Float32Array>, y: (t: number) => number) {
    vi.stubGlobal(
      'OffscreenCanvas',
      class {
        getContext = () => ({ clearRect: () => {}, getImageData: () => ({ data: [] }) });
      },
    );
    const { Watcher } = await import('../lib/technique/watch');
    const watcher = new Watcher({ read } as never, options, { width: 360, height: 640 });
    const path: Spot[] = [];
    for (let i = 0; i < 30; i++) {
      path.push({ t: i / 30, x: 180, y: y(i / 30), score: 1 });
      await watcher.look(sample, path);
    }
    return watcher;
  }
  const times = (poses: Pose[]) => poses.map(({ frame }) => frame);

  test('mira 10 veces por segundo con la barra en movimiento y 3 si está quieta', async () => {
    const read = async () => new Float32Array(78);
    expect(times((await watch(read, (t) => 200 + 100 * t)).poses)).toEqual([0, 3, 6, 9, 12, 15, 18, 21, 24, 27]);
    expect(times((await watch(read, () => 200)).poses)).toEqual([0, 10, 20]);
    // Al llegar abajo y cambiar de sentido no deja de mirar: ahí se mide el fondo.
    expect(times((await watch(read, (t) => 260 - 240 * (t - 0.5) ** 2)).poses)).toHaveLength(10);
  });

  test('si el modelo truena a la mitad, conserva lo que llevaba y ya no insiste', async () => {
    let calls = 0;
    const read = vi.fn(async () => {
      if (++calls > 6) throw new Error('sin memoria');
      return new Float32Array(78);
    });
    const watcher = await watch(read, (t) => 200 + 100 * t);
    expect(watcher.failed).toBe(true);
    // Tres lecturas para el primer cuadro y una para cada uno de los tres siguientes.
    expect(times(watcher.poses)).toEqual([0, 3, 6, 9]);
    expect(read).toHaveBeenCalledTimes(7);
  });
});
