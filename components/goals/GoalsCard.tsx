'use client';

import { Target } from 'lucide-react';
import { useEffect, useState } from 'react';
import { count, num } from '../../lib/format';
import { GOAL_EVIDENCE, GOAL_REASONS } from '../../lib/goals/evidence';
import { goalText, longDate, remaining, timeLeft } from '../../lib/goals/text';
import { LIFT_NAME, LIFTS, type Goal, type GoalsState, type GoalView, type Lift } from '../../lib/goals/types';
import { dots } from '../../lib/stats/powerlifting';
import LineChart from '../LineChart';
import ReasonList from '../planner/ReasonList';
import { PRIMARY, SECONDARY } from '../technique/styles';
import { askFor, viewOwner } from '../../lib/offline/view';
import CopyNote from '../session/CopyNote';
import { useSavedFirst } from '../useSavedFirst';
import { useSex } from '../useSex';
import GoalBadge from './GoalBadge';
import GoalForm from './GoalForm';
import GoalMeter from './GoalMeter';

const CARD = 'flex flex-col gap-4 rounded-lg border border-border bg-surface p-4';
const SUMMARY = 'flex min-h-12 cursor-pointer items-center text-sm font-semibold text-accent';
/** Cuántas había la última vez: el espacio que se aparta mientras cargan, para que nada brinque. */
const COUNT_KEY = 'h83-metas-n';

const askGoals = () => askFor<GoalsState>('/api/goals');

