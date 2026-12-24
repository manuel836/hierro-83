'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import FoodSearch from '../../../components/FoodSearch';
import MacroBar from '../../../components/MacroBar';
import SavedMeals from '../../../components/SavedMeals';
import TargetsEditor from '../../../components/TargetsEditor';
import { gramsFor, type FoodRow } from '../../../lib/foods/search';
import type { NutritionTarget, TargetsByDay } from '../../../lib/foods/store';
import type { FoodLogDetail, WeekSummary } from '../../../lib/nutrition/store';
import { dayStatus, type MacroTotals } from '../../../lib/nutrition/totals';
import type { Meal } from '../../../lib/validation/nutrition';
import type { AppliesTo, FoodCreateInput } from '../../../lib/validation/food';

const MEAL_ORDER: Meal[] = [
  'desayuno',
  'comida',
  'pre-entreno',
  'cena',
  'snack',
  'otro',
];

const MEAL_LABELS: Record<Meal, string> = {
  desayuno: 'Desayuno',
  comida: 'Comida',
  'pre-entreno': 'Pre-entreno',
  cena: 'Cena',
  snack: 'Snack',
  otro: 'Otro',
};

const TARGET_LABELS: Record<AppliesTo, string> = {
  default: 'Normal',
  training: 'Entreno',
  rest: 'Descanso',
};

const UNDO_MS = 6000;

const FALLBACK: NutritionTarget = { kcal: 2600, proteinG: 200, carbsG: 270, fatG: 80 };

/** Fecha de hoy en America/Mexico_City, formato YYYY-MM-DD. */
function todayLocal(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
  }).format(new Date());
}

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

interface DayResponse {
  date: string;
  logs: FoodLogDetail[];
  totals: MacroTotals;
  dayType?: AppliesTo;
}

