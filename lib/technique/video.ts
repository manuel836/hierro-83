/**
 * Lee el video cuadro por cuadro, sigue el disco y arma el video de regreso.
 * Corre en el trabajador. No guarda cuadros: un video de 4K no cabría en memoria.
 */
import {
  BlobSource,
  BufferTarget,
  CanvasSource,
  EncodedAudioPacketSource,
  type EncodedPacket,
  EncodedPacketSink,
  getFirstEncodableVideoCodec,
  Input,
  type InputAudioTrack,
  type InputVideoTrack,
  MATROSKA,
  MP4,
  Mp4OutputFormat,
  Output,
  Quality,
  QTFF,
  UnsupportedInputFormatError,
  type VideoSample,
  VideoSampleSink,
  WEBM,
} from 'mediabunny';
import { toLocalDate } from '../stats/calendar';
import { advice } from './advice';
import { measureBody } from './body';
import { Steady } from './camera';
import { DiscFinder } from './disc';
import { Drawing, SUMMARY_S } from './draw';
import type { FontFile, Look } from './look';
import type { PoseModel } from './pose';
import { analyze } from './reps';
import { toGray, Tracker, workSize } from './track';
import type {
  Analysis,
  Body,
  BodyProblem,
  Box,
  DiscSearch,
  RunOptions,
  Spot,
  TechniqueErrorCode,
  VideoInfo,
} from './types';
import { spotAt } from './view';
import { Watcher } from './watch';

/** Más cuadros por segundo no mejoran la medida y tardan más. En series largas bastan 30. */
const MAX_FPS = 60;
const LONG_S = 20;
const LONG_FPS = 30;
/** Si una fuente no carga en este tiempo, se usa la del teléfono. */
const FONT_MS = 3000;
/** Segundos sin ver el disco antes de darlo por perdido. */
const MAX_LOST_S = 1;
/** Lado corto del video que se devuelve. */
const OUT_SHORT_SIDE = 720;
const PREVIEW_SIDE = 960;
const STILL_SIDE = 1920;
/** Para hallar el disco: cuadros por segundo y segundos que se miran hacia cada lado. */
const SEARCH_FPS = 10;
const SEARCH_S = 8;
/** Hacia atrás se decodifica por tramos: solo uno queda en memoria. */
const CHUNK_S = 1.5;

export class VideoProblem extends Error {
  constructor(
    readonly code: TechniqueErrorCode,
    detail = '',
  ) {
    super(detail);
  }
}

/** Cuadros por segundo que se leen de un recorte. */
const pace = (from: number, to: number) => (to - from > LONG_S ? LONG_FPS : MAX_FPS);
const even = (value: number) => Math.max(2, Math.round(value / 2) * 2);

function canvas(width: number, height: number, read = false) {
  const surface = new OffscreenCanvas(width, height);
  const ctx = surface.getContext('2d', { alpha: false, willReadFrequently: read });
  if (!ctx) throw new VideoProblem('failed', 'sin lienzo');
  return { surface, ctx };
}

/** Un cuadro en grises, al tamaño de trabajo, y su segundo del video. */
interface Gray {
  t: number;
  gray: Uint8Array;
}

export interface Measured {
  /** Segundo del video donde empieza `path`. */
  from: number;
  /** Hacia atrás de la marca se perdió el disco: lo de antes no se midió. */
  late: boolean;
  /** El disco marcado, centrado donde estaba al empezar. */
  box: Box;
  analysis: Analysis;
  path: Spot[];
  body: Body | null;
  bodyProblem: BodyProblem | null;
}

export class TechniqueVideo {
  /** Lienzos que se reutilizan: Safari tarda en soltar la memoria de cada uno. */
  private readonly surfaces = new Map<string, ReturnType<typeof canvas>>();

  private constructor(
    private readonly input: Input,
    private readonly track: InputVideoTrack,
    /** Segundo del primer cuadro: algunos videos no empiezan en cero. */
    private readonly first: number,
    readonly info: VideoInfo,
  ) {}

