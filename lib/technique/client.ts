import { readFonts, readLook } from './look';
import type { Answer, Ask } from './messages';
import type { Box, DiscSearch, Progress, RunOptions, RunResult, TechniqueErrorCode, VideoInfo } from './types';

/** Segundos sin ningún avance antes de rendirse: en algunos teléfonos el codificador se traba. */
const STALLED_S = 20;

export class TechniqueError extends Error {
  constructor(
    readonly code: TechniqueErrorCode,
    /** Para mandar en una captura si algo falla. */
    readonly detail = '',
  ) {
    super(code);
  }
}

interface Waiting {
  resolve: (value: never) => void;
  reject: (error: TechniqueError) => void;
  onAnswer?: (answer: Answer) => void;
}

type Question = Ask extends infer A ? (A extends Ask ? Omit<A, 'id'> : never) : never;

/** Habla con el trabajador que lee, mide y arma el video. */
export class TechniqueClient {
  private worker: Worker | null = null;
  private file: File | null = null;
  private waiting = new Map<number, Waiting>();
  private lastId = 0;
  /** Cuadro que se está pidiendo y el que sigue: si llegan varios, solo importa el último. */
  private busy = false;
  private queued: { t: number; resolve: (bitmap: ImageBitmap | null) => void; reject: (e: unknown) => void } | null = null;

  static supported(): boolean {
    return (
      typeof Worker !== 'undefined' &&
      typeof OffscreenCanvas !== 'undefined' &&
      typeof VideoDecoder !== 'undefined' &&
      typeof VideoEncoder !== 'undefined'
    );
  }

  open(file: File): Promise<VideoInfo> {
    this.close();
    this.file = file;
    this.start();
    return this.send<VideoInfo>({ kind: 'open', file });
  }

  /** Cuadro en el segundo `t` del video; null si ya se pidió otro después. */
  async frame(t: number): Promise<ImageBitmap | null> {
    if (this.busy) {
      this.queued?.resolve(null);
      return new Promise((resolve, reject) => {
        this.queued = { t, resolve, reject };
      });
    }
    this.busy = true;
    try {
      return await this.ask<ImageBitmap>({ kind: 'frame', t });
    } finally {
      this.busy = false;
      const next = this.queued;
      this.queued = null;
      if (next) this.frame(next.t).then(next.resolve, next.reject);
    }
  }

  /** El mismo cuadro a buen tamaño y su versión de trabajo en grises. */
  still(t: number): Promise<{ bitmap: ImageBitmap; gray: Uint8Array }> {
    return this.ask({ kind: 'still', t });
  }

  /** El disco que se tocó; null si no se distingue o si ya se pidió otra cosa. */
  disc(search: DiscSearch): Promise<Box | null> {
    return this.ask({ kind: 'disc', search });
  }

  async run(options: RunOptions, onProgress: (p: Progress) => void): Promise<RunResult> {
    const result = await this.runTwice(options, onProgress);
    // Lo que reconoce el cuerpo pudo quedar dañado: el siguiente análisis empieza con otro trabajador.
    if (result.bodyProblem === 'failed') this.close();
    return result;
  }

  private async runTwice(options: RunOptions, onProgress: (p: Progress) => void): Promise<RunResult> {
    let away = false;
    const watch = () => {
      away ||= document.visibilityState === 'hidden';
    };
    document.addEventListener('visibilitychange', watch);
    let first: RunResult | null = null;
    let problem: unknown = null;
    try {
      first = await this.attempt(options, onProgress, () => away);
      if (!first.videoError || !away) return first;
    } catch (error) {
      if (!away || !(error instanceof TechniqueError) || error.code !== 'failed') throw error;
      problem = error;
    } finally {
      document.removeEventListener('visibilitychange', watch);
    }
    // Al salir de la app el teléfono puede cerrar el lector de video: se empieza de nuevo, una
    // sola vez y ya con la app a la vista.
    this.close();
    await this.returned();
    try {
      return await this.attempt(options, onProgress);
    } catch (error) {
      if (error instanceof TechniqueError && error.code === 'stopped') throw error;
      // Las medidas ya hechas valen más que otro intento.
      if (first) return first;
      throw problem ?? error;
    }
  }

