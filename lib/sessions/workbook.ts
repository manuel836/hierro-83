/**
 * La libreta: el entreno vive primero en el teléfono y se sube después (contract.ts). Se sube lo
 * que falta, no una lista de pasos: repetirlo no duplica nada. Se queda guardado mientras esté en
 * curso o falte subir algo.
 */
import { PhoneBox, type PhoneStorage } from '../offline/box';
import type { SessionFeedback } from '../planner/types';
import type { ExercisePlan, SessionUpload, SetUpload } from './contract';
import type { SessionDetail, SessionStatus, SetRow } from './store';

const BOOK = 'h83-entrenos';
/** Los que se cerraron aquí, también ya subidos: la copia de Hoy o Entreno puede ser de antes. */
const CLOSED = 'h83-cerrados';
const CLOSED_MAX = 20;

export interface PhoneWorkout {
  /** Lo que se ve: lo del servidor más lo hecho aquí. */
  session: SessionDetail;
  /** Falta crearlo arriba. */
  start: boolean;
  /** client_id → updated_at de lo que falta subir. */
  changed: Record<string, string>;
  /** client_id borradas; true: falta decirlo arriba. */
  removed: Record<string, boolean>;
  /** Cuándo cambió el estado, si falta subirlo. */
  status: string | null;
  /** Si falta subirlo. */
  feedback: SessionFeedback | null;
}

export interface ClosedWorkout {
  id: string;
  dayId: string | null;
  startedAt: string;
  /** false: se descartó. */
  finished: boolean;
}

export type Edit =
  | { set: SetRow }
  | { remove: string }
  | { status: SessionStatus; at: string }
  | { feedback: SessionFeedback };

export type WorkbookState = 'saved' | 'waiting' | 'signed-out' | 'unsafe' | 'refused' | 'blocked';

export interface Outcome {
  /** `saved` solo si no queda nada pendiente de ese entreno. */
  state: WorkbookState;
  session: SessionDetail | null;
}

/** De menos a más grave. */
const SEVERITY: WorkbookState[] = ['saved', 'waiting', 'blocked', 'refused', 'unsafe', 'signed-out'];

const isOpen = (status: SessionStatus) => status === 'active' || status === 'paused';

/** Cuántos cambios de este entreno solo existen aquí. */
export function pendingCount(w: PhoneWorkout): number {
  return (
    Number(w.start) +
    Object.keys(w.changed).length +
    Object.values(w.removed).filter(Boolean).length +
    Number(w.status !== null) +
    Number(w.feedback !== null)
  );
}

/** Un entreno tal como está arriba: nada que subir. */
function clean(session: SessionDetail): PhoneWorkout {
  return { session, start: false, changed: {}, removed: {}, status: null, feedback: null };
}

function inOrder(sets: SetRow[]): SetRow[] {
  return [...sets].sort(
    (a, b) => a.set_index - b.set_index || (a.created_at ?? '').localeCompare(b.created_at ?? ''),
  );
}

export function applyEdit(w: PhoneWorkout, edit: Edit): PhoneWorkout {
  const { session } = w;
  if ('set' in edit) {
    const { set } = edit;
    const there = session.sets.some((one) => one.client_id === set.client_id);
    const sets = there
      ? session.sets.map((one) => (one.client_id === set.client_id ? set : one))
      : [...session.sets, set];
    const removed = { ...w.removed };
    delete removed[set.client_id];
    return {
      ...w,
      session: { ...session, sets },
      changed: { ...w.changed, [set.client_id]: set.updated_at ?? set.created_at ?? '' },
      removed,
    };
  }
  if ('remove' in edit) {
    const changed = { ...w.changed };
    delete changed[edit.remove];
    return {
      ...w,
      session: { ...session, sets: session.sets.filter((one) => one.client_id !== edit.remove) },
      changed,
      removed: { ...w.removed, [edit.remove]: true },
    };
  }
  if ('status' in edit) {
    const ended_at = isOpen(edit.status) ? null : edit.at;
    return { ...w, session: { ...session, status: edit.status, ended_at }, status: edit.at };
  }
  return { ...w, feedback: edit.feedback };
}

function setUpload(set: SetRow, stamp: string): SetUpload {
  return {
    clientId: set.client_id,
    exerciseId: set.exercise_id,
    setIndex: set.set_index,
    side: set.side,
    weightKg: set.weight_kg,
    reps: set.reps,
    rir: set.rir ?? null,
    isWarmup: set.is_warmup,
    setType: set.set_type ?? 'normal',
    notes: set.notes ?? '',
    bodyweight: set.weight_kg === 0,
    createdAt: set.created_at ?? stamp,
    updatedAt: stamp,
  };
}