/** Media de los últimos 7 días con registro. Si no carga, se puede reintentar. */
function WeeklySummary({ date, version }: { date: string; version: number }) {
  const [week, setWeek] = useState<WeekSummary | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setFailed(false);
    fetch(`/api/nutrition/summary?date=${date}`)
      .then(async (res) => {
        const body = (await res.json()) as WeekSummary;
        if (!res.ok || typeof body.daysCounted !== 'number') throw new Error('summary_failed');
        if (active) setWeek(body);
      })
      .catch(() => {
        if (!active) return;
        setWeek(null);
        setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [date, version, retry]);

  return (
    <section
      aria-label="Promedio reciente"
      className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4"
    >
      <h2 className="text-lg font-semibold text-text">Promedio reciente</h2>
      {failed ? (
        <>
          <p className="text-sm text-muted">No se pudo calcular el promedio.</p>
          <button
            type="button"
            onClick={() => setRetry((n) => n + 1)}
            className="h-12 rounded-md border border-border-input px-4 text-sm font-semibold text-text"
          >
            Reintentar
          </button>
        </>
      ) : week === null ? (
        <p className="text-sm text-muted">Calculando…</p>
      ) : week.daysCounted === 0 ? (
        <p className="text-sm text-muted">Todavía no hay días con registro.</p>
      ) : (
        <>
          <p className="text-base text-text">
            {Math.round(week.mean.kcal)} kcal · P {Math.round(week.mean.proteinG)} g al día
          </p>
          <p className="text-sm text-muted">
            Días con registro contados: {week.daysCounted} (máximo 7).
          </p>
        </>
      )}
    </section>
  );
}

/**
 * Página de nutrición — diario por comida (S14, T6; F02).
 * MacroBar con totales frente al objetivo del tipo de día, diario
 * agrupado por comida, FoodSearch, comidas guardadas y objetivos. Un
 * día sin registros dice "Sin registros hoy", nunca 0 kcal como estado.
 * La corrección de porción recalcula los macros en el servidor (PATCH).
 */
export default function NutricionPage() {
  const [date, setDate] = useState(todayLocal);
  const [logs, setLogs] = useState<FoodLogDetail[]>([]);
  const [totals, setTotals] = useState<MacroTotals>({
    kcal: 0,
    proteinG: 0,
    carbsG: 0,
    fatG: 0,
  });
  const [targets, setTargets] = useState<TargetsByDay>({
    default: FALLBACK,
    training: FALLBACK,
    rest: FALLBACK,
  });
  const [suggested, setSuggested] = useState<AppliesTo>('default');
  /** Elección manual del objetivo, por fecha. */
  const [chosen, setChosen] = useState<Record<string, AppliesTo>>({});
  const [foods, setFoods] = useState<FoodRow[]>([]);
  const [meal, setMeal] = useState<Meal>('desayuno');
  const [favorites, setFavorites] = useState<string[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [actionError, setActionError] = useState('');
  const [editing, setEditing] = useState<Record<string, string>>({});
  /** Registro cuya corrección no es una cantidad válida. */
  const [badServings, setBadServings] = useState('');
  const [deleted, setDeleted] = useState<Array<{ id: string; name: string }>>([]);
  const [showTargets, setShowTargets] = useState(false);
  const [version, setVersion] = useState(0);
  const latest = useRef(date);
  /** clientIds de intentos que fallaron, por registro repetible. */
  const failed = useRef(new Map<string, string[]>());
  const undoTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const wasToday = useRef(true);
  latest.current = date;

  const load = useCallback(async (day: string, silent = false) => {
    if (!silent) setLoading(true);
    setError(false);
    try {
      const [dayRes, foodsRes, targetRes] = await Promise.all([
        fetch(`/api/nutrition/${day}`),
        fetch('/api/foods'),
        fetch('/api/nutrition/targets'),
      ]);
      if (!dayRes.ok || !foodsRes.ok || !targetRes.ok) {
        throw new Error('nutrition_load_failed');
      }
      const dayBody = (await dayRes.json()) as DayResponse;
      const foodsBody = (await foodsRes.json()) as {
        foods: FoodRow[];
        favoriteIds?: string[];
        recentIds?: string[];
      };
      const targetBody = (await targetRes.json()) as {
        targets?: TargetsByDay;
        target?: NutritionTarget;
      };
      if (latest.current !== day) return;
      const single = targetBody.target ?? FALLBACK;
      setLogs(dayBody.logs ?? []);
      setTotals(dayBody.totals);
      setSuggested(targetBody.targets ? (dayBody.dayType ?? 'default') : 'default');
      setTargets(targetBody.targets ?? { default: single, training: single, rest: single });
      setFoods(foodsBody.foods ?? []);
      setFavorites(foodsBody.favoriteIds ?? []);
      setRecentIds(foodsBody.recentIds ?? []);
    } catch {
      if (latest.current === day) setError(true);
    } finally {
      if (latest.current === day) setLoading(false);
    }
  }, []);

  useEffect(() => {
    wasToday.current = date === todayLocal();
    setActionError('');
    void load(date);
  }, [date, load]);

  // La app puede volver al frente al día siguiente sin recargarse.
  useEffect(() => {
    function onVisible() {
      if (document.visibilityState === 'visible' && wasToday.current) setDate(todayLocal());
    }
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  const refresh = useCallback(async () => {
    setVersion((v) => v + 1);
    await load(latest.current, true);
  }, [load]);

  const targetType = chosen[date] ?? suggested;
  const target = targets[targetType];
  const status = dayStatus(totals, target);

  const grouped = useMemo(() => {
    const map = new Map<Meal, FoodLogDetail[]>();
    for (const log of logs) {
      const list = map.get(log.meal) ?? [];
      list.push(log);
      map.set(log.meal, list);
    }
    return MEAL_ORDER.filter((m) => map.has(m)).map((m) => ({
      meal: m,
      logs: map.get(m) ?? [],
    }));
  }, [logs]);

  /**
   * Envía un cambio; avisa si falla y devuelve la respuesta si salió bien.
   * La respuesta con el error `expected` también se devuelve, sin avisar.
   */
  async function send(
    url: string,
    method: string,
    body?: object,
    expected?: string,
  ): Promise<Response | null> {
    setActionError('');
    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (res.ok) return res;
      if (expected && ((await res.clone().json()) as { error?: string }).error === expected) {
        return res;
      }
    } catch {
      // Sin conexión: mismo aviso que un error del servidor.
    }
    setActionError('No se pudo guardar el cambio. Inténtalo otra vez.');
    return null;
  }

  async function handleSelect(food: FoodRow, servings: number) {
    // Solo un intento ya fallido presta su clientId; uno en curso es otro registro.
    const key = `${date}:${meal}:${food.id}:${servings}`;
    let clientId = failed.current.get(key)?.shift() ?? crypto.randomUUID();
    const post = (expected?: string) =>
      send(
        '/api/nutrition/log',
        'POST',
        { foodId: food.id, logDate: date, meal, servings, clientId },
        expected,
      );
    let res = await post('log_deleted');
    if (res && !res.ok) {
      clientId = crypto.randomUUID();
      res = await post();
    }
    if (!res) {
      failed.current.set(key, [...(failed.current.get(key) ?? []), clientId]);
      return;
    }
    await refresh();
  }

  async function handleCreate(input: FoodCreateInput): Promise<FoodRow | null> {
    const res = await send('/api/foods', 'POST', input);
    if (!res) return null;
    const { food } = (await res.json()) as { food: FoodRow };
    await refresh();
    return food;
  }

  async function handlePatch(logId: string) {
    if (editing[logId] === undefined) return;
    const servings = Number(editing[logId]);
    if (!(servings >= 0.01 && servings <= 100)) {
      setBadServings(logId);
      return;
    }
    setBadServings('');
    if (!(await send(`/api/nutrition/log/${logId}`, 'PATCH', { servings }))) return;
    setEditing((prev) => {
      const next = { ...prev };
      delete next[logId];
      return next;
    });
    await refresh();
  }

  async function handleDelete(log: FoodLogDetail) {
    if (!(await send(`/api/nutrition/log/${log.id}`, 'DELETE'))) return;
    setDeleted((prev) => [...prev, { id: log.id, name: log.foodName }]);
    undoTimers.current.set(
      log.id,
      setTimeout(() => setDeleted((prev) => prev.filter((d) => d.id !== log.id)), UNDO_MS),
    );
    await refresh();
  }

  async function handleUndo(logId: string) {
    // Sin temporizador, el aviso sigue ahí si la restauración falla.
    clearTimeout(undoTimers.current.get(logId));
    if (!(await send(`/api/nutrition/log/${logId}/restore`, 'POST'))) return;
    setDeleted((prev) => prev.filter((d) => d.id !== logId));
    await refresh();
  }

  async function toggleFavorite(foodId: string) {
    const was = favorites.includes(foodId);
    const flip = (on: boolean) =>
      setFavorites((prev) =>
        on ? [...prev.filter((id) => id !== foodId), foodId] : prev.filter((id) => id !== foodId),
      );
    flip(!was);
    if (!(await send(`/api/foods/${foodId}/favorite`, was ? 'DELETE' : 'POST'))) flip(was);
  }

  function gramsLabel(log: FoodLogDetail): string {
    const food = foods.find((f) => f.id === log.foodId);
    return food ? ` · ${gramsFor(log.servings, Number(food.serving_g))} g` : '';
  }

  const dateLabel = new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(`${date}T12:00:00Z`));

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-text">Nutrición</h1>
        <div className="flex gap-2">
          <button
            type="button"
            aria-label="Día anterior"
            onClick={() => setDate((d) => shiftDate(d, -1))}
            className="h-12 w-12 rounded-md border border-border-input bg-surface text-base font-semibold text-text"
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Día siguiente"
            onClick={() => setDate((d) => shiftDate(d, 1))}
            className="h-12 w-12 rounded-md border border-border-input bg-surface text-base font-semibold text-text"
          >
            ›
          </button>
        </div>
      </div>
      <p className="text-base text-muted first-letter:uppercase">{dateLabel}</p>

      {loading ? (
        <p className="text-base text-muted">Cargando diario…</p>
      ) : error ? (
        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="text-base text-text">
            No se pudo cargar el diario.
          </p>
          {actionError && (
            <p role="alert" className="text-base text-danger">
              {actionError}
            </p>
          )}
          <button
            type="button"
            onClick={() => void load(date)}
            className="mt-3 h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
          >
            Reintentar
          </button>
        </div>
      ) : (
        <>
          <MacroBar
            totals={totals}
            target={target}
            status={status}
            isToday={date === todayLocal()}
            targetLabel={`${TARGET_LABELS[targetType]}${
              chosen[date]
                ? ' (elegido por ti)'
                : suggested === 'training'
                  ? ' (hay un entreno terminado)'
                  : suggested === 'rest'
                    ? ' (día sin entreno)'
                    : ''
            }`}
          />

          <div className="flex flex-col gap-2">
            <label className="flex flex-col gap-2">
              <span className="text-sm font-semibold text-text">Tipo de día</span>
              <select
                value={targetType}
                onChange={(e) =>
                  setChosen((prev) => ({ ...prev, [date]: e.target.value as AppliesTo }))
                }
                className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
              >
                {(Object.keys(TARGET_LABELS) as AppliesTo[]).map((key) => (
                  <option key={key} value={key}>
                    {TARGET_LABELS[key]}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              aria-expanded={showTargets}
              onClick={() => setShowTargets((v) => !v)}
              className="h-12 rounded-md border border-border-input bg-surface px-4 text-sm font-semibold text-text"
            >
              {showTargets ? 'Cerrar objetivos' : 'Editar objetivos'}
            </button>
            {showTargets && (
              <TargetsEditor
                targets={targets}
                labels={TARGET_LABELS}
                initial={targetType}
                onSaved={() => void refresh()}
              />
            )}
          </div>

          {actionError && (
            <p role="alert" className="text-base text-danger">
              {actionError}
            </p>
          )}

          {logs.length === 0 ? (
            <div className="rounded-lg border border-border bg-surface-muted p-4">
              <p className="text-base text-text">
                {date === todayLocal() ? 'Sin registros hoy' : 'Sin registros este día'}
              </p>
              <p className="text-sm text-muted">
                Añade tu primera comida para ver tus macros frente a tu
                objetivo.
              </p>
            </div>
          ) : (
            grouped.map(({ meal: m, logs: mealLogs }) => (
              <section
                key={m}
                aria-label={MEAL_LABELS[m]}
                className="flex flex-col gap-2"
              >
                <h2 className="text-lg font-semibold text-text">
                  {MEAL_LABELS[m]}
                </h2>
                <ul className="flex flex-col gap-2">
                  {mealLogs.map((log) => (
                    <li
                      key={log.id}
                      className="rounded-lg border border-border bg-surface p-4"
                    >
                      <p className="text-base font-semibold text-text">
                        {log.foodName}
                      </p>
                      <p className="text-sm text-muted">
                        {log.servings} {log.servings === 1 ? 'porción' : 'porciones'} ·{' '}
                        {log.kcal} kcal
                        {gramsLabel(log)} · P {log.proteinG} g · C {log.carbsG} g · G{' '}
                        {log.fatG} g
                      </p>
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <label className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-text">
                            Porciones
                          </span>
                          <input
                            type="number"
                            inputMode="decimal"
                            min={0.25}
                            step={0.25}
                            value={editing[log.id] ?? log.servings}
                            onChange={(e) => {
                              setBadServings('');
                              setEditing((prev) => ({
                                ...prev,
                                [log.id]: e.target.value,
                              }));
                            }}
                            aria-label={`Porciones de ${log.foodName}`}
                            className="h-12 w-24 rounded-md border border-border-input bg-surface px-3 text-base text-text"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => void handlePatch(log.id)}
                          className="h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
                        >
                          Corregir
                        </button>
                        <button
                          type="button"
                          aria-label={`Borrar ${log.foodName}`}
                          onClick={() => void handleDelete(log)}
                          className="ml-auto flex h-12 w-12 items-center justify-center rounded-md border border-border-input bg-surface text-danger"
                        >
                          <Trash2 aria-hidden="true" className="h-5 w-5" />
                        </button>
                      </div>
                      {badServings === log.id && (
                        <p role="alert" className="mt-2 text-sm text-danger">
                          Escribe una cantidad entre 0.01 y 100.
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}

          <section aria-label="Añadir comida" className="flex flex-col gap-2">
            <h2 className="text-lg font-semibold text-text">Añadir comida</h2>
            <div
              className="flex flex-wrap gap-2"
              role="group"
              aria-label="Comida del día"
            >
              {MEAL_ORDER.filter((m) => m !== 'otro').map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMeal(m)}
                  aria-pressed={meal === m}
                  className={
                    meal === m
                      ? 'h-9 rounded-full bg-accent px-3.5 text-sm font-semibold text-on-accent'
                      : 'h-9 rounded-full bg-surface px-3.5 text-sm font-semibold text-text'
                  }
                >
                  {MEAL_LABELS[m]}
                </button>
              ))}
            </div>
            <FoodSearch
              foods={foods}
              recentIds={recentIds}
              favoriteIds={favorites}
              onSelect={(food, servings) => void handleSelect(food, servings)}
              onCreate={handleCreate}
              onToggleFavorite={(id) => void toggleFavorite(id)}
            />
          </section>

          <SavedMeals
            key={date}
            date={date}
            meal={meal}
            mealLabels={MEAL_LABELS}
            loggedMeals={grouped.map((g) => g.meal)}
            onLogged={() => void refresh()}
          />

          <WeeklySummary date={date} version={version} />
        </>
      )}

      {deleted.length > 0 && (
        <div className="fixed inset-x-0 bottom-24 z-10 mx-auto flex max-w-md flex-col gap-2 px-4">
          {deleted.map((d) => (
            <div
              key={d.id}
              role="status"
              className="flex items-center justify-between gap-2 rounded-lg border border-border-input bg-surface p-3"
            >
              <span className="min-w-0 break-words text-sm text-text">Borrado: {d.name}</span>
              <button
                type="button"
                onClick={() => void handleUndo(d.id)}
                className="h-12 shrink-0 rounded-md bg-accent px-4 text-sm font-semibold text-on-accent"
              >
                Deshacer
              </button>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
