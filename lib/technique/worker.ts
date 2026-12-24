/** Trabajador: hace lo pesado sin trabar la pantalla. */
import type { Answer, Ask } from './messages';
import type { Progress, RunResult } from './types';
import { loadFonts, TechniqueVideo, VideoProblem } from './video';

let video: TechniqueVideo | null = null;
let turn: Promise<void> = Promise.resolve();

const send = (answer: Answer, transfer: Transferable[] = []) =>
  self.postMessage(answer, { transfer });

const describe = (error: unknown) =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error);

async function reply(ask: Ask): Promise<void> {
  if (ask.kind === 'open') {
    video?.close();
    video = await TechniqueVideo.open(ask.file);
    send({ id: ask.id, kind: 'done', value: video.info });
    return;
  }
  if (!video) throw new VideoProblem('failed', 'video sin abrir');
  if (ask.kind === 'run') {
    await run(video, ask);
  } else if (ask.kind === 'still') {
    const still = await video.still(ask.t);
    send({ id: ask.id, kind: 'done', value: still }, [still.bitmap, still.gray.buffer]);
  } else {
    const bitmap = await video.frame(ask.t);
    send({ id: ask.id, kind: 'done', value: bitmap }, [bitmap]);
  }
}

async function run(source: TechniqueVideo, ask: Extract<Ask, { kind: 'run' }>): Promise<void> {
  let told = 0;
  const tell = (stage: Progress['stage']) => (done: number) => {
    // Un aviso cada décima de segundo: la barra se ve fluida y no se satura.
    if (performance.now() - told < 100) return;
    told = performance.now();
    send({ id: ask.id, kind: 'progress', progress: { stage, done: Math.min(1, done) } });
  };
  const began = performance.now();
  const measured = await source.measure(ask.options, tell('track'));
  const result: RunResult = {
    analysis: measured.analysis,
    video: null,
    videoWidth: 0,
    videoHeight: 0,
    videoError: null,
    ms: { track: performance.now() - began, render: 0 },
  };
  if (measured.analysis.reps.length > 0) {
    send({ id: ask.id, kind: 'measured', result });
    const half = performance.now();
    try {
      const fonts = await loadFonts(ask.fonts);
      const made = await source.render(ask.options, measured, ask.look, fonts, tell('render'));
      Object.assign(result, { video: made.video, videoWidth: made.width, videoHeight: made.height });
    } catch (error) {
      // Las medidas valen aunque el video no se pueda armar.
      result.videoError = describe(error);
    }
    result.ms.render = performance.now() - half;
  }
  send({ id: ask.id, kind: 'done', value: result });
}

self.onmessage = ({ data }: MessageEvent<Ask>) => {
  turn = turn.then(async () => {
    try {
      await reply(data);
    } catch (error) {
      const { codec, width, height } = video?.info ?? {};
      const about = codec ? ` · ${codec} ${width}×${height}` : '';
      send({
        id: data.id,
        kind: 'problem',
        code: error instanceof VideoProblem ? error.code : 'failed',
        detail: `${data.kind} · ${describe(error)}${about}`,
      });
    }
  });
};
