'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ExerciseThumb from '../../../../components/ExerciseThumb';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Flag,
  MoreVertical,
  Plus,
} from 'lucide-react';
import CalculatorSheet from '../../../../components/CalculatorSheet';
import ExerciseSheet from '../../../../components/ExerciseSheet';
import RestTimer from '../../../../components/RestTimer';
import SessionFeedbackCard from '../../../../components/SessionFeedbackCard';
import SessionSummary from '../../../../components/SessionSummary';
import SetList, { type SetPatch } from '../../../../components/SetList';
import SetRow, { SAVED_MS } from '../../../../components/SetRow';
import SwapExerciseSheet from '../../../../components/SwapExerciseSheet';
import { useShelf } from '../../../../components/technique/useShelf';
import WarmupPlan from '../../../../components/WarmupPlan';
import type {
  PreviousSet,
  SessionDetail,
  SessionExerciseRow,
  SessionSummary as StoreSessionSummary,
  SetRow as StoreSetRow,
} from '../../../../lib/sessions/store';
import type { PlannedSet } from '../../../../lib/programs/types';
import {
  exerciseProgress,
  prefillSet,
  sessionProgress,
  weightStep,
} from '../../../../lib/sessions/planned';
import type { SwapReason } from '../../../../lib/exercises/alternatives';
import type { ExerciseRow } from '../../../../lib/exercises/search';
import { localSyncQueue } from '../../../../lib/db/dexie';
import { forgetQueuedSet, saveSetOffline } from '../../../../lib/sync/queue';
import { allowsNoLoad, loadText } from '../../../../lib/sessions/load';
import { count } from '../../../../lib/format';
import { techniqueLift } from '../../../../lib/technique/lift';
import { analysisHref, analyzeHref } from '../../../../lib/technique/link';

type Side = 'both' | 'left' | 'right';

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
  set_not_found: 'Esa serie ya no existe.',
  session_not_active: 'Reanuda la sesión para registrar series.',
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
 * Página de sesión en curso (S10, T3, F01).
 * Una tarjeta por ejercicio de la sesión, con series guardadas,
 * captura, calentamiento y sugerencia; se pueden añadir, cambiar y
 * quitar ejercicios. Sin conexión la serie nueva se guarda local
 * (Dexie, T0) y queda en cola de sync (T8); corregir, borrar y
 * cambiar ejercicios necesitan red.
 */
