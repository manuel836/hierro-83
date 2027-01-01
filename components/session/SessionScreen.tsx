'use client';

import { useEffect, useMemo, useState } from 'react';
import ExerciseThumb from '../ExerciseThumb';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Flag,
  MoreVertical,
  Plus,
} from 'lucide-react';
import { TitleBar } from '../BackButton';
import CalculatorSheet from '../CalculatorSheet';
import ExerciseSheet from '../ExerciseSheet';
import RestTimer, { endRest } from '../RestTimer';
import SessionFeedbackCard from '../SessionFeedbackCard';
import SessionSummary from '../SessionSummary';
import SetList, { type SetPatch } from '../SetList';
import SetRow, { SAVED_MS } from '../SetRow';
import SwapExerciseSheet from '../SwapExerciseSheet';
import { useShelf } from '../technique/useShelf';
import WarmupPlan from '../WarmupPlan';
import type {
  PreviousSet,
  SessionExerciseRow,
  SessionSummary as StoreSessionSummary,
  SetRow as StoreSetRow,
} from '../../lib/sessions/store';
import type { PlannedSet } from '../../lib/programs/types';
import {
  exerciseProgress,
  prefillSet,
  sessionProgress,
  weightStep,
} from '../../lib/sessions/planned';
import type { SwapReason } from '../../lib/exercises/alternatives';
import type { ExerciseRow } from '../../lib/exercises/search';
import { nextUp } from '../../lib/rest/next';
import { setProblem } from '../../lib/sessions/check';
import { allowsNoLoad, loadText } from '../../lib/sessions/load';
import { rememberSets } from '../../lib/sessions/ready-copy';
import { minutesBetween, summarizeSession } from '../../lib/sessions/summary';
import { todayFor, todayText } from '../../lib/sessions/today-load';
import { roughNight, type Rest } from '../../lib/wellbeing/rest';
import { count } from '../../lib/format';
import { techniqueLift } from '../../lib/technique/lift';
import { analysisHref, analyzeHref } from '../../lib/technique/link';
import { useAwake } from '../useAwake';
import { useToday } from '../useToday';
import { useWithCopy } from '../useWithCopy';
import { useTodayLoad } from './useTodayLoad';
import { useWorkout } from './useWorkout';

type Side = 'both' | 'left' | 'right';
/** Lo que se espera a saber cómo durmió; en eso nadie termina una serie. */
const NIGHT_MS = 5_000;

interface SetValue {
  weightKg: number;
  reps: number;
  rir: number | null;
  side: Side;
  isWarmup: boolean;
  setType: 'normal' | 'drop' | 'failure';
}

const OFFLINE_CHANGE =
  'Sin conexión: no se cambió nada. Inténtalo cuando vuelva la red.';

const API_ERRORS: Record<string, string> = {
  has_sets: 'Ese ejercicio ya tiene series: bórralas antes.',
  already_added: 'Ese ejercicio ya está en el entreno.',
  session_finished: 'Este entreno ya terminó.',
};

/** Cuando lo hecho no se queda solo esperando señal. */
const SYNC_NOTES: Partial<Record<string, string>> = {
  'signed-out': 'Tu sesión caducó. Lo que registres se queda en tu teléfono; entra otra vez para subirlo.',
  blocked:
    'Tienes otro entreno abierto en tu cuenta. Este se queda en tu teléfono y se sube al terminarlo.',
  refused: 'No se pudo subir este entreno. Sigue guardado en tu teléfono.',
  unsafe: 'Tu teléfono no tiene espacio: no cierres la app hasta que haya señal.',
};

/** Grupos de ejercicios seguidos; dos o más con el mismo número, superserie. */
function groupExercises(exercises: SessionExerciseRow[]) {
  const groups: SessionExerciseRow[][] = [];
  for (const exercise of exercises) {
    const last = groups[groups.length - 1];
    if (last && exercise.superset != null && last[0].superset === exercise.superset) {
      last.push(exercise);
    } else {
      groups.push([exercise]);
    }
  }
  let letters = 0;
  return groups.map((items) => ({
    items,
    label:
      items.length > 1
        ? `Superserie ${String.fromCharCode(65 + letters++)}`
        : null,
  }));
}