  /** Espera a que la persona vuelva a la app. Se rechaza si mientras tanto se detuvo. */
  private returned(): Promise<void> {
    if (document.visibilityState === 'visible') return Promise.resolve();
    return new Promise((resolve, reject) => {
      const id = ++this.lastId;
      const done = () => {
        if (document.visibilityState !== 'visible') return;
        this.waiting.delete(id);
        document.removeEventListener('visibilitychange', done);
        resolve();
      };
      document.addEventListener('visibilitychange', done);
      this.waiting.set(id, {
        resolve: () => {},
        reject: (error) => {
          document.removeEventListener('visibilitychange', done);
          reject(error);
        },
      });
    });
  }

  /** `left`: si salió de la app en este intento; entonces trabarse no es por el cuerpo. */
  private async attempt(
    options: RunOptions,
    onProgress: (p: Progress) => void,
    left = () => false,
  ): Promise<RunResult> {
    let measured: RunResult | null = null;
    let quiet = 0;
    let giveUp = () => {};
    const stalled = new Promise<RunResult | null>((resolve, reject) => {
      giveUp = () => {
        if (measured) resolve({ ...measured, videoError: 'sin avance al armar el video' });
        else if (options.barOnly || left()) reject(new TechniqueError('failed', 'sin avance al seguir la barra'));
        else resolve(null);
        this.close();
      };
    });
    // Cuenta solo con la app a la vista: en segundo plano el teléfono la pausa.
    const clock = setInterval(() => {
      if (document.visibilityState === 'visible' && ++quiet >= STALLED_S) giveUp();
    }, 1000);
    try {
      const answer = this.ask<RunResult>(
        { kind: 'run', options, look: readLook(), fonts: readFonts() },
        (message) => {
          quiet = 0;
          if (message.kind === 'progress') onProgress(message.progress);
          if (message.kind === 'measured') measured = message.result;
        },
      );
      const result = await Promise.race([answer, stalled]);
      if (result) return result;
    } finally {
      clearInterval(clock);
    }
    // Lo más pesado es reconocer el cuerpo: sin eso, quizá la barra sí se puede medir.
    return this.attempt({ ...options, barOnly: true }, onProgress);
  }

  /** Detiene lo que esté haciendo. El siguiente pedido vuelve a abrir el mismo video. */
  close(): void {
    this.worker?.terminate();
    this.worker = null;
    this.queued?.resolve(null);
    this.queued = null;
    this.fail(new TechniqueError('stopped'));
  }

  private start(): void {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      const waiting = this.waiting.get(data.id);
      if (!waiting) return;
      if (data.kind === 'progress' || data.kind === 'measured') {
        waiting.onAnswer?.(data);
        return;
      }
      this.waiting.delete(data.id);
      if (data.kind === 'done') waiting.resolve(data.value as never);
      else waiting.reject(new TechniqueError(data.code, data.detail));
    };
    worker.onerror = (event) => {
      this.fail(new TechniqueError('failed', `trabajador · ${event.message || 'no cargó'}`));
      if (this.worker === worker) this.close();
    };
    this.worker = worker;
  }

  private async ask<T>(question: Question, onAnswer?: Waiting['onAnswer']): Promise<T> {
    if (!this.worker) {
      if (!this.file) throw new TechniqueError('failed', 'video sin elegir');
      this.start();
      await this.send<VideoInfo>({ kind: 'open', file: this.file });
    }
    return this.send<T>(question, onAnswer);
  }

  private send<T>(question: Question, onAnswer?: Waiting['onAnswer']): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const id = ++this.lastId;
      this.waiting.set(id, { resolve: resolve as Waiting['resolve'], reject, onAnswer });
      this.worker?.postMessage({ ...question, id } as Ask);
    });
  }

  private fail(error: TechniqueError): void {
    const all = [...this.waiting.values()];
    this.waiting.clear();
    all.forEach((waiting) => waiting.reject(error));
  }
}
