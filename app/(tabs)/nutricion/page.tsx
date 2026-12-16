'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import FoodSearch from '../../../components/FoodSearch';
import MacroBar from '../../../components/MacroBar';
import type { FoodRow } from '../../../lib/foods/search';
import type { NutritionTarget } from '../../../lib/foods/store';
import type { FoodLogDetail } from '../../../lib/nutrition/store';
import { dayStatus, type MacroTotals } from '../../../lib/nutrition/totals';
import type { Meal } from '../../../lib/validation/nutrition';
import type { FoodCreateInput } from '../../../lib/validation/food';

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
  target: NutritionTarget;
  status: ReturnType<typeof dayStatus>;
}

/**
 * Página de nutrición — diario por comida (S14, T6; F02).
 * MacroBar con totales frente al objetivo, diario agrupado por
 * comida y FoodSearch para añadir. Un día sin registros dice
 * "Sin registros hoy", nunca 0 kcal como estado. La corrección
 * de porción recalcula los macros en el servidor (PATCH).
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
  const [target, setTarget] = useState<NutritionTarget>({
    kcal: 2600,
    proteinG: 200,
    carbsG: 270,
    fatG: 80,
  });
  const [status, setStatus] = useState<ReturnType<typeof dayStatus>>('empty');
  const [foods, setFoods] = useState<FoodRow[]>([]);
  const [meal, setMeal] = useState<Meal>('desayuno');
  const [favorites, setFavorites] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [editing, setEditing] = useState<Record<string, string>>({});

  const load = useCallback(async (day: string) => {
    setLoading(true);
    setError(false);
    try {
      const [dayRes, foodsRes, targetRes] = await Promise.all([
        fetch(`/api/nutrition/${day}`),
        fetch('/api/foods'),
        fetch('/api/nutrition/targets?applies_to=default'),
      ]);
      if (!dayRes.ok || !foodsRes.ok || !targetRes.ok) {
        throw new Error('nutrition_load_failed');
      }
      const dayBody = (await dayRes.json()) as DayResponse;
      const foodsBody = (await foodsRes.json()) as { foods: FoodRow[] };
      const targetBody = (await targetRes.json()) as {
        target: NutritionTarget;
      };
      setLogs(dayBody.logs ?? []);
      setTotals(dayBody.totals);
      setStatus(dayBody.status);
      setTarget(targetBody.target);
      setFoods(foodsBody.foods ?? []);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(date);
  }, [date, load]);

  const recentIds = useMemo(
    () => [...new Set(logs.map((l) => l.foodId))],
    [logs],
  );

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

  async function handleSelect(food: FoodRow, servings: number) {
    const res = await fetch('/api/nutrition/log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        foodId: food.id,
        logDate: date,
        meal,
        servings,
        clientId: crypto.randomUUID(),
      }),
    });
    if (res.ok) await load(date);
  }

  async function handleCreate(input: FoodCreateInput) {
    const res = await fetch('/api/foods', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (res.ok) await load(date);
  }

  async function handlePatch(logId: string) {
    const servings = Number(editing[logId]);
    if (!(servings > 0)) return;
    const res = await fetch(`/api/nutrition/log/${logId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ servings }),
    });
    if (res.ok) {
      setEditing((prev) => {
        const next = { ...prev };
        delete next[logId];
        return next;
      });
      await load(date);
    }
  }

  function toggleFavorite(foodId: string) {
    setFavorites((prev) =>
      prev.includes(foodId)
        ? prev.filter((id) => id !== foodId)
        : [...prev, foodId],
    );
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
      <p className="text-base capitalize text-muted">{dateLabel}</p>

      {loading ? (
        <p className="text-base text-muted">Cargando diario…</p>
      ) : error ? (
        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="text-base text-text">
            No se pudo cargar el diario.
          </p>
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
          <MacroBar totals={totals} target={target} status={status} />

          {logs.length === 0 ? (
            <div className="rounded-lg border border-border bg-surface-muted p-4">
              <p className="text-base text-text">Sin registros hoy</p>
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
                        {log.servings} porciones · {log.kcal} kcal · P{' '}
                        {log.proteinG} g · C {log.carbsG} g · G {log.fatG} g
                      </p>
                      <div className="mt-3 flex items-center gap-2">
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
                            onChange={(e) =>
                              setEditing((prev) => ({
                                ...prev,
                                [log.id]: e.target.value,
                              }))
                            }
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
                      </div>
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
              onCreate={(input) => void handleCreate(input)}
              onToggleFavorite={toggleFavorite}
            />
          </section>
        </>
      )}
    </main>
  );
}
