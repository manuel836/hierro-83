/**
 * Empezar un entreno: con el servidor si contesta pronto y, si no, con lo guardado en el teléfono.
 */
import { noteAnswer, noteQuiet, quiet } from '../offline/signal';
import type { Ready } from './contract';
import { localSession, readReady } from './ready-copy';
import { getWorkbook, type Workbook } from './workbook';

/** Sin `templateId` ni día: entreno libre. */
export type Choice = { templateId?: string } | { programId: string; dayId: string };

export type StartErrorCode = 'signed-out' | 'failed' | 'finished' | 'no_draft' | 'free_offline';

const MESSAGES: Record<StartErrorCode, string> = {
  'signed-out': 'Tu sesión caducó. Entra otra vez para empezar.',
  failed: 'No se pudo empezar el entreno. Inténtalo de nuevo.',
  finished: 'Ese entreno ya lo terminaste. Lo que sigue aparece en cuanto haya señal.',
  no_draft:
    'Sin señal solo puedes empezar lo que ya está en tu teléfono, y este entreno no está. Abre la app una vez con señal.',
  free_offline:
    'El entreno libre necesita señal para buscar ejercicios. Sin ella puedes empezar una de tus rutinas o tu programa.',
};

export class StartError extends Error {
  constructor(readonly code: StartErrorCode) {
    super(MESSAGES[code]);
    this.name = 'StartError';
  }
}

export interface StartDeps {
  book: Pick<Workbook, 'open' | 'get' | 'begin' | 'load' | 'closed'>;
  fetcher: typeof fetch;
  ready: () => Ready | null;
  newId: () => string;
  now: () => Date;
  /** Cuánto se espera al servidor. */
  patienceMs: number;
}

/** Con el entreno ya en el teléfono, no vale la pena esperar mucho. */
const PATIENCE_MS = 5_000;
const SHORT_MS = 500;
const WITHOUT_DRAFT_MS = 12_000;

export async function startWorkout(
  choice: Choice,
  deps: Partial<StartDeps> = {},
): Promise<{ sessionId: string; alreadyOpen: boolean }> {
  const {
    book = getWorkbook(),
    fetcher = (...request: Parameters<typeof fetch>) => fetch(...request),
    ready = readReady,
    newId = () => crypto.randomUUID(),
    now = () => new Date(),
  } = deps;

  const going = book.open();
  if (going) return { sessionId: going.session.id!, alreadyOpen: true };

  const id = newId();
  const day = 'dayId' in choice ? choice : null;
  if (day && book.closed().some(({ dayId, finished }) => finished && dayId === day.dayId)) {
    throw new StartError('finished');
  }
  const templateId = 'templateId' in choice ? choice.templateId : undefined;
  const copy = ready();
  const draft = copy?.drafts.find((one) =>
    day ? one.programDayId === day.dayId : Boolean(templateId) && one.templateId === templateId,
  );
  const patienceMs =
    deps.patienceMs ?? (!draft ? WITHOUT_DRAFT_MS : quiet() ? SHORT_MS : PATIENCE_MS);
  const beginHere = () => book.begin(localSession(draft!, copy!, id, now()));

  /** Lo que el servidor creó se deja en el teléfono, por si la señal se va enseguida. */
  async function bringDown(): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        book.load(id),
        new Promise((resolve) => (timer = setTimeout(resolve, patienceMs))),
      ]);
    } catch {
      // El entreno ya está creado: se trae al abrirlo.
    } finally {
      clearTimeout(timer);
    }
    if (draft && !book.get(id)) beginHere();
  }

  const signal = AbortSignal.timeout(patienceMs);
  const response = await fetcher(
    day ? `/api/programs/${day.programId}/days/${day.dayId}/start` : '/api/sessions',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(day ? { clientId: id } : { templateId, clientId: id }),
      signal,
    },
  ).catch(() => null);
  if (response) noteAnswer();
  else if (signal.aborted) noteQuiet();

  if (response?.status === 201) {
    await bringDown();
    return { sessionId: id, alreadyOpen: false };
  }
  if (response?.status === 401) throw new StartError('signed-out');
  if (response && response.status >= 400 && response.status < 500) {
    const body = (await response.json().catch(() => null)) as { sessionId?: string } | null;
    if (response.status !== 409 || !body?.sessionId) throw new StartError('failed');
    const alreadyOpen = body.sessionId !== id;
    if (!alreadyOpen) await bringDown();
    return { sessionId: body.sessionId, alreadyOpen };
  }

  if (!day && !templateId) throw new StartError('free_offline');
  if (!draft) throw new StartError('no_draft');
  beginHere();
  return { sessionId: id, alreadyOpen: false };
}