function exercisePlan(row: SessionDetail['exercises'][number]): ExercisePlan {
  return {
    exercise_id: row.exercise_id,
    position: row.position,
    superset: row.superset ?? null,
    target_sets: row.target_sets ?? null,
    target_rep_min: row.target_rep_min ?? null,
    target_rep_max: row.target_rep_max ?? null,
    target_rir: row.target_rir ?? null,
    target_rest_s: row.target_rest_s ?? null,
    notes: row.notes ?? '',
    planned_sets: row.planned_sets ?? [],
  };
}

/** Solo lo que falta. */
export function toUpload(w: PhoneWorkout): SessionUpload {
  const { session } = w;
  return {
    start: w.start
      ? {
          templateId: session.template_id ?? null,
          programDayId: session.program_day_id ?? null,
          startedAt: session.started_at,
          exercises: session.exercises.map(exercisePlan),
          ...(session.notes && { notes: session.notes }),
        }
      : null,
    sets: session.sets
      .filter((set) => set.client_id in w.changed)
      .map((set) => setUpload(set, w.changed[set.client_id])),
    removed: Object.keys(w.removed).filter((id) => w.removed[id]),
    status: w.status === null ? null : { to: session.status, at: w.status },
    feedback: w.feedback,
  };
}

/**
 * Junta la respuesta del servidor con lo que hay aquí. `sent` es lo que se mandó: lo que cambió
 * después gana y sigue pendiente, y una serie borrada nunca reaparece.
 */
export function settle(now: PhoneWorkout, sent: SessionUpload, server: SessionDetail): PhoneWorkout {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  // En un entreno descartado las series ya no cambian: insistir no tendría fin.
  const discarded = server.status === 'abandoned';
  const onServer = new Set(server.sets.map((set) => set.client_id));
  const mine = new Map(now.session.sets.map((set) => [set.client_id, set]));
  const uploaded = new Map(sent.sets.map((set) => [set.clientId, set]));

  const changed: PhoneWorkout['changed'] = {};
  const removed: PhoneWorkout['removed'] = {};
  if (!discarded) {
    for (const [id, stamp] of Object.entries(now.changed)) {
      const set = mine.get(id);
      if (set && !same(setUpload(set, stamp), uploaded.get(id))) changed[id] = stamp;
    }
    for (const [id, pending] of Object.entries(now.removed)) {
      removed[id] = onServer.has(id) || (pending && !sent.removed.includes(id));
    }
  }

  const sets = new Map(
    server.sets.filter((set) => !(set.client_id in removed)).map((set) => [set.client_id, set]),
  );
  for (const id of Object.keys(changed)) sets.set(id, { ...sets.get(id), ...mine.get(id)! });

  const statusSent =
    sent.status !== null && sent.status.at === now.status && sent.status.to === now.session.status;
  const status = statusSent ? null : now.status;

  return {
    session: {
      ...server,
      sets: inOrder([...sets.values()]),
      ...(status === null ? {} : { status: now.session.status, ended_at: now.session.ended_at }),
    },
    start: now.start && !sent.start,
    changed,
    removed,
    status,
    feedback: same(now.feedback, sent.feedback) ? null : now.feedback,
  };
}

/** El servidor no lo tiene: se manda completo para no perder nada. */
function fromScratch(w: PhoneWorkout): PhoneWorkout {
  const changed = Object.fromEntries(
    w.session.sets.map((set) => [set.client_id, set.updated_at ?? set.created_at ?? w.session.started_at]),
  );
  const status =
    w.status ??
    (w.session.status === 'active' ? null : (w.session.ended_at ?? new Date().toISOString()));
  return { ...w, start: true, changed, status };
}

const NOTHING: SessionUpload = { start: null, sets: [], removed: [], status: null, feedback: null };

export class Workbook extends PhoneBox {
  private seen = '';
  private book: Record<string, PhoneWorkout> = {};
  private list: PhoneWorkout[] = [];
  private closedSeen = '';
  private closedList: ClosedWorkout[] = [];
  private readonly onUp = new Set<() => void>();
  /** Cómo le fue a cada entreno la última vez: uno terminado y subido ya no está en la libreta. */
  private readonly last = new Map<string, Outcome>();
  /** La subida que aún espera turno: lo que se anote antes de que empiece va con ella. */
  private queued: Promise<WorkbookState> | null = null;

  constructor(storage: PhoneStorage, fetcher: typeof fetch) {
    super(storage, fetcher, BOOK);
  }

  /** Todos los del teléfono: en curso o por subir. La misma referencia mientras nada cambie. */
  readonly all = (): PhoneWorkout[] => {
    this.records();
    return this.list;
  };

  /** El que está en curso. La misma referencia mientras nada cambie. */
  readonly open = (): PhoneWorkout | null => {
    const going = this.all().filter((w) => isOpen(w.session.status));
    // Si hay dos, manda el que tiene cosas hechas aquí.
    going.sort(
      (a, b) =>
        Number(pendingCount(b) > 0) - Number(pendingCount(a) > 0) ||
        b.session.started_at.localeCompare(a.session.started_at),
    );
    return going[0] ?? null;
  };