/** En Progreso: ponerlas, ver cómo van, cambiarlas y quitarlas. `onRoom`: ya se sabe cuánto ocupa. */
export default function GoalsCard({ onRoom }: { onRoom: () => void }) {
  const { body: state, status, load, show } = useSavedFirst('metas', askGoals);
  const [rows, setRows] = useState(0);
  const [form, setForm] = useState<Lift | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [said, setSaid] = useState('');

  const known = state?.goals.length;
  useEffect(() => {
    if (known === undefined) return;
    try {
      window.localStorage.setItem(COUNT_KEY, String(known));
    } catch {
      // Sin almacenamiento, la próxima vez se aparta lo de una.
    }
  }, [known]);
  useEffect(() => {
    try {
      const before = window.localStorage.getItem(COUNT_KEY);
      setRows(Math.min(3, Number(before) || 0));
      if (before !== null) onRoom();
    } catch {
      // Se aparta lo de una tarjeta sin metas.
    }
  }, [onRoom]);
  const settled = known !== undefined || status === 'error';
  useEffect(() => {
    if (settled) onRoom();
  }, [settled, onRoom]);

  /** Guarda o quita; contesta si se pudo. */
  async function send(method: 'PUT' | 'DELETE', path: string, body?: object): Promise<boolean> {
    setBusy(true);
    setError('');
    setSaid('');
    const owner = viewOwner();
    try {
      const response = await fetch(path, {
        method,
        ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
      });
      if (response.status === 400) {
        setError('No se aceptó: revisa los kilos y la fecha.');
        return false;
      }
      if (!response.ok) throw new Error(`http_${response.status}`);
      show((await response.json()) as GoalsState, owner);
      return true;
    } catch {
      setError('No se pudo guardar. Revisa tu internet e inténtalo otra vez.');
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function save(goal: Pick<Goal, 'lift' | 'targetKg' | 'dueOn'>) {
    if (!(await send('PUT', '/api/goals', goal))) return;
    setForm(null);
    setSaid(`Meta guardada: ${LIFT_NAME[goal.lift].toLowerCase()}, ${num(goal.targetKg, 1)} kg.`);
  }
  async function remove(lift: Lift) {
    if (!window.confirm(`¿Quitar tu meta de ${LIFT_NAME[lift].toLowerCase()}? Tus entrenos no se tocan.`)) return;
    if (await send('DELETE', `/api/goals?lift=${lift}`)) setSaid(`Quitaste tu meta de ${LIFT_NAME[lift].toLowerCase()}.`);
  }
  function open(what: Lift | 'new' | null) {
    setError('');
    setSaid('');
    setForm(what);
  }

  /** Con lo guardado se ven, pero no se cambian: pueden ser de hace días. */
  const locked = busy || status !== 'fresh';
  const free = LIFTS.filter((lift) => !state?.goals.some((goal) => goal.lift === lift));
  return (
    <section id="metas" aria-label="Tus metas" className={CARD}>
      <h2 className="flex items-center gap-2 text-lg font-bold text-text">
        <Target aria-hidden="true" className="h-5 w-5 text-accent" />
        Tus metas
      </h2>
      {!state ? (
        status === 'error' ? (
          <>
            <p className="text-base text-text">No se pudieron cargar tus metas.</p>
            <button type="button" onClick={() => void load()} className={SECONDARY}>
              Reintentar
            </button>
          </>
        ) : (
          <div role="status" className="flex flex-col gap-4">
            <span className="sr-only">Cargando…</span>
            {Array.from({ length: rows }, (_, i) => (
              <div key={i} className="h-56 animate-pulse rounded-md bg-surface-muted" />
            ))}
            <div className={`${rows ? 'h-12' : 'h-[7.5rem]'} animate-pulse rounded-md bg-surface-muted`} />
          </div>
        )
      ) : (
        <>
          {status === 'old' && <CopyNote />}
          <p role="status" className="text-base text-text empty:hidden">
            {said}
          </p>
          {!state.goals.length && form === null && (
            <p className="text-base text-muted">
              Elige cuánto quieres levantar y para cuándo. Con cada entreno verás si vas a tiempo.
            </p>
          )}
          {state.goals.map((goal) =>
            form === goal.lift ? (
              <div key={goal.lift}>
                <h3 className="pb-2 text-base font-bold text-text">{LIFT_NAME[goal.lift]}</h3>
                <GoalForm
                  state={state}
                  lifts={[goal.lift]}
                  // Tras cumplirla empieza de cero: el mismo peso ya no es meta.
                  goal={goal.state === 'done' ? undefined : goal}
                  busy={busy}
                  error={error}
                  onSave={(next) => void save(next)}
                  onCancel={() => open(null)}
                />
              </div>
            ) : (
              <GoalRow
                key={goal.lift}
                goal={goal}
                state={state}
                busy={locked}
                onEdit={() => open(goal.lift)}
                onRemove={() => void remove(goal.lift)}
              />
            ),
          )}
          {form === 'new' ? (
            <GoalForm state={state} lifts={free} busy={busy} error={error} onSave={(goal) => void save(goal)} onCancel={() => open(null)} />
          ) : (
            <>
              {error && form === null && (
                <p role="alert" className="text-base text-danger">
                  {error}
                </p>
              )}
              {free.length > 0 && (
                <button type="button" disabled={locked} onClick={() => open('new')} className={state.goals.length ? SECONDARY : PRIMARY}>
                  {state.goals.length ? 'Poner otra meta' : 'Poner una meta'}
                </button>
              )}
            </>
          )}
          {(state.goals.length > 0 || form !== null) && (
            <details>
              <summary className={SUMMARY}>De dónde salen estos números</summary>
              <ReasonList reasons={GOAL_REASONS} studies={GOAL_EVIDENCE} />
            </details>
          )}
        </>
      )}
    </section>
  );
}

function GoalRow({
  goal,
  state,
  busy,
  onEdit,
  onRemove,
}: {
  goal: GoalView;
  state: GoalsState;
  busy: boolean;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const [sex] = useSex();
  const { today, bodyweightKg } = state;
  const { lift, targetKg, dueOn, nowKg, start, points, days } = goal;
  const level = nowKg !== null && bodyweightKg !== null ? dots(nowKg, bodyweightKg, sex) : null;
  const left = remaining(goal, level, today);
  const over = goal.state === 'done' || goal.state === 'expired';
  return (
    <article aria-label={`Meta de ${LIFT_NAME[lift].toLowerCase()}`} className="flex flex-col gap-2 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h3 className="text-base font-bold text-text">{LIFT_NAME[lift]}</h3>
        <GoalBadge state={goal.state} />
      </div>
      <p className="text-base text-text">
        <strong className="numeric text-2xl">{num(targetKg, 1)} kg</strong> para el {longDate(dueOn, today)}
        {!over && <span className="text-muted"> · {today === dueOn ? 'es hoy' : `faltan ${timeLeft(today, dueOn)}`}</span>}
      </p>
      <GoalMeter goal={goal} ends />
      <p className="text-base text-text">{goalText(goal, today)}</p>
      {over && (
        <button type="button" disabled={busy} onClick={onEdit} className={SECONDARY}>
          Poner la siguiente
        </button>
      )}
      <details>
        <summary className={SUMMARY}>Ver cómo va</summary>
        <div className="flex flex-col gap-3">
          <LineChart
            title="Máximo estimado"
            points={points}
            path={start && start.date < dueOn ? { from: start, to: { date: dueOn, kg: targetKg } } : undefined}
          />
          <p className="text-base text-text">
            La entrenaste {days ? count(days, 'día', 'días') : 'cero días'} en las últimas 4 semanas: eso es lo que depende de ti.
          </p>
          {left && <p className="text-base text-text">{left}</p>}
          {lift === 'bench' && (
            <p className="text-sm text-muted">La banca se estima sin pausa controlada: no es tu máximo de competencia.</p>
          )}
          <div className="grid grid-cols-2 gap-3">
            <button type="button" disabled={busy} onClick={onEdit} className={SECONDARY}>
              Cambiar
            </button>
            <button type="button" disabled={busy} onClick={onRemove} className={SECONDARY}>
              Quitar
            </button>
          </div>
        </div>
      </details>
    </article>
  );
}
