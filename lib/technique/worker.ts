/** Trabajador: hace lo pesado sin trabar la pantalla. */
import { LEAST_WIDE } from './body';
import type { Answer, Ask } from './messages';
import { NotDownloaded, PoseModel } from './pose';
import type { BodyProblem, Progress, RunOptions, RunResult } from './types';
import { loadFonts, TechniqueVideo, VideoProblem } from './video';

let video: TechniqueVideo | null = null;
let turn: Promise<void> = Promise.resolve();
/** Se queda abierto entre un análisis y otro: cargarlo tarda. */
let model: PoseModel | null = null;
/** Cada cuánto se avisa de la descarga. Si carga antes, ya estaba en el teléfono y no se avisa. */
const DOWNLOAD_MS = 400;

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

/** Lo que reconoce el cuerpo, si este video lo necesita. Que falte no detiene nada. */
async function getEyes(
  { lift, box, barOnly }: RunOptions,
  tell: (done: number) => void,
): Promise<{ eyes: PoseModel | null; problem: BodyProblem | null }> {
  if (lift === 'bench') return { eyes: null, problem: null };
  if (box.rx / box.ry < LEAST_WIDE) return { eyes: null, problem: 'angle' };
  if (barOnly) return { eyes: null, problem: 'failed' };
  // Aunque no llegue nada, cada tanto se avisa: la pantalla creería que esto se trabó.
  let done = 0;
  const beat = setInterval(() => tell(done), DOWNLOAD_MS);
  try {
    model ??= await PoseModel.load((part) => {
      done = part;
    });
    return { eyes: model, problem: null };
  } catch (error) {
    console.error('No se pudo abrir el modelo del cuerpo', describe(error));
    return { eyes: null, problem: error instanceof NotDownloaded ? 'model' : 'failed' };
  } finally {
    clearInterval(beat);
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
  const { eyes, problem } = await getEyes(ask.options, tell('model'));
  const began = performance.now();
  const measured = await source.measure(ask.options, tell('track'), eyes);
  // Pudo quedar dañado: el siguiente análisis abre otro.
  if (measured.bodyProblem === 'failed') model = null;
  const result: RunResult = {
    analysis: measured.analysis,
    body: measured.body,
    bodyProblem: problem ?? measured.bodyProblem,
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