  static async open(file: Blob): Promise<TechniqueVideo> {
    const input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM, MATROSKA] });
    let track: InputVideoTrack | null;
    try {
      track = await input.getPrimaryVideoTrack();
    } catch (error) {
      if (error instanceof UnsupportedInputFormatError) throw new VideoProblem('unreadable', file.type);
      throw error;
    }
    if (!track) throw new VideoProblem('no_video', file.type);
    const codec = String(track.codec);
    if (!(await track.canDecode())) throw new VideoProblem('codec', codec);
    const width = await track.getDisplayWidth();
    const height = await track.getDisplayHeight();
    const first = Math.max(0, await track.getFirstTimestamp());
    const work = workSize(width, height);
    // Primero la que pone la cámara; la otra puede ser de cuando se copió.
    const tags = await input.getMetadataTags().catch(() => null);
    const taken = tags?.date ?? tags?.creationTime;
    return new TechniqueVideo(input, track, first, {
      duration: (await track.computeDuration()) - first,
      width,
      height,
      workWidth: work.width,
      workHeight: work.height,
      codec,
      day: taken && !Number.isNaN(taken.getTime()) ? toLocalDate(taken) : null,
    });
  }

  /** El cuadro que se ve en el segundo `t`, a un tamaño cómodo para la pantalla. */
  async frame(t: number, side = PREVIEW_SIDE): Promise<ImageBitmap> {
    const { width, height, duration } = this.info;
    const scale = Math.min(1, side / Math.max(width, height));
    const { surface, ctx } = this.surface(Math.round(width * scale), Math.round(height * scale));
    const at = this.first + Math.max(0, Math.min(t, duration - 0.01));
    const sample = await new VideoSampleSink(this.track).getSample(at);
    if (!sample) throw new VideoProblem('failed', `sin cuadro en ${t.toFixed(2)}`);
    sample.draw(ctx, 0, 0, surface.width, surface.height);
    sample.close();
    return surface.transferToImageBitmap();
  }

  async still(t: number): Promise<{ bitmap: ImageBitmap; gray: Uint8Array }> {
    const bitmap = await this.frame(t, STILL_SIDE);
    const { workWidth, workHeight } = this.info;
    const { ctx } = this.surface(workWidth, workHeight, true);
    ctx.drawImage(bitmap, 0, 0, workWidth, workHeight);
    const { data } = ctx.getImageData(0, 0, workWidth, workHeight);
    return { bitmap, gray: toGray(data, new Uint8Array(workWidth * workHeight)) };
  }

  private surface(width: number, height: number, read = false) {
    const key = `${width}×${height}×${read}`;
    let found = this.surfaces.get(key);
    if (!found) this.surfaces.set(key, (found = canvas(width, height, read)));
    return found;
  }

  /** Cuadros del recorte con su segundo, sin más de los que hacen falta. */
  private async *samples(from: number, to: number, fps: number) {
    const start = this.first + from;
    const step = 1 / fps;
    let due = 0;
    for await (const sample of new VideoSampleSink(this.track).samples(start, this.first + to)) {
      const t = Math.max(0, sample.timestamp - start);
      // Con holgura: el teléfono no graba a ritmo exacto y no hay que tirar cuadros de más.
      if (t < due - step * 0.3) {
        sample.close();
        continue;
      }
      due = Math.max(due + step, t + step * 0.5);
      yield { sample, t };
    }
  }

  private gray(sample: VideoSample): Uint8Array {
    const { workWidth: width, workHeight: height } = this.info;
    const { ctx } = this.surface(width, height, true);
    sample.draw(ctx, 0, 0, width, height);
    return toGray(ctx.getImageData(0, 0, width, height).data, new Uint8Array(width * height));
  }

  /** El mismo cuadro que muestra `still(t)`, en grises y con el segundo en que empieza. */
  private async grayAt(t: number): Promise<Gray> {
    const at = this.first + Math.max(0, Math.min(t, this.info.duration - 0.01));
    const sample = await new VideoSampleSink(this.track).getSample(at);
    if (!sample) throw new VideoProblem('failed', `sin cuadro en ${t.toFixed(2)}`);
    try {
      return { t: sample.timestamp - this.first, gray: this.gray(sample) };
    } finally {
      sample.close();
    }
  }

  private async *grays(from: number, to: number, fps: number): AsyncGenerator<Gray> {
    for await (const { sample } of this.samples(from, to, fps)) {
      let frame: Gray;
      try {
        frame = { t: sample.timestamp - this.first, gray: this.gray(sample) };
      } finally {
        sample.close();
      }
      yield frame;
    }
  }

  /** Los cuadros de antes de `to`, del último al primero. */
  private async *reversed(from: number, to: number, fps: number): AsyncGenerator<Gray> {
    for (let end = to; end > from; end -= CHUNK_S) {
      const start = Math.max(from, end - CHUNK_S);
      const chunk: Gray[] = [];
      for await (const frame of this.grays(start, end, fps)) {
        // El que empezó antes del tramo es del que sigue; al inicio del recorte sí cuenta.
        if (frame.t < end && (start === from || frame.t >= start)) chunk.push(frame);
      }
      while (chunk.length) yield chunk.pop()!;
    }
  }

  /** Le da cuadros a un buscador hasta que ya no le hagan falta. */
  private async gather(first: Gray, x: number, y: number, frames: AsyncIterable<Gray>, left: () => boolean): Promise<DiscFinder> {
    const finder = new DiscFinder(first.gray, this.info.workWidth, this.info.workHeight, x, y);
    for await (const { t, gray } of frames) {
      if (t === first.t) continue;
      if (left() || !finder.add(gray)) break;
    }
    return finder;
  }

  /** El disco que se tocó, mirando hacia adelante y, si ahí no se mueve, hacia atrás. */
  async disc({ from, to, t, x, y }: DiscSearch, left: () => boolean): Promise<Box | null> {
    const marked = await this.grayAt(t);
    let finder = await this.gather(marked, x, y, this.grays(t, Math.min(to, t + SEARCH_S), SEARCH_FPS), left);
    if (!finder.moving && t > from && !left()) {
      const back = this.reversed(Math.max(from, t - SEARCH_S), marked.t, SEARCH_FPS);
      const other = await this.gather(marked, x, y, back, left);
      if (other.moving) finder = other;
    }
    return left() ? null : finder.find();
  }

  /**
   * Sigue el disco desde donde se marcó hacia atrás, hasta el inicio del recorte o hasta perderlo.
   * Los puntos van en orden, con segundos del video; `tracker` queda listo para seguir adelante.
   */
  private async before(from: number, markedAt: number, box: Box, fps: number, onProgress: (t: number) => void) {
    const { workWidth: width, workHeight: height } = this.info;
    const marked = await this.grayAt(markedAt);
    const tracker = new Tracker(marked.gray, width, height, box);
    const known: Spot[] = [{ t: marked.t, x: box.cx, y: box.cy, score: 1 }];
    const back = new Tracker(marked.gray, width, height, box);
    let seen = marked.t;
    for await (const { t, gray } of this.reversed(from, marked.t, fps)) {
      const spot: Spot = { t, ...back.next(gray) };
      known.push(spot);
      if (!spot.lost) seen = t;
      else if (seen - t > MAX_LOST_S) break;
      onProgress(t);
    }
    while (known[known.length - 1].lost) known.pop();
    return { tracker, known: known.reverse() };
  }

  /** Sin `eyes` solo se mide la barra. */
  async measure(
    options: RunOptions,
    onProgress: (done: number) => void,
    eyes: PoseModel | null = null,
  ): Promise<Measured> {
    const { from, to, box, markedAt = from, discCm, lift, athlete, thighs } = options;
    const { workWidth: width, workHeight: height } = this.info;
    const { ctx } = this.surface(width, height, true);
    const gray = new Uint8Array(width * height);
    const fps = pace(from, to);
    const back = Math.max(0, Math.min(markedAt, to) - from);
    const total = to - from + back;
    let tracker: Tracker | null = null;
    /** Lo seguido hacia atrás desde la marca, con segundos desde `start`. */
    let known: Spot[] = [];
    let start = from;
    if (back > 0) {
      const found = await this.before(from, from + back, box, fps, (t) => onProgress((from + back - t) / total));
      tracker = found.tracker;
      // Si antes se perdió, el recorrido empieza donde sí se vio.
      if (found.known[0].t - from > 1 / fps) start = found.known[0].t;
      known = found.known.map((spot) => ({ ...spot, t: Math.max(0, spot.t - start) }));
    }
    const first = known.length ? { ...box, cx: known[0].x, cy: known[0].y } : box;
    const watcher = eyes && new Watcher(eyes, { ...options, box: first }, { width, height });
    const path: Spot[] = [];
    let steady: Steady | null = null;
    let seen = 0;
    let lostAt: number | null = null;
    // La milésima evita que el redondeo traiga el cuadro anterior al primero que se vio.
    for await (const { sample, t } of this.samples(start === from ? from : start + 0.001, to, fps)) {
      sample.draw(ctx, 0, 0, width, height);
      toGray(ctx.getImageData(0, 0, width, height).data, gray);
      steady ??= new Steady(gray, width, height, first);
      steady.add(gray);
      let spot: Spot;
      if (known.length && t <= known[known.length - 1].t + 0.001) spot = spotAt(known, t);
      else if (tracker) spot = { t, ...tracker.next(gray) };
      else {
        tracker = new Tracker(gray, width, height, box);
        spot = { t, x: box.cx, y: box.cy, score: 1 };
      }
      path.push(spot);
      await watcher?.look(sample, path);
      sample.close();
      if (!spot.lost) seen = path.length;
      else if (t - path[seen - 1].t > MAX_LOST_S) {
        lostAt = path[seen - 1].t;
        break;
      }
      onProgress((back + start - from + t) / total);
    }
    steady?.shifts(path)?.forEach((shift, i) => Object.assign(path[i], { camX: shift.x, camY: shift.y }));
    // Las posiciones supuestas del final no se miden ni se dibujan.
    path.length = seen;
    const analysis = analyze(path, discCm / (2 * box.ry), lift, lostAt);
    // Si la cámara no está de lado exacto, el disco se ve angosto y el avance de la barra, corto.
    const facing = Math.max(0.5, Math.min(1, box.rx / box.ry));
    for (const rep of analysis.reps) rep.driftCm /= facing;
    const measured = { from: start, late: start > from, box: first, analysis, path };
    if (!watcher) return { ...measured, body: null, bodyProblem: null };
    const poses = watcher.poses.filter(({ frame }) => frame < seen);
    const { body, problem } = measureBody({ poses, path, analysis, box: first, discCm, athlete, thighs, height });
    return { ...measured, body, bodyProblem: watcher.failed ? 'failed' : problem };
  }

  async render(
    { to, discCm, kg, athlete }: RunOptions,
    { from, box, analysis, path, body }: Measured,
    look: Look,
    fonts: { display: string; body: string },
    onProgress: (done: number) => void,
  ): Promise<{ video: Blob; width: number; height: number }> {
    const { width, height, workWidth } = this.info;
    const scale = Math.min(1, OUT_SHORT_SIDE / Math.min(width, height));
    const { surface, ctx } = canvas(even(width * scale), even(height * scale));
    const size = { width: surface.width, height: surface.height };
    // Peso fijo, unos 0.5 MB por segundo: que se pueda mandar por mensaje.
    const quality = new Quality({ bitrate: analysis.fps > 40 ? 6_000_000 : 4_000_000, bitrateMode: 'variable' });
    const codec = await getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { ...size, quality });
    if (!codec) throw new VideoProblem('unsupported', 'sin codificador');

    const target = new BufferTarget();
    const format = new Mp4OutputFormat();
    const output = new Output({ format, target });
    const picture = new CanvasSource(surface, { codec, quality, keyFrameInterval: 2 });
    output.addVideoTrack(picture);
    const audio = await this.sound(from, format);
    if (audio) output.addAudioTrack(audio.source);
    await output.start();

    const drawing = new Drawing(
      ctx,
      size.width,
      size.height,
      {
        analysis,
        path,
        body,
        tips: advice(analysis, body, athlete, kg).flatMap((tip) => (tip.personal ? [] : tip.title)),
        box,
        kg,
        cmPerPx: discCm / (2 * box.ry),
        scale: size.width / workWidth,
        look,
      },
      fonts,
    );
    const end = path[path.length - 1].t;
    const total = end + SUMMARY_S;
    let finish = 0;
    // Hasta el último cuadro en que se vio el disco: ahí se congela el resumen.
    for await (const { sample, t } of this.samples(from, from + end + 0.001, pace(from, to))) {
      sample.draw(ctx, 0, 0, size.width, size.height);
      const length = sample.duration || 1 / 30;
      sample.close();
      drawing.frame(t);
      await audio?.copy(t);
      await picture.add(t, length);
      finish = t + length;
      onProgress(t / total);
    }
    await audio?.copy(finish);

    const last = await this.frame(from + end, Math.max(size.width, size.height));
    const step = 1 / 30;
    for (let s = 0; s < SUMMARY_S; s += step) {
      ctx.drawImage(last, 0, 0, size.width, size.height);
      drawing.summary(s);
      await picture.add(finish + s, step);
      onProgress((finish + s) / total);
    }
    last.close();
    await output.finalize();
    if (!target.buffer) throw new VideoProblem('failed', 'salida vacía');
    return { video: new Blob([target.buffer], { type: 'video/mp4' }), ...size };
  }

  /** El sonido se copia tal cual. Si no se puede, el video va sin sonido. */
  private async sound(from: number, format: Mp4OutputFormat) {
    try {
      const track: InputAudioTrack | null = await this.input.getPrimaryAudioTrack();
      const codec = track?.codec;
      const decoderConfig = await track?.getDecoderConfig();
      if (!track || !codec || !decoderConfig || !format.getSupportedAudioCodecs().includes(codec)) return null;
      const start = this.first + from;
      const sink = new EncodedPacketSink(track);
      const source = new EncodedAudioPacketSource(codec);
      let next: EncodedPacket | null = (await sink.getPacket(start)) ?? (await sink.getFirstPacket());
      let meta: EncodedAudioChunkMetadata | undefined = { decoderConfig };
      return {
        source,
        /** Copia lo que suena hasta el segundo `t` del recorte. */
        copy: async (t: number) => {
          try {
            while (next && next.timestamp - start < t) {
              const at = next.timestamp - start;
              if (at >= 0) {
                await source.add(next.clone({ timestamp: at }), meta);
                meta = undefined;
              }
              next = await sink.getNextPacket(next);
            }
          } catch {
            // El video vale más que su sonido: se queda con lo copiado hasta aquí.
            next = null;
          }
        },
      };
    } catch {
      return null;
    }
  }

  close(): void {
    this.input.dispose();
  }
}

/** Las fuentes de la app, para que el video se vea igual. Sin ellas, las del teléfono. */
export async function loadFonts(files: FontFile[]): Promise<{ display: string; body: string }> {
  const system = '-apple-system, system-ui, "Segoe UI", Roboto, sans-serif';
  const names = { display: system, body: system };
  if (typeof FontFace === 'undefined' || !('fonts' in self)) return names;
  await Promise.all(
    files.map(async ({ role, url }) => {
      try {
        const face = new FontFace(`hierro-${role}`, `url("${url}")`, { weight: '100 900' });
        const late = new Promise<never>((_, reject) => setTimeout(reject, FONT_MS));
        await Promise.race([face.load(), late]);
        (self as unknown as { fonts: FontFaceSet }).fonts.add(face);
        names[role] = `hierro-${role}, ${system}`;
      } catch {
        // Se queda la del teléfono.
      }
    }),
  );
  return names;
}
