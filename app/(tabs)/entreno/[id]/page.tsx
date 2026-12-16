'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import CalculatorSheet from '../../../../components/CalculatorSheet';
import RestTimer from '../../../../components/RestTimer';
import SessionSummary from '../../../../components/SessionSummary';
import SetRow from '../../../../components/SetRow';
import type { SessionDetail, SessionSummary as StoreSessionSummary, SetRow as StoreSetRow } from '../../../../lib/sessions/store';
import { saveSetOffline } from '../../../../lib/sync/queue';
import type { TemplateExerciseRow } from '../../../../lib/templates/types';

/**
 * Página de sesión en curso (S10, T3, F01).
 * Carga la sesión con sus series y su plantilla, registra
 * series con SetRow (autofill desde la última vez), arranca
 * el RestTimer al guardar cada serie, y termina con resumen
 * vs la última vez. Estados: loading, error con reintento,
 * empty ("Sin series aún"), filled y finished. Sin conexión
 * la serie se guarda local (Dexie, T0) y queda en cola de
 * sync (T8); aquí el guardado es a la API cuando hay red.
 */
export default function SessionPage() {
  const params = useParams();
  const sessionId = String(params.id);

  const [session, setSession] = useState<SessionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [summary, setSummary] = useState<StoreSessionSummary | null>(null);
  const [timerSignal, setTimerSignal] = useState<number | null>(null);
  const [showCalculators, setShowCalculators] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fieldError, setFieldError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const res = await fetch(`/api/sessions/${sessionId}`);
      if (!res.ok) throw new Error('session_load_failed');
      const body = (await res.json()) as { session: SessionDetail };
      setSession(body.session ?? null);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    void load();
  }, [load]);

  const exercises = useMemo(
    () =>
      [...(session?.template?.exercises ?? [])].sort(
        (a, b) => a.position - b.position,
      ),
    [session],
  );

  function setsOf(exerciseId: string, side?: string): StoreSetRow[] {
    return (session?.sets ?? []).filter(
      (s) =>
        s.exercise_id === exerciseId && (side ? s.side === side : true),
    );
  }

  function lastSetOf(
    exercise: TemplateExerciseRow,
    side: 'both' | 'left' | 'right',
  ): { weightKg: number; reps: number; rir: number | null } | null {
    const saved = setsOf(exercise.exercise_id, side);
    const lastSaved = saved[saved.length - 1];
    if (lastSaved) {
      return {
        weightKg: lastSaved.weight_kg,
        reps: lastSaved.reps,
        rir: lastSaved.rir ?? null,
      };
    }
    return session?.lastSets[exercise.exercise_id] ?? null;
  }

  async function handleSaveSet(
    exercise: TemplateExerciseRow,
    side: 'both' | 'left' | 'right',
    value: {
      weightKg: number;
      reps: number;
      rir: number | null;
      side: 'both' | 'left' | 'right';
      isWarmup: boolean;
    },
  ) {
    setFieldError('');
    setNotice('');
    setSaving(true);
    const clientId = crypto.randomUUID();
    const setIndex = setsOf(exercise.exercise_id, side).length;
    try {
      const res = await fetch(`/api/sessions/${sessionId}/sets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          exerciseId: exercise.exercise_id,
          setIndex,
          side: value.side,
          weightKg: value.weightKg,
          reps: value.reps,
          rir: value.rir,
          isWarmup: value.isWarmup,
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
        setFieldError(firstField ?? 'No se pudo guardar la serie.');
        return;
      }
      await load();
      setTimerSignal(Date.now());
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
        });
        setSession((prev) =>
          prev
            ? {
                ...prev,
                sets: [
                  ...prev.sets,
                  {
                    client_id: clientId,
                    session_id: sessionId,
                    user_id: prev.user_id,
                    exercise_id: exercise.exercise_id,
                    set_index: setIndex,
                    side: value.side,
                    weight_kg: value.weightKg,
                    reps: value.reps,
                    rir: value.rir ?? null,
                    is_warmup: value.isWarmup,
                    notes: '',
                  } satisfies StoreSetRow,
                ],
              }
            : prev,
        );
        setNotice(
          'Guardada sin conexión · se sincronizará al recuperar la conexión.',
        );
        setTimerSignal(Date.now());
      } catch {
        setFieldError(
          'Sin conexión: la serie no se guardó. Inténtalo de nuevo.',
        );
      }
    } finally {
      setSaving(false);
    }
  }

  async function handlePauseResume() {
    if (!session) return;
    const action = session.status === 'paused' ? 'resume' : 'pause';
    const res = await fetch(`/api/sessions/${sessionId}/pause`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    if (res.ok) await load();
    else setNotice('No se pudo cambiar el estado de la sesión.');
  }

  async function handleFinish() {
    const res = await fetch(`/api/sessions/${sessionId}/finish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    if (!res.ok) {
      setNotice('No se pudo terminar la sesión.');
      return;
    }
    const body = (await res.json()) as {
      session: SessionDetail;
      summary: StoreSessionSummary;
    };
    setSession(body.session);
    setSummary(body.summary);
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

  const isFinished = session.status === 'completed';

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-text">
          {session.template?.name ?? 'Sesión sin plantilla'}
        </h1>
        <span className="rounded-full bg-surface-muted px-2 py-1 text-xs font-medium text-muted">
          {session.status === 'active'
            ? 'En curso'
            : session.status === 'paused'
              ? 'En pausa'
              : 'Terminada'}
        </span>
      </div>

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
          <RestTimer startSignal={timerSignal} />

          {exercises.length === 0 ? (
            <div className="rounded-lg border border-border bg-surface-muted p-4">
              <p className="text-base text-text">Sin series aún</p>
              <p className="text-sm text-muted">
                Esta sesión no tiene plantilla: elige una plantilla en
                Entreno para empezar.
              </p>
            </div>
          ) : (
            exercises.map((exercise) => {
              // Unilateral: dos filas independientes, izquierda y derecha.
              const exerciseIsUnilateral = Boolean(
                (exercise as unknown as { unilateral?: boolean }).unilateral,
              );
              const rows: Array<'both' | 'left' | 'right'> =
                exerciseIsUnilateral ? ['left', 'right'] : ['both'];
              const saved = setsOf(exercise.exercise_id);
              return (
                <section
                  key={exercise.exercise_id}
                  aria-label={exercise.exercise_name ?? exercise.exercise_id}
                  className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4"
                >
                  <h2 className="text-lg font-semibold text-text">
                    {exercise.exercise_name ?? exercise.exercise_id}
                  </h2>
                  <p className="text-sm text-muted">
                    {exercise.target_sets != null
                      ? `${exercise.target_sets} series`
                      : 'Series'}{' '}
                    {exercise.target_rep_min != null &&
                    exercise.target_rep_max != null
                      ? `· ${exercise.target_rep_min}–${exercise.target_rep_max} reps`
                      : ''}
                    {exercise.target_rir != null
                      ? ` · RIR ${exercise.target_rir}`
                      : ''}
                  </p>

                  {saved.length === 0 && (
                    <p className="text-base text-muted">Sin series aún</p>
                  )}
                  {saved.length > 0 && (
                    <ul className="flex flex-col gap-1">
                      {saved.map((s, i) => (
                        <li key={s.id ?? `${s.client_id}-${i}`} className="text-base text-text">
                          Serie {i + 1}: {s.weight_kg} kg × {s.reps}
                          {s.rir != null ? ` · RIR ${s.rir}` : ''}
                          {s.is_warmup ? ' · Calentamiento' : ''}
                          {s.side !== 'both' ? ` · ${s.side === 'left' ? 'Izquierda' : 'Derecha'}` : ''}
                        </li>
                      ))}
                    </ul>
                  )}

                  {!isFinished &&
                    rows.map((side) => (
                      <SetRow
                        key={side}
                        setNumber={setsOf(exercise.exercise_id, side).length + 1}
                        exerciseName={
                          exercise.exercise_name ?? exercise.exercise_id
                        }
                        side={side}
                        lastSet={lastSetOf(exercise, side)}
                        fieldError={fieldError || undefined}
                        onSave={(value) =>
                          void handleSaveSet(exercise, side, value)
                        }
                      />
                    ))}
                </section>
              );
            })
          )}

          {saving && <p className="text-base text-muted">Guardando serie…</p>}

          {!isFinished && (
            <div className="flex flex-col gap-2">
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
            </div>
          )}
        </>
      )}
    </main>
  );
}
