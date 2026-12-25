/**
 * La copia en el teléfono de lo que se puede empezar sin señal (GET /api/sessions/ready): la
 * siguiente rutina o día, con lo que se hizo la última vez.
 */
import { getWithCopy, hasCopy } from '../offline/copy';
import type { Draft, Ready } from './contract';
import type { PreviousSet, SessionDetail } from './store';
import { getWorkbook } from './workbook';

const KEY = 'h83-listos';
const ACCOUNT = 'h83-cuenta';
const FRESH_MS = 10 * 60_000;
/** Lo que enseñan Hoy y Entreno: sin ello no hay desde dónde empezar. */
const SCREENS = ['/api/today', '/api/programs', '/api/templates'];

interface Kept {
  /** Cuándo se pidió. */
  at: number;
  ready: Ready;
}

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function kept(): Kept | null {
  try {
    const value = JSON.parse(stored(KEY) ?? 'null') as Kept | null;
    return Array.isArray(value?.ready?.drafts) ? value : null;
  } catch {
    return null;
  }
}

function keep(value: Kept): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(value));
  } catch {
    // Es una copia: con el teléfono lleno, se vuelve a pedir con señal.
  }
}

export function readReady(): Ready | null {
  return kept()?.ready ?? null;
}

let asking: Promise<void> | null = null;
let again = false;

/** Como mucho cada 10 minutos, salvo `force`. Nunca lanza. */
export function refreshReady(force = false): Promise<void> {
  const before = kept();
  if (!force && before && Date.now() - before.at < FRESH_MS) return Promise.resolve();
  // Lo que ya va en camino no sabe lo que acaba de cambiar: se pide otra vez al llegar.
  if (asking && force) again = true;
  asking ??= (async () => {
    do {
      again = false;
      await ask();
    } while (again);
  })().finally(() => (asking = null));
  return asking;
}

const renewScreens = (paths: string[]) =>
  Promise.all(paths.map((path) => getWithCopy(path).catch(() => null)));

/** Un entreno acaba de subir: lo que sigue ya es otra cosa. */
export async function renewOffline(): Promise<void> {
  await Promise.all([refreshReady(true), renewScreens(SCREENS)]);
}

/** Al abrir la app: lo que se puede empezar y las dos pantallas, aunque no se visiten. */
export async function prepareOffline(): Promise<void> {
  const before = kept()?.at;
  await refreshReady();
  const renewed = kept()?.at !== before;
  // Si cambió de pantalla antes de que llegaran, las que falten se piden otra vez.
  await renewScreens(SCREENS.filter((path) => renewed || !hasCopy(path)));
}

/** ¿Ya se podría empezar ese día del programa sin señal? */
export const hasDay = (dayId: string): boolean =>
  Boolean(readReady()?.drafts.some((draft) => draft.programDayId === dayId));

async function ask(): Promise<void> {
  const owner = stored(ACCOUNT);
  const book = getWorkbook();
  const uploaded = book.closed().filter(({ id }) => !book.get(id));
  try {
    const response = await fetch('/api/sessions/ready', { signal: AbortSignal.timeout(15_000) });
    if (!response.ok) return;
    const { ready } = (await response.json()) as { ready?: Ready };
    // Si salió de la cuenta mientras llegaba, no es de quien está ahora.
    if (ready && Array.isArray(ready.drafts) && stored(ACCOUNT) === owner) {
      keep({ at: Date.now(), ready });
      // Si ofrece un día que ya sabía terminado, se reabrió.
      const offered = new Set(ready.drafts.map(({ programDayId }) => programDayId));
      book.forgetClosed(
        uploaded.filter(({ dayId }) => dayId && offered.has(dayId)).map(({ id }) => id),
      );
    }
  } catch {
    // Sin señal se queda la copia que había.
  }
}

/**
 * Al terminar un entreno, sus series efectivas pasan a ser las «anteriores». Una descarga no,
 * como en el servidor: ahí se pidió hacer menos.
 */
export function rememberSets(session: SessionDetail): void {
  const copy = kept();
  if (!copy || session.status === 'abandoned') return;
  const done = new Map<string, PreviousSet[]>();
  for (const set of [...session.sets].sort((a, b) => a.set_index - b.set_index)) {
    if (set.is_warmup) continue;
    const list = done.get(set.exercise_id) ?? [];
    list.push({
      weightKg: set.weight_kg,
      reps: set.reps,
      rir: set.rir ?? null,
      side: set.side,
      setType: set.set_type ?? 'normal',
    });
    done.set(set.exercise_id, list);
  }
  const previous = { ...copy.ready.previous };
  for (const [exerciseId, list] of done) {
    const deload = session.exercises
      .find((row) => row.exercise_id === exerciseId)
      ?.planned_sets?.some((set) => set.deload);
    if (!deload || !previous[exerciseId]) previous[exerciseId] = list;
  }
  keep({ ...copy, ready: { ...copy.ready, previous } });
}

/** El entreno como lo devolvería el servidor recién creado. */
export function localSession(draft: Draft, ready: Ready, id: string, now: Date): SessionDetail {
  const previous: SessionDetail['previous'] = {};
  const lastSets: SessionDetail['lastSets'] = {};
  for (const { exercise_id } of draft.exercises) {
    const list = ready.previous[exercise_id];
    if (!list?.length) continue;
    previous[exercise_id] = list;
    const { weightKg, reps, rir } = list[list.length - 1];
    lastSets[exercise_id] = { weightKg, reps, rir };
  }
  return {
    id,
    client_id: id,
    // Lo pone el servidor; el teléfono no lo sabe.
    user_id: '',
    template_id: draft.templateId,
    program_day_id: draft.programDayId,
    started_at: now.toISOString(),
    ended_at: null,
    status: 'active',
    notes: '',
    survey_pre: {},
    survey_post: {},
    sets: [],
    template: draft.templateId
      ? { id: draft.templateId, user_id: '', folder: '', name: draft.title, exercises: draft.exercises }
      : null,
    exercises: draft.exercises,
    previous,
    lastSets,
    coachNote: ready.coachNote,
    programDayTitle: draft.programDayId ? draft.title : null,
  };
}
