'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ExerciseThumb from '../../../../components/ExerciseThumb';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { MoreVertical } from 'lucide-react';
import CalculatorSheet from '../../../../components/CalculatorSheet';
import ExerciseSheet from '../../../../components/ExerciseSheet';
import RestTimer from '../../../../components/RestTimer';
import SessionSummary from '../../../../components/SessionSummary';
import SetList, { type SetPatch } from '../../../../components/SetList';
import SetRow from '../../../../components/SetRow';
import WarmupPlan from '../../../../components/WarmupPlan';
import type {
  PreviousSet,
  SessionDetail,
  SessionExerciseRow,
  SessionSummary as StoreSessionSummary,
  SetRow as StoreSetRow,
} from '../../../../lib/sessions/store';
import type { PlannedSet } from '../../../../lib/programs/types';
import { suggestNext } from '../../../../lib/sessions/suggest';
import { forgetQueuedSet, saveSetOffline } from '../../../../lib/sync/queue';
import { allowsNoLoad, loadText } from '../../../../lib/sessions/load';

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
    <p className="text-sm text-muted">
      Tiempo transcurrido:{' '}
      {hours > 0
        ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}`
        : `${minutes}:${seconds}`}
    </p>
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

function targetText(exercise: SessionExerciseRow): string {
  const parts = [];
  if (exercise.target_sets != null) parts.push(`${exercise.target_sets} series`);
  if (exercise.target_rep_min != null && exercise.target_rep_max != null) {
    parts.push(`${exercise.target_rep_min}–${exercise.target_rep_max} reps`);
  }
  if (exercise.target_rir != null) parts.push(`RIR ${exercise.target_rir}`);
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

  const [session, setSession] = useState<SessionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [summary, setSummary] = useState<StoreSessionSummary | null>(null);
  const [timer, setTimer] = useState<{ at: number; rest: number | null } | null>(
    null,
  );
  const [showCalculators, setShowCalculators] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fieldError, setFieldError] = useState({ key: '', text: '' });
  const [notice, setNotice] = useState('');
  const [menu, setMenu] = useState<string | null>(null);
  /** 'add', el id del ejercicio a cambiar, o null (panel cerrado). */
  const [picking, setPicking] = useState<string | null>(null);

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

  function suggestionFor(exercise: SessionExerciseRow, side: Side) {
    // El programa manda: la siguiente serie prevista, con su peso.
    const planned = exercise.planned_sets ?? [];
    if (planned.length > 0) {
      const done = setsOf(exercise.exercise_id, side).filter(
        (s) => !s.is_warmup,
      ).length;
      const next = planned[done];
      if (!next?.weightKg) return null;
      return {
        weightKg: next.weightKg,
        reps: next.reps,
        reason: `Serie ${done + 1} de ${planned.length} del programa${
          next.amrap ? ': todas las repeticiones buenas que puedas' : ''
        }`,
      };
    }
    return suggestNext({
      previous: (session?.previous?.[exercise.exercise_id] ?? []).filter(
        (s) => s.side === side,
      ),
      target: {
        repMin: exercise.target_rep_min,
        repMax: exercise.target_rep_max,
        rir: exercise.target_rir,
      },
      equipment: exercise.equipment ?? [],
      name: exercise.exercise_name,
    });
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
    const append = (set: StoreSetRow) =>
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
        setNotice(
          'Guardada sin conexión · se sincronizará al recuperar la conexión.',
        );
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

  async function handlePick(exerciseId: string) {
    const target = picking;
    setPicking(null);
    if (!target) return;
    const ok =
      target === 'add'
        ? await change('/exercises', 'POST', { exerciseId })
        : await change(`/exercises/${target}`, 'PATCH', {
            replaceWith: exerciseId,
          });
    if (ok) await refresh();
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
      setSummary(body.summary);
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
        <p className="text-base text-muted">Cargando sesión…</p>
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

  const exerciseIds = groups.flatMap((g) => g.items.map((e) => e.exercise_id));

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
    const workKg =
      suggestionFor(exercise, rows[0])?.weightKg ??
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
            className="flex min-h-12 min-w-0 flex-1 items-center gap-3"
          >
            <ExerciseThumb src={exercise.imageUrl} />
            <h2 className="min-w-0 break-words text-lg font-semibold text-text">
              {name}
            </h2>
          </Link>
          {open && (
            <button
              type="button"
              onClick={() => setMenu((m) => (m === id ? null : id))}
              aria-expanded={menu === id}
              aria-label={`Opciones de ${name}`}
              className="flex h-12 w-10 shrink-0 items-center justify-center rounded-md text-text"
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
                disabled={saved.length > 0}
                onClick={() => {
                  setMenu(null);
                  setPicking(id);
                }}
                className="h-12 flex-1 rounded-md bg-surface text-sm font-semibold text-text disabled:opacity-50"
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
            {saved.length > 0 && (
              <p className="text-sm text-muted">
                Tiene series: bórralas para cambiarlo o quitarlo.
              </p>
            )}
          </div>
        )}
        {exercise.planned_sets && exercise.planned_sets.length > 0 ? (
          <p className="text-sm text-muted">
            Programa: {plannedText(exercise.planned_sets)}
          </p>
        ) : (
          target && <p className="text-sm text-muted">Objetivo: {target}</p>
        )}
        {exercise.notes && (
          <p className="text-sm text-muted">{exercise.notes}</p>
        )}
        {previous.length > 0 && (
          <p className="text-sm text-muted">
            Anterior: {previousText(previous)}
          </p>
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

        {saved.length === 0 ? (
          <p className="text-base text-muted">Sin series aún</p>
        ) : (
          <SetList
            sets={saved}
            exerciseName={name}
            editable={session!.status !== 'abandoned'}
            onUpdate={handleUpdateSet}
            onDelete={(set) => void handleDeleteSet(set)}
          />
        )}

        {open &&
          rows.map((side) => (
            <SetRow
              key={side}
              setNumber={setsOf(id, side).length + 1}
              exerciseName={name}
              side={side}
              lastSet={lastSetOf(id, side)}
              suggestion={suggestionFor(exercise, side)}
              bodyweight={allowsNoLoad(exercise.equipment)}
              disabled={saving}
              fieldError={
                fieldError.key === `${id}:${side}` ? fieldError.text : undefined
              }
              onSave={(value) => handleSaveSet(exercise, value, startRest)}
            />
          ))}
      </section>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="min-w-0 text-2xl font-bold text-text">
          {session.template?.name ??
            (session.program_day_id ? 'Entreno del programa' : 'Entreno libre')}
        </h1>
        <span className="shrink-0 rounded-full bg-surface-muted px-2 py-1 text-xs font-medium text-muted">
          {session.status === 'active'
            ? 'En curso'
            : session.status === 'paused'
              ? 'En pausa'
              : session.status === 'abandoned'
                ? 'Descartada'
                : 'Terminada'}
        </span>
      </div>

      {session.started_at && (
        <Elapsed from={session.started_at} to={session.ended_at} />
      )}

      {notice && (
        <p role="alert" className="text-base text-danger">
          {notice}
        </p>
      )}

      {session.coachNote && (
        <section className="rounded-lg border border-border bg-surface p-4">
          <h2 className="text-base font-semibold text-text">
            Nota de tu coach
          </h2>
          <p className="mt-1 text-base text-text">{session.coachNote}</p>
        </section>
      )}

      {summary ? (
        <SessionSummary summary={summary} />
      ) : (
        <>
          {open && (
            <RestTimer
              startSignal={timer?.at ?? null}
              restSeconds={timer?.rest}
            />
          )}

          {groups.length === 0 && (
            <div className="rounded-lg border border-border bg-surface-muted p-4">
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

          {saving && <p className="text-base text-muted">Guardando…</p>}

          {open && (
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => setPicking('add')}
                className="h-12 rounded-md border border-border-input bg-surface px-5 text-sm font-semibold text-text"
              >
                Añadir ejercicio
              </button>
              <button
                type="button"
                onClick={() => setShowCalculators((v) => !v)}
                className="h-12 rounded-md bg-surface px-5 text-sm font-semibold text-text"
              >
                {showCalculators ? 'Ocultar calculadoras' : 'Calculadoras'}
              </button>
              {showCalculators && (
                <CalculatorSheet
                  onClose={() => setShowCalculators(false)}
                />
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void handlePauseResume()}
                  className="h-12 flex-1 rounded-md bg-surface px-5 text-sm font-semibold text-text"
                >
                  {session.status === 'paused' ? 'Reanudar' : 'Pausar'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleFinish()}
                  className="h-12 flex-1 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
                >
                  Terminar sesión
                </button>
              </div>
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

      <ExerciseSheet
        open={picking !== null}
        title={picking === 'add' ? 'Añadir ejercicio' : 'Cambiar ejercicio'}
        excludeIds={exerciseIds}
        onClose={() => setPicking(null)}
        onSelect={(exercise) => void handlePick(exercise.id!)}
      />
    </main>
  );
}