  readonly get = (id: string): PhoneWorkout | null => this.records()[id] ?? null;

  /** Los últimos que se cerraron en este teléfono. La misma referencia mientras nada cambie. */
  readonly closed = (): ClosedWorkout[] => {
    const now = this.raw(CLOSED);
    if (now !== this.closedSeen) {
      this.closedSeen = now;
      try {
        const value: unknown = JSON.parse(now || '[]');
        this.closedList = Array.isArray(value) ? value : [];
      } catch {
        this.closedList = [];
      }
    }
    return this.closedList;
  };

  /** El servidor los volvió a abrir. */
  forgetClosed(ids: string[]): void {
    const left = this.closed().filter(({ id }) => !ids.includes(id));
    if (left.length < this.closed().length) this.write(CLOSED, left);
  }

  /** Avisa cuando un entreno cerrado termina de subir: lo que el servidor ofrece ya cambió. */
  readonly onUploaded = (listener: () => void): (() => void) => {
    this.onUp.add(listener);
    return () => void this.onUp.delete(listener);
  };

  /** Empezado aquí, sin servidor. */
  begin(session: SessionDetail): void {
    this.put(session.id!, fromScratch(clean(session)));
  }

  /** Guardado en el teléfono: si no sube ahora, sube después aunque se cierre la app. */
  keeps(id: string): boolean {
    return this.get(id) !== null && !this.onlyInMemory(BOOK);
  }

  /** Lo suelta sin subirlo: se lo queda quien lo empezó. */
  drop(id: string): void {
    this.put(id, null);
  }

  /** Anota en el acto y luego sube. */
  edit(base: SessionDetail, change: Edit): Promise<Outcome> {
    const id = base.id!;
    if ('status' in change) this.noteStatus(base, change.status);
    const w = this.get(id) ?? clean(base);
    this.put(id, applyEdit(w, 'set' in change ? { set: this.stamped(w, change.set) } : change));
    return this.outcome(id, this.push());
  }

  /** Sube lo pendiente; si no hay, trae el entreno del servidor. */
  load(id: string): Promise<Outcome> {
    const here = this.get(id);
    if (here && pendingCount(here) > 0) return this.outcome(id, this.push());
    return this.inTurn(
      () => this.bring(id),
      () => ({ state: this.later(), session: this.get(id)?.session ?? null }),
    );
  }

  /** Sube lo pendiente de todos; contesta el peor estado. */
  push(): Promise<WorkbookState> {
    this.queued ??= this.inTurn(
      () => {
        this.queued = null;
        return this.flushAll();
      },
      () => {
        this.queued = null;
        return this.later();
      },
    );
    return this.queued;
  }

  /** Cuántos cambios solo existen aquí. */
  waiting(): number {
    return this.all().reduce((sum, w) => sum + pendingCount(w), 0);
  }

  private records(): Record<string, PhoneWorkout> {
    const now = this.raw(BOOK);
    if (now !== this.seen) {
      this.seen = now;
      try {
        const value: unknown = JSON.parse(now || '{}');
        this.book = Object.fromEntries(
          Object.entries(value as Record<string, PhoneWorkout>).filter(([, w]) =>
            Array.isArray(w?.session?.sets),
          ),
        );
      } catch {
        this.book = {};
      }
      this.list = Object.values(this.book);
    }
    return this.book;
  }

  private put(id: string, w: PhoneWorkout | null): void {
    const book = { ...this.records() };
    const stays = w !== null && (isOpen(w.session.status) || pendingCount(w) > 0);
    if (stays) book[id] = w;
    else if (id in book) delete book[id];
    else return;
    this.write(BOOK, book);
    if (!stays) this.onUp.forEach((listener) => listener());
  }

  private noteStatus(session: SessionDetail, status: SessionStatus): void {
    const others = this.closed().filter(({ id }) => id !== session.id);
    if (isOpen(status)) return this.forgetClosed([session.id!]);
    const one: ClosedWorkout = {
      id: session.id!,
      dayId: session.program_day_id ?? null,
      startedAt: session.started_at,
      finished: status === 'completed',
    };
    this.write(CLOSED, [...others, one].slice(-CLOSED_MAX));
  }

  /** Cada corrección queda más nueva que la anterior, aunque caigan en el mismo milisegundo. */
  private stamped(w: PhoneWorkout, set: SetRow): SetRow {
    const before = w.session.sets.find((one) => one.client_id === set.client_id);
    const after = Date.parse(before?.updated_at ?? '') + 1 || 0;
    const at = new Date(Math.max(Date.now(), after)).toISOString();
    return { ...set, created_at: set.created_at ?? before?.created_at ?? at, updated_at: at };
  }