export default function SessionPage() {
  const params = useParams();
  const router = useRouter();
  const sessionId = String(params.id);
  const { sets: analyses, save: saveAnalysis } = useShelf();

  const [session, setSession] = useState<SessionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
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

  const fetchSession = useCallback(async () => {
    const res = await fetch(`/api/sessions/${sessionId}`);
    if (!res.ok) throw new Error('session_load_failed');
    const body = (await res.json()) as { session: SessionDetail };
    return body.session ?? null;
  }, [sessionId]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      setSession(await fetchSession());
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [fetchSession]);

  const refreshTurn = useRef(0);

  /** Recarga sin vaciar la pantalla y sin perder lo pendiente de subir. */
  const refresh = useCallback(async () => {
    // Con red lenta, una respuesta vieja no pisa a la más nueva.
    const turn = ++refreshTurn.current;
    try {
      const next = await fetchSession();
      if (!next || turn !== refreshTurn.current) return;
      setSession((prev) => {
        const known = new Set(next.sets.map((s) => s.client_id));
        const pending = (prev?.sets ?? []).filter(
          (s) => !s.id && !known.has(s.client_id),
        );
        return { ...next, sets: [...next.sets, ...pending] };
      });
    } catch {
      setNotice('No se pudo actualizar la sesión. Recarga la página.');
    }
  }, [fetchSession]);

  useEffect(() => {
    void load();
  }, [load]);

  // Cuando la cola termina de subir, las series dejan de decir «por sincronizar».
  const waiting = Boolean(session?.sets.some((s) => !s.id));
  useEffect(() => {
    if (!waiting) return;
    const onQueue = async () => {
      if ((await localSyncQueue.pendingCount()) === 0) void refresh();
    };
    window.addEventListener('hierro83:sync-queue-changed', onQueue);
    return () =>
      window.removeEventListener('hierro83:sync-queue-changed', onQueue);
  }, [waiting, refresh]);

  const open = session?.status === 'active' || session?.status === 'paused';

  // La pantalla no se apaga durante el entreno, si el teléfono lo permite.
  useEffect(() => {
    if (!open || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let done = false;
    const request = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (done) await next.release();
        else lock = next;
      } catch {
        // Batería baja o permiso denegado: se entrena igual.
      }
    };
    void request();
    document.addEventListener('visibilitychange', request);
    return () => {
      done = true;
      document.removeEventListener('visibilitychange', request);
      void lock?.release().catch(() => {});
    };
  }, [open]);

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
    });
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
        href: analyzeHref({ setClientId: set.client_id, sessionId, ...found, kg }),
        done: false,
      };
    };
  }

  async function handleSaveSet(
    exercise: SessionExerciseRow,
    value: SetValue,
    startRest: boolean,
  ): Promise<boolean> {
    const key = `${exercise.exercise_id}:${value.side}`;
    setFieldError({ key: '', text: '' });
    setNotice('');
    setSaving(true);
    const clientId = crypto.randomUUID();
    const setIndex = setsOf(exercise.exercise_id, value.side).reduce(
      (max, s) => Math.max(max, s.set_index + 1),
      0,
    );
    const rest = () => {
      if (startRest && exercise.target_rest_s !== 0) {
        setTimer({ at: Date.now(), rest: exercise.target_rest_s ?? null });
      }
    };
    const append = (set: StoreSetRow) => {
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
      setSession((prev) =>
        prev
          ? {
              ...prev,
              sets: [
                ...prev.sets.filter((s) => s.client_id !== set.client_id),
                set,
              ],
            }
          : prev,
      );
    };
    try {
      const res = await fetch(`/api/sessions/${sessionId}/sets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          exerciseId: exercise.exercise_id,
          setIndex,
          ...value,
          bodyweight: allowsNoLoad(exercise.equipment),
          clientId,
        }),
      });
      const body = (await res.json()) as {
        set?: StoreSetRow;
        fieldErrors?: Record<string, string[]>;
        error?: string;
      };
      if (!res.ok) {
        const firstField = body.fieldErrors
          ? Object.values(body.fieldErrors)[0]?.[0]
          : undefined;
        setFieldError({
          key,
          text:
            firstField ??
            API_ERRORS[body.error ?? ''] ??
            'No se pudo guardar la serie.',
        });
        return false;
      }
      if (body.set) append(body.set);
      rest();
      void refresh();
      return true;
    } catch {
      // Sin red (T8): la serie se guarda local en Dexie y queda
      // en cola de sync; se muestra en la lista y el temporizador
      // arranca igual. Solo si el guardado local falla, error.
      try {
        await saveSetOffline({
          clientId,
          sessionId,
          exerciseId: exercise.exercise_id,
          setIndex,
          side: value.side,
          weightKg: value.weightKg,
          reps: value.reps,
          rir: value.rir,
          isWarmup: value.isWarmup,
          setType: value.setType,
          bodyweight: allowsNoLoad(exercise.equipment),
        });
        append({
          client_id: clientId,
          session_id: sessionId,
          user_id: session!.user_id,
          exercise_id: exercise.exercise_id,
          set_index: setIndex,
          side: value.side,
          weight_kg: value.weightKg,
          reps: value.reps,
          rir: value.rir,
          is_warmup: value.isWarmup,
          set_type: value.setType,
          notes: '',
        });
        rest();
        return true;
      } catch {
        setFieldError({
          key,
          text: 'Sin conexión: la serie no se guardó. Inténtalo de nuevo.',
        });
        return false;
      }
    } finally {
      setSaving(false);
    }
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

  async function handleUpdateSet(set: StoreSetRow, patch: SetPatch) {
    const ok = await change(`/sets/${set.id}`, 'PATCH', {
      ...patch,
      bodyweight: allowsNoLoad(
        session?.exercises?.find((e) => e.exercise_id === set.exercise_id)
          ?.equipment,
      ),
    });
    if (ok) {
      await forgetQueuedSet(set.client_id).catch(() => {});
      // Su análisis se compara por el peso: que diga el mismo.
      const analysis = analyses.find((a) => a.setClientId === set.client_id);
      if (analysis && patch.weightKg > 0 && analysis.kg !== patch.weightKg) {
        void saveAnalysis({ ...analysis, kg: patch.weightKg });
      }
      await refresh();
    }
    return ok;
  }

  async function handleDeleteSet(set: StoreSetRow) {
    if (!window.confirm(`¿Borrar la serie de ${loadText(set.weight_kg)} × ${set.reps}?`)) {
      return;
    }
    if (await change(`/sets/${set.id}`, 'DELETE')) {
      await forgetQueuedSet(set.client_id).catch(() => {});
      setSession((prev) =>
        prev
          ? { ...prev, sets: prev.sets.filter((s) => s.id !== set.id) }
          : prev,
      );
      await refresh();
    }
  }

  async function handleRemoveExercise(exerciseId: string) {
    setMenu(null);
    if (await change(`/exercises/${exerciseId}`, 'DELETE')) await refresh();
  }

  async function handleAdd(exerciseId: string) {
    setAdding(false);
    if (await change('/exercises', 'POST', { exerciseId })) await refresh();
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
    await refresh();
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

  async function handlePauseResume() {
    if (!session) return;
    const action = session.status === 'paused' ? 'resume' : 'pause';
    if (await change('/pause', 'POST', { action })) await refresh();
  }

  async function handleFinish() {
    setNotice('');
    try {
      const res = await fetch(`/api/sessions/${sessionId}/finish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (!res.ok) throw new Error('session_finish_failed');
      const body = (await res.json()) as {
        session: SessionDetail;
        summary: StoreSessionSummary;
      };
      setSession((prev) => (prev ? { ...prev, ...body.session } : prev));
      setResult(body.summary);
      // Trae los récords ya recalculados.
      void refresh();
      window.scrollTo({ top: 0 });
    } catch {
      setNotice('No se pudo terminar la sesión.');
    }
  }

  async function handleDiscard() {
    if (
      !window.confirm(
        '¿Descartar este entreno? No contará como entreno terminado.',
      )
    ) {
      return;
    }
    if (await change('/discard', 'POST')) router.push('/entreno');
  }

  if (loading) {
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

  if (error || !session) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
        <h1 className="text-2xl font-bold text-text">Sesión</h1>
        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="text-base text-text">
            No se pudo cargar la sesión.
          </p>
          <button
            type="button"
            onClick={() => void load()}
            className="mt-3 h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
          >
            Reintentar
          </button>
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
                    pending: !last.id,
                  }
                }
                exerciseName={name}
                side={side}
                lastSet={lastSetOf(id, side)}
                prefill={prefillFor(exercise, side)}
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
            onUpdate={handleUpdateSet}
            onDelete={(set) => void handleDeleteSet(set)}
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
              void handleSaveSet(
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
        <h1 className="min-w-0 break-words text-3xl font-extrabold text-text">
          {session.template?.name ??
            session.programDayTitle ??
            (session.program_day_id ? 'Entreno del programa' : 'Entreno libre')}
        </h1>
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
          <SessionFeedbackCard sessionId={sessionId} />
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
              memory={sessionId}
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
                  onClick={() => void handlePauseResume()}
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
                onClick={() => void handleFinish()}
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
                onClick={() => void handleDiscard()}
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