function Elapsed({ from, to }: { from: string; to?: string | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (to) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [to]);
  const end = to ? Date.parse(to) : now;
  const total = Math.max(0, Math.floor((end - Date.parse(from)) / 1000));
  if (!Number.isFinite(total)) return null;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, '0');
  return (
    <span className="numeric">
      <span className="sr-only">Tiempo transcurrido: </span>
      {hours > 0
        ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}`
        : `${minutes}:${seconds}`}
    </span>
  );
}

/** «5×80 kg, 3×90 kg, 1+×95 kg», juntando las series iguales. */
function plannedText(sets: PlannedSet[]): string {
  const parts: { text: string; count: number }[] = [];
  for (const set of sets) {
    const reps = `${set.reps}${set.repsMax ? `–${set.repsMax}` : ''}${set.amrap ? '+' : ''}`;
    const load =
      set.weightKg !== null
        ? ` × ${set.weightKg} kg`
        : set.rir != null
          ? ` · RIR ${set.rir}`
          : '';
    const text = `${reps}${load}`;
    const last = parts[parts.length - 1];
    if (last?.text === text) last.count += 1;
    else parts.push({ text, count: 1 });
  }
  return parts
    .map(({ text, count }) => (count > 1 ? `${count} series de ${text}` : text))
    .join(', ');
}

function previousText(sets: PreviousSet[]): string {
  return sets
    .map((s) => {
      const side = s.side === 'left' ? 'I ' : s.side === 'right' ? 'D ' : '';
      return `${side}${s.weightKg}×${s.reps}`;
    })
    .join(', ');
}

/** «3–6 reps · RIR 2»: lo que se busca en cada serie. */
function targetText(exercise: SessionExerciseRow): string {
  const parts = [];
  if (exercise.target_rep_min != null && exercise.target_rep_max != null) {
    parts.push(`${exercise.target_rep_min}–${exercise.target_rep_max}\u00a0reps`);
  }
  if (exercise.target_rir != null) parts.push(`RIR\u00a0${exercise.target_rir}`);
  return parts.join(' · ');
}

/**
 * El entreno en curso (S10, T3, F01).
 * Una tarjeta por ejercicio de la sesión, con series guardadas, captura, calentamiento y
 * sugerencia. Todo se guarda primero en el teléfono y se sube solo (lib/sessions/workbook.ts):
 * registrar, corregir, borrar, pausar y terminar funcionan sin señal. Añadir, cambiar y quitar
 * ejercicios necesita la biblioteca, así que pide red.
 * `sessionId`: undefined mientras no se sabe; null si no hay ninguno en curso.
 */
export default function SessionScreen({ sessionId }: { sessionId: string | null | undefined }) {
  const router = useRouter();
  const { sets: analyses, save: saveAnalysis } = useShelf();
  const { session, state, waiting, loading, edit, reload } = useWorkout(sessionId);
  const { choices, choose, left } = useTodayLoad(sessionId);

  const [result, setResult] = useState<StoreSessionSummary | null>(null);
  const [timer, setTimer] = useState<{ at: number; rest: number | null } | null>(
    null,
  );
  const [showCalculators, setShowCalculators] = useState(false);
  const [saving, setSaving] = useState(false);
  /** Pausa tras guardar: «Guardar serie» sigue bajo el dedo, también al pasar
      al siguiente ejercicio, y un doble toque guardaba dos series. */
  const [locked, setLocked] = useState(false);
  const [fieldError, setFieldError] = useState({ key: '', text: '' });
  const [notice, setNotice] = useState('');
  const [menu, setMenu] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  /** Ejercicio que se está cambiando. */
  const [swap, setSwap] = useState<{
    id: string;
    reason: SwapReason;
    chosen: ExerciseRow | null;
    searching: boolean;
  } | null>(null);
  const [info, setInfo] = useState('');
  /** Ejercicios que la persona abrió o plegó a mano. */
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const open = session?.status === 'active' || session?.status === 'paused';

  // El entreno abre sin esperarla. Se decide una vez: si llega tarde, cambiaría el peso de una serie ya hecha.
  const { status: restStatus, body: restBody } = useWithCopy<{ rest: Rest }>('/api/rest');
  const phoneDay = useToday();
  const [night, setNight] = useState<{ rough: number | null } | null>(null);
  useEffect(() => {
    if (night || !phoneDay) return;
    if (restStatus !== 'loading') {
      setNight({ rough: roughNight(restBody?.rest?.nights ?? [], phoneDay) });
      return;
    }
    const id = setTimeout(() => setNight({ rough: null }), NIGHT_MS);
    return () => clearTimeout(id);
  }, [night, phoneDay, restStatus, restBody]);
  const rough = open ? (night?.rough ?? null) : null;

  useAwake(open);

  const groups = useMemo(() => {
    const list: SessionExerciseRow[] =
      session?.exercises ?? session?.template?.exercises ?? [];
    return groupExercises([...list].sort((a, b) => a.position - b.position));
  }, [session]);

  function setsOf(exerciseId: string, side?: Side): StoreSetRow[] {
    return (session?.sets ?? []).filter(
      (s) =>
        s.exercise_id === exerciseId && (side ? s.side === side : true),
    );
  }

  function lastSetOf(exerciseId: string, side: Side) {
    const saved = setsOf(exerciseId, side).filter((s) => !s.is_warmup);
    const lastSaved = saved[saved.length - 1];
    if (lastSaved) {
      return {
        weightKg: lastSaved.weight_kg,
        reps: lastSaved.reps,
        rir: lastSaved.rir ?? null,
      };
    }
    return session?.lastSets[exerciseId] ?? null;
  }

  function prefillFor(exercise: SessionExerciseRow, side: Side) {
    return prefillSet({
      planned: exercise.planned_sets,
      target: {
        repMin: exercise.target_rep_min,
        repMax: exercise.target_rep_max,
        rir: exercise.target_rir,
      },
      today: setsOf(exercise.exercise_id, side),
      previous: (session?.previous?.[exercise.exercise_id] ?? []).filter(
        (s) => s.side === side,
      ),
      lastSet: session?.lastSets[exercise.exercise_id] ?? null,
      equipment: exercise.equipment ?? [],
      name: exercise.exercise_name,
      bodyweight: allowsNoLoad(exercise.equipment),
      adjust: todayOf(exercise.exercise_id).choice,
      left: left[exercise.exercise_id],
      rough,
    });
  }

  const todayOf = (id: string) => todayFor(session!, id, analyses, choices[id]);

  /** El cambio de peso que se le ofrece por cómo viene hoy, o cómo deshacer el que tomó. */
  function offerFor(id: string, adjusted: boolean) {
    const today = todayOf(id);
    const { offer } = today;
    if (offer) {
      return { text: `${todayText(today)?.title}.`, label: offer.label, onTake: () => choose(id, offer.take) };
    }
    const clear = () => choose(id, null);
    if (today.dropped) return { text: 'Quité el cambio de peso.', label: 'Entendido', onTake: clear, keepsWeight: true };
    if (adjusted) return { label: 'Deshacer', onTake: clear };
    return today.choice ? {} : null;
  }

  /** undefined: ese ejercicio no se analiza en video. */
  function techniqueFor(name: string) {
    const found = techniqueLift(name);
    if (!found) return undefined;
    return (set: StoreSetRow) => {
      const analysis = analyses.find((a) => a.setClientId === set.client_id);
      if (analysis) return { href: analysisHref(analysis.clientId), done: true };
      const kg = Number(set.weight_kg);
      if (!(kg > 0)) return null;
      return {
        href: analyzeHref({ setClientId: set.client_id, sessionId: sessionId!, ...found, kg }),
        done: false,
      };
    };
  }

  /** A quien ya analiza ese levantamiento se le recuerda, mientras todavía sirva. */
  function worthFilming({ exercise_id, exercise_name, planned_sets }: SessionExerciseRow): boolean {
    const lift = techniqueLift(exercise_name ?? '')?.lift;
    const work = setsOf(exercise_id).filter((set) => !set.is_warmup);
    return (
      open &&
      work.length <= 2 &&
      analyses.some((one) => one.lift === lift) &&
      !work.some((set) => analyses.some((one) => one.setClientId === set.client_id)) &&
      !planned_sets?.some((set) => set.deload)
    );
  }

  function handleSaveSet(exercise: SessionExerciseRow, value: SetValue, startRest: boolean): boolean {
    const problem =
      session!.status === 'paused'
        ? 'Reanuda la sesión para registrar series.'
        : setProblem({ ...value, bodyweight: allowsNoLoad(exercise.equipment) });
    setNotice('');
    setFieldError({
      key: problem ? `${exercise.exercise_id}:${value.side}` : '',
      text: problem ?? '',
    });
    if (problem) return false;
    const now = new Date().toISOString();
    const set: StoreSetRow = {
      client_id: crypto.randomUUID(),
      session_id: sessionId!,
      user_id: session!.user_id,
      exercise_id: exercise.exercise_id,
      set_index: setsOf(exercise.exercise_id, value.side).reduce(
        (max, s) => Math.max(max, s.set_index + 1),
        0,
      ),
      side: value.side,
      weight_kg: value.weightKg,
      reps: value.reps,
      rir: value.rir,
      is_warmup: value.isWarmup,
      set_type: value.setType,
      notes: '',
      created_at: now,
      updated_at: now,
    };
    setLocked(true);
    setTimeout(() => setLocked(false), SAVED_MS);
    // Al completarse, el ejercicio se pliega aunque se hubiera abierto a mano.
    const before = session!.sets;
    if (
      !exerciseProgress(exercise, before).complete &&
      exerciseProgress(exercise, [...before, set]).complete
    ) {
      setExpanded(({ [exercise.exercise_id]: _, ...rest }) => rest);
    }
    void edit({ set });
    // Sin descanso (0) también cuenta: el que corría ya se acabó.
    setTimer({ at: Date.now(), rest: startRest ? (exercise.target_rest_s ?? null) : 0 });
    return true;
  }

  /** Cambios que necesitan red: sin ella no se toca nada. */
  async function change(
    path: string,
    method: 'POST' | 'PATCH' | 'DELETE',
    payload?: object,
  ): Promise<boolean> {
    setNotice('');
    if (!navigator.onLine) {
      setNotice(OFFLINE_CHANGE);
      return false;
    }
    setSaving(true);
    try {
      // El servidor decide con lo que ya se hizo: primero se sube.
      if ((await reload())?.state !== 'saved') {
        setNotice(OFFLINE_CHANGE);
        return false;
      }
      const res = await fetch(`/api/sessions/${sessionId}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: payload ? JSON.stringify(payload) : undefined,
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as {
          error?: string;
          fieldErrors?: Record<string, string[]>;
        };
        setNotice(
          Object.values(body.fieldErrors ?? {})[0]?.[0] ??
            API_ERRORS[body.error ?? ''] ??
            'No se pudo guardar el cambio.',
        );
        return false;
      }
      return true;
    } catch {
      setNotice(OFFLINE_CHANGE);
      return false;
    } finally {
      setSaving(false);
    }
  }

  function handleUpdateSet(set: StoreSetRow, patch: SetPatch): boolean {
    const equipment = session?.exercises?.find((e) => e.exercise_id === set.exercise_id)?.equipment;
    const problem = setProblem({ ...patch, bodyweight: allowsNoLoad(equipment) });
    setNotice(problem ?? '');
    if (problem) return false;
    void edit({
      set: {
        ...set,
        weight_kg: patch.weightKg,
        reps: patch.reps,
        rir: patch.rir,
        is_warmup: patch.isWarmup,
        set_type: patch.setType,
        updated_at: new Date().toISOString(),
      },
    });
    // Su análisis se compara por el peso: que diga el mismo.
    const analysis = analyses.find((a) => a.setClientId === set.client_id);
    if (analysis && patch.weightKg > 0 && analysis.kg !== patch.weightKg) {
      void saveAnalysis({ ...analysis, kg: patch.weightKg });
    }
    return true;
  }

  function handleDeleteSet(set: StoreSetRow) {
    if (window.confirm(`¿Borrar la serie de ${loadText(set.weight_kg)} × ${set.reps}?`)) {
      setNotice('');
      void edit({ remove: set.client_id });
    }
  }

  async function handleRemoveExercise(exerciseId: string) {
    setMenu(null);
    if (await change(`/exercises/${exerciseId}`, 'DELETE')) await reload();
  }

  async function handleAdd(exerciseId: string) {
    setAdding(false);
    if (await change('/exercises', 'POST', { exerciseId })) await reload();
  }

  function openSwap(id: string, reason: SwapReason) {
    setMenu(null);
    setInfo('');
    setSwap({ id, reason, chosen: null, searching: false });
  }

  function chooseSwap(exercise: ExerciseRow) {
    if (!swap) return;
    if (session?.program_day_id) {
      setSwap({ ...swap, chosen: exercise, searching: false });
    } else {
      void applySwap(exercise, false);
    }
  }

  async function applySwap(exercise: ExerciseRow, everywhere: boolean) {
    if (!swap) return;
    const { id: fromId, reason } = swap;
    const toId = exercise.id!;
    setSwap(null);
    // Con series hechas, el original se queda con ellas y el nuevo se suma.
    const keep = setsOf(fromId).length > 0;
    const ok = keep
      ? await change('/exercises', 'POST', { exerciseId: toId })
      : await change(`/exercises/${fromId}`, 'PATCH', { replaceWith: toId });
    if (!ok) return;
    setExpanded((prev) => ({
      ...prev,
      ...(keep ? { [fromId]: false } : {}),
      [toId]: true,
    }));
    await reload();
    if (!everywhere) return;
    try {
      const res = await fetch('/api/programs/swap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          programDayId: session!.program_day_id,
          fromExerciseId: fromId,
          toExerciseId: toId,
          reason,
        }),
      });
      if (!res.ok) throw new Error('program_swap_failed');
      const { changedDays } = (await res.json()) as { changedDays: number };
      setInfo(
        `Cambiado también en tu programa (${changedDays} ${changedDays === 1 ? 'día' : 'días'}).`,
      );
    } catch {
      setNotice(
        'Hoy quedó cambiado, pero no se pudo cambiar en todo tu programa.',
      );
    }
  }

  function handlePauseResume() {
    setNotice('');
    const status = session!.status === 'paused' ? 'active' : 'paused';
    void edit({ status, at: new Date().toISOString() });
  }

  function handleFinish() {
    setNotice('');
    const at = new Date().toISOString();
    const previous = Object.entries(session!.previous ?? {}).flatMap(([exercise_id, list]) =>
      list.map(({ weightKg, reps }) => ({ exercise_id, weight_kg: weightKg, reps, is_warmup: false })),
    );
    const names = new Map(
      groups.flatMap((g) => g.items).map((e) => [e.exercise_id, e.exercise_name ?? e.exercise_id]),
    );
    setResult({
      ...summarizeSession(session!.sets, previous, names, session!.exercises),
      sessionId: sessionId!,
      durationMin: minutesBetween(session!.started_at, at),
    });
    rememberSets(session!);
    endRest(sessionId!);
    window.scrollTo({ top: 0 });
    void edit({ status: 'completed', at });
  }

  function handleDiscard() {
    if (
      !window.confirm(
        '¿Descartar este entreno? No contará como entreno terminado.',
      )
    ) {
      return;
    }
    endRest(sessionId!);
    void edit({ status: 'abandoned', at: new Date().toISOString() });
    router.push('/entreno');
  }

  if (loading || sessionId === undefined) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
        <div role="status" className="flex flex-col gap-4">
          <span className="sr-only">Cargando…</span>
          <div className="h-20 animate-pulse rounded-lg bg-surface-muted" />
          <div className="h-80 animate-pulse rounded-lg bg-surface-muted" />
          <div className="h-20 animate-pulse rounded-lg bg-surface-muted" />
        </div>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
        <TitleBar href="/entreno" label="Volver a Entreno">
          Sesión
        </TitleBar>
        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="text-base text-text">
            {sessionId ? 'No se pudo cargar la sesión.' : 'No tienes un entreno en curso.'}
          </p>
          {sessionId ? (
            <button
              type="button"
              onClick={() => void reload()}
              className="mt-3 h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
            >
              Reintentar
            </button>
          ) : (
            <Link
              href="/entreno"
              className="mt-3 flex h-12 w-fit items-center rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
            >
              Ir a Entreno
            </Link>
          )}
        </div>
      </main>
    );
  }

  const summary = result && {
    ...result,
    prCount: session.sets.filter((s) => s.is_pr && !s.is_warmup).length,
  };
  const exercisesInOrder = groups.flatMap((g) => g.items);
  const exerciseIds = exercisesInOrder.map((e) => e.exercise_id);
  const progress = sessionProgress(exercisesInOrder, session.sets);
  const allDone = progress.total > 0 && progress.done >= progress.total;
  const progressText = `${progress.done} de ${count(progress.total, 'serie', 'series')}`;
  const complete = (exercise: SessionExerciseRow) =>
    exerciseProgress(exercise, session.sets).complete;
  // Abierto queda el primer incompleto; en superserie, sus compañeros también.
  // Con todo hecho, el de la última serie: se ve guardada y cabe otra.
  const pending = groups.find((g) => g.items.some((e) => !complete(e)));
  const lastSet = session.sets[session.sets.length - 1];
  const current =
    pending ??
    groups.find((g) => g.items.some((e) => e.exercise_id === lastSet?.exercise_id));

  // Lo que dirá el aviso al acabar el descanso.
  const turn = pending?.items.find((e) => !complete(e));
  const following = turn && prefillFor(turn, turn.unilateral ? 'left' : 'both');
  const next = nextUp(
    turn && following
      ? {
          exerciseName: turn.exercise_name ?? 'el siguiente ejercicio',
          weightKg: following.weightKg,
          reps: following.reps,
        }
      : null,
  );

  function isOpen(exercise: SessionExerciseRow) {
    return (
      expanded[exercise.exercise_id] ??
      (!open ||
        ((!pending || !complete(exercise)) &&
          Boolean(current?.items.includes(exercise))))
    );
  }

  function exerciseCard(
    exercise: SessionExerciseRow,
    startRest: boolean,
  ) {
    const id = exercise.exercise_id;
    const name = exercise.exercise_name ?? id;
    const saved = setsOf(id);
    const rows: Side[] = exercise.unilateral ? ['left', 'right'] : ['both'];
    const previous = session!.previous?.[id] ?? [];
    const target = targetText(exercise);
    const planned = exercise.planned_sets?.length
      ? `Programa: ${plannedText(exercise.planned_sets)}`
      : '';
    const { done, target: total, complete: finished } = exerciseProgress(
      exercise,
      session!.sets,
    );
    const plan =
      planned ||
      [total ? count(total, 'serie', 'series') : '', target]
        .filter(Boolean)
        .join(' · ');
    const shown = isOpen(exercise);
    const toggle = () => setExpanded((prev) => ({ ...prev, [id]: !shown }));

    if (!shown) {
      return (
        <section
          key={id}
          aria-label={name}
          className="rounded-lg border border-border bg-surface px-4"
        >
          <button
            type="button"
            onClick={toggle}
            aria-expanded={false}
            className="flex min-h-14 w-full items-center gap-3 py-2 text-left"
          >
            {finished ? (
              <Check
                role="img"
                aria-label="Completado"
                className="h-5 w-5 shrink-0 text-success"
              />
            ) : (
              <ChevronRight
                aria-hidden="true"
                className="h-5 w-5 shrink-0 text-muted"
              />
            )}
            <span className="min-w-0 flex-1">
              <span
                className={`block break-words text-base font-semibold text-text ${finished ? 'truncate' : ''}`}
              >
                {name}
              </span>
              {finished ? (
                <span className="block truncate text-sm text-muted">
                  {previousText(
                    saved
                      .filter((set) => !set.is_warmup)
                      .map((set) => ({
                        weightKg: set.weight_kg,
                        reps: set.reps,
                        rir: set.rir ?? null,
                        side: set.side,
                        setType: set.set_type ?? 'normal',
                      })),
                  )}
                </span>
              ) : (
                plan && <span className="block text-sm text-muted">{plan}</span>
              )}
            </span>
            <span className="numeric shrink-0 text-sm text-muted">
              {total ? `${done}/${total}` : done}
            </span>
          </button>
        </section>
      );
    }

    const workKg =
      prefillFor(exercise, rows[0]).weightKg ??
      lastSetOf(id, rows[0])?.weightKg ??
      null;
    return (
      <section
        key={id}
        aria-label={name}
        className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4"
      >
        <div className="flex items-center gap-2">
          <Link
            href={`/ejercicios/${id}`}
            aria-label={`Ver ${name}`}
            className="shrink-0"
          >
            <ExerciseThumb src={exercise.imageUrl} />
          </Link>
          <button
            type="button"
            onClick={toggle}
            aria-expanded={true}
            className="flex min-h-12 min-w-0 flex-1 items-center gap-1 text-left"
          >
            <h2 className="min-w-0 flex-1 hyphens-auto break-words text-base font-bold text-text min-[360px]:text-lg">
              {name}
            </h2>
            <ChevronDown
              aria-hidden="true"
              className="h-5 w-5 shrink-0 text-muted"
            />
          </button>
          {open && (
            <button
              type="button"
              onClick={() => setMenu((m) => (m === id ? null : id))}
              aria-expanded={menu === id}
              aria-label={`Opciones de ${name}`}
              className="flex h-12 w-11 shrink-0 items-center justify-center rounded-md text-text"
            >
              <MoreVertical aria-hidden="true" size={20} />
            </button>
          )}
        </div>
        {menu === id && open && (
          <div className="flex flex-col gap-2 rounded-md bg-surface-muted p-2">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => openSwap(id, 'dislike')}
                className="h-12 flex-1 rounded-md bg-surface text-sm font-semibold text-text"
              >
                Cambiar
              </button>
              <button
                type="button"
                disabled={saved.length > 0}
                onClick={() => void handleRemoveExercise(id)}
                className="h-12 flex-1 rounded-md bg-surface text-sm font-semibold text-danger disabled:opacity-50"
              >
                Quitar
              </button>
            </div>
            <button
              type="button"
              onClick={() => openSwap(id, 'unavailable')}
              className="h-12 rounded-md bg-surface text-sm font-semibold text-text"
            >
              No está en mi gym
            </button>
            {saved.length > 0 && (
              <p className="text-sm text-muted">
                Tiene series: al cambiarlo se quedan aquí y el nuevo se añade.
                Para quitarlo, bórralas.
              </p>
            )}
          </div>
        )}
        {/* Con la captura abierta, el objetivo va en la fila de la serie. */}
        {(open ? planned : plan) && (
          <p className="text-sm text-muted">{open ? planned : plan}</p>
        )}
        {exercise.notes && (
          <p className="whitespace-pre-line rounded-md bg-surface-muted p-2 text-sm text-text">
            {exercise.notes}
          </p>
        )}

        {open &&
          rows.map((side) => {
            const work = setsOf(id, side).filter((s) => !s.is_warmup);
            const last = work[work.length - 1];
            const prefill = prefillFor(exercise, side);
            return (
              <SetRow
                key={side}
                setNumber={work.length + 1}
                targetSets={total}
                target={planned ? undefined : target}
                justSaved={
                  last && {
                    weightKg: last.weight_kg,
                    reps: last.reps,
                    pending: waiting.has(last.client_id),
                  }
                }
                exerciseName={name}
                side={side}
                lastSet={lastSetOf(id, side)}
                prefill={prefill}
                offer={offerFor(id, prefill.adjusted === true)}
                step={weightStep(exercise.equipment ?? [])}
                bodyweight={allowsNoLoad(exercise.equipment)}
                disabled={saving || locked}
                fieldError={
                  fieldError.key === `${id}:${side}` ? fieldError.text : undefined
                }
                onSave={(value) => handleSaveSet(exercise, value, startRest)}
              />
            );
          })}

        {/* Lo guardado crece debajo: «Guardar serie» se queda en su lugar. */}
        {saved.length > 0 ? (
          <SetList
            sets={saved}
            exerciseName={name}
            editable={session!.status !== 'abandoned'}
            waiting={waiting}
            onUpdate={handleUpdateSet}
            onDelete={handleDeleteSet}
            technique={techniqueFor(name)}
          />
        ) : (
          !open && <p className="text-sm text-muted">Sin series aún</p>
        )}
        {previous.length > 0 && (
          <p className="text-sm text-muted">
            Anterior: {previousText(previous)}
          </p>
        )}
        {worthFilming(exercise) && (
          <p className="text-sm text-muted">
            Graba tu primera o segunda serie y analízala: te digo cómo vienes hoy.
          </p>
        )}
        {open && (
          <button
            type="button"
            onClick={() => openSwap(id, 'unavailable')}
            className="min-h-11 self-start text-sm font-medium text-accent"
          >
            ¿No está en tu gym?
          </button>
        )}

        {open && exercise.equipment?.includes('barra') && (
          <WarmupPlan
            exerciseName={name}
            workKg={workKg}
            saved={saved
              .filter((s) => s.is_warmup)
              .map((s) => ({ weightKg: s.weight_kg, reps: s.reps }))}
            disabled={saving}
            onRegister={(step) =>
              handleSaveSet(
                exercise,
                {
                  ...step,
                  rir: null,
                  side: 'both',
                  isWarmup: true,
                  setType: 'normal',
                },
                false,
              )
            }
          />
        )}
      </section>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <div className="flex flex-col gap-2">
        {/* Salir no lo termina: todo lo registrado está guardado y se continúa desde Entreno. */}
        <TitleBar href="/entreno" label="Volver a Entreno">
          {session.template?.name ??
            session.programDayTitle ??
            (session.program_day_id ? 'Entreno del programa' : 'Entreno libre')}
        </TitleBar>
        {!open && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            <span className="rounded-full bg-surface-muted px-2 py-1 text-xs font-medium">
              {session.status === 'abandoned' ? 'Descartada' : 'Terminada'}
            </span>
            {session.started_at && (
              <Elapsed from={session.started_at} to={session.ended_at} />
            )}
            {progress.total > 0 && (
              <span className="ml-auto">{progressText}</span>
            )}
          </div>
        )}
      </div>

      {notice && (
        <p role="alert" className="text-base text-danger">
          {notice}
        </p>
      )}

      {state && SYNC_NOTES[state] && (
        <p role="status" className="rounded-md bg-surface-muted p-3 text-sm text-text">
          {SYNC_NOTES[state]}
        </p>
      )}

      {info && (
        <p aria-live="polite" className="text-base text-success">
          {info}
        </p>
      )}

      {session.coachNote && !summary && (
        <section className="rounded-lg bg-accent-soft p-4">
          <h2 className="text-base font-semibold text-text">
            Nota de tu coach
          </h2>
          <p className="mt-1 text-base text-text">{session.coachNote}</p>
        </section>
      )}

      {summary ? (
        <>
          <SessionSummary summary={summary} />
          {state === 'waiting' && (
            <p role="status" className="text-sm text-muted">
              Guardado en tu teléfono. Se sube cuando vuelva la señal.
            </p>
          )}
          <SessionFeedbackCard onSave={(feedback) => void edit({ feedback })} />
          <Link
            href="/entreno"
            className="flex h-12 items-center justify-center rounded-md text-base font-semibold text-accent"
          >
            Volver a Entreno
          </Link>
        </>
      ) : (
        <>
          {open && (
            <RestTimer
              memory={sessionId!}
              next={next}
              startSignal={timer?.at ?? null}
              restSeconds={timer?.rest}
              manualSeconds={current?.items[0].target_rest_s}
              clock={
                session.started_at && <Elapsed from={session.started_at} />
              }
              status={
                [
                  session.status === 'paused' && 'En pausa',
                  progress.total > 0 && progressText,
                ]
                  .filter(Boolean)
                  .join(' · ') || 'En curso'
              }
              done={progress.total ? progress.done / progress.total : 0}
            />
          )}

          {groups.length === 0 && (
            <div className="rounded-lg bg-surface-muted p-4">
              <p className="text-base text-text">Sin series aún</p>
              {open && (
                <p className="text-sm text-muted">
                  Añade tu primer ejercicio para empezar a registrar.
                </p>
              )}
            </div>
          )}

          {groups.map((group) =>
            group.label ? (
              <div
                key={group.items[0].exercise_id}
                role="group"
                aria-label={group.label}
                className="flex flex-col gap-2 border-l-4 border-accent pl-2"
              >
                <p className="text-sm font-semibold text-text">{group.label}</p>
                {group.items.map((exercise, i) =>
                  exerciseCard(exercise, i === group.items.length - 1),
                )}
              </div>
            ) : (
              exerciseCard(group.items[0], true)
            ),
          )}

          {open && (
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => setAdding(true)}
                className="flex h-12 items-center justify-center gap-2 rounded-md bg-surface-muted px-5 text-sm font-semibold text-text"
              >
                <Plus aria-hidden="true" size={18} />
                Añadir ejercicio
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowCalculators((v) => !v)}
                  className="h-12 min-w-0 flex-1 rounded-md text-sm font-semibold text-accent"
                >
                  {showCalculators ? 'Ocultar calculadoras' : 'Calculadoras'}
                </button>
                <button
                  type="button"
                  onClick={handlePauseResume}
                  className="h-12 min-w-0 flex-1 rounded-md text-sm font-semibold text-accent"
                >
                  {session.status === 'paused' ? 'Reanudar' : 'Pausar'}
                </button>
              </div>
              {showCalculators && (
                <CalculatorSheet
                  onClose={() => setShowCalculators(false)}
                />
              )}
              <button
                type="button"
                onClick={handleFinish}
                className={`flex h-14 items-center justify-center gap-2 rounded-md px-5 text-base font-semibold ${
                  allDone
                    ? 'bg-accent text-on-accent'
                    : 'border border-border-input bg-surface text-text'
                }`}
              >
                <Flag aria-hidden="true" size={20} />
                Terminar sesión
              </button>
              <button
                type="button"
                onClick={handleDiscard}
                className="h-12 rounded-md px-5 text-sm font-semibold text-danger"
              >
                Descartar entreno
              </button>
            </div>
          )}
        </>
      )}

      <SwapExerciseSheet
        open={swap !== null && !swap.searching}
        exerciseId={swap?.id ?? ''}
        reason={swap?.reason ?? 'dislike'}
        excludeIds={exerciseIds}
        chosen={swap?.chosen ?? null}
        onClose={() => setSwap(null)}
        onSelect={chooseSwap}
        onScope={(everywhere) =>
          swap?.chosen && void applySwap(swap.chosen, everywhere)
        }
        onSearch={() => setSwap((s) => s && { ...s, searching: true })}
      />

      <ExerciseSheet
        open={adding || Boolean(swap?.searching)}
        title={adding ? 'Añadir ejercicio' : 'Cambiar ejercicio'}
        excludeIds={exerciseIds}
        onClose={() => {
          setAdding(false);
          setSwap(null);
        }}
        onSelect={(exercise) =>
          adding ? void handleAdd(exercise.id!) : chooseSwap(exercise)
        }
      />
    </main>
  );
}