  private later(): WorkbookState {
    return this.onlyInMemory(BOOK) ? 'unsafe' : 'waiting';
  }

  private async outcome(id: string, run: Promise<WorkbookState>): Promise<Outcome> {
    const owner = this.owner();
    await run;
    if (this.owner() !== owner) return { state: 'signed-out', session: null };
    const here = this.get(id);
    const last = this.last.get(id);
    if (here && pendingCount(here) > 0) {
      const state = last && last.state !== 'saved' ? last.state : this.later();
      return { state, session: here.session };
    }
    return { state: 'saved', session: here?.session ?? last?.session ?? null };
  }

  private async flushAll(): Promise<WorkbookState> {
    // Primero los cerrados: así no chocan con el que sigue abierto.
    const waiting = Object.entries(this.records())
      .filter(([, w]) => pendingCount(w) > 0)
      .sort(
        ([, a], [, b]) =>
          Number(isOpen(a.session.status)) - Number(isOpen(b.session.status)) ||
          a.session.started_at.localeCompare(b.session.started_at),
      );
    let worst: WorkbookState = 'saved';
    for (const [id] of waiting) {
      const state = await this.flush(id);
      if (SEVERITY.indexOf(state) > SEVERITY.indexOf(worst)) worst = state;
      if (state === 'signed-out') break;
    }
    return worst;
  }

  private async flush(id: string): Promise<WorkbookState> {
    let recreated = false;
    let session = this.get(id)?.session ?? null;
    const done = (state: WorkbookState) => {
      this.last.set(id, { state, session: this.get(id)?.session ?? session });
      return state;
    };
    for (;;) {
      const w = this.get(id);
      if (!w || pendingCount(w) === 0) return done('saved');
      const owner = this.owner();
      const sent = toUpload(w);
      const response = await this.request(`/api/sessions/${id}/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sent),
      }).catch(() => null);
      if (this.owner() !== owner || response?.status === 401) return done('signed-out');
      if (response?.status === 409) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        return done(body?.error === 'active_session_exists' ? 'blocked' : 'refused');
      }
      if (response?.status === 400) return done('refused');
      if (response?.status === 404 && !recreated && !w.start) {
        recreated = true;
        this.put(id, fromScratch(this.get(id) ?? w));
        continue;
      }
      const body = response?.ok ? await response.json().catch(() => null) : null;
      const server = (body as { session?: SessionDetail } | null)?.session;
      if (this.owner() !== owner) return done('signed-out');
      if (!server) return done(this.later());
      const next = settle(this.get(id) ?? w, sent, server);
      session = next.session;
      this.put(id, next);
      // Si no avanzó nada, repetirlo de inmediato tampoco lo va a lograr.
      if (pendingCount(next) > 0 && JSON.stringify(toUpload(next)) === JSON.stringify(sent)) {
        return done(this.later());
      }
    }
  }

  /** Trae el entreno del servidor. Se llama con el turno tomado. */
  private async bring(id: string): Promise<Outcome> {
    const owner = this.owner();
    const local = () => this.get(id)?.session ?? null;
    const upload = async (): Promise<Outcome> => {
      const state = await this.flush(id);
      if (this.owner() !== owner) return { state: 'signed-out', session: null };
      return { state, session: local() ?? this.last.get(id)?.session ?? null };
    };
    // Otra pestaña pudo anotar algo mientras se esperaba el turno.
    const before = this.get(id);
    if (before && pendingCount(before) > 0) return upload();

    const response = await this.request(`/api/sessions/${id}`).catch(() => null);
    const body = response?.ok ? await response.json().catch(() => null) : null;
    const server = (body as { session?: SessionDetail } | null)?.session;
    if (this.owner() !== owner) return { state: 'signed-out', session: null };
    if (response?.status === 401) return { state: 'signed-out', session: local() };
    const now = this.get(id);
    // Lo anotado mientras llegaba la respuesta va primero.
    if (now && pendingCount(now) > 0) return upload();
    if (response?.status === 404) {
      this.put(id, null);
      return { state: 'saved', session: null };
    }
    if (!server) return { state: this.later(), session: local() };
    const next = settle(now ?? clean(server), NOTHING, server);
    this.put(id, next);
    if (pendingCount(next) > 0) return upload();
    return { state: 'saved', session: next.session };
  }
}

let workbook: Workbook | null = null;
/** La de este teléfono, una para todas las pantallas. Solo en el navegador. */
export function getWorkbook(): Workbook {
  workbook ??= new Workbook(
    {
      getItem: (key) => window.localStorage.getItem(key),
      setItem: (key, value) => window.localStorage.setItem(key, value),
    },
    (...request) => window.fetch(...request),
  );
  return workbook;
}
