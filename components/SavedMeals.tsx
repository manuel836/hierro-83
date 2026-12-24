'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { num } from '../lib/format';
import type { SavedMeal } from '../lib/nutrition/meals';
import type { Meal } from '../lib/validation/nutrition';

interface SavedMealsProps {
  /** Pestaña visible; el componente guarda los reintentos de las dos. */
  view: 'meals' | 'copy';
  date: string;
  meal: Meal;
  mealLabels: Record<Meal, string>;
  /** Comidas del día que ya tienen registros. */
  loggedMeals: Meal[];
  /** Se llama cuando se añadieron registros al día. */
  onLogged: () => void;
}

const INPUT = 'h-12 w-full rounded-md border border-border-input bg-surface px-3 text-base text-text';
const PRIMARY =
  'h-12 rounded-md bg-accent px-4 text-sm font-semibold text-on-accent disabled:opacity-50';
const SECONDARY =
  'h-12 rounded-md bg-surface-muted px-4 text-sm font-semibold text-text disabled:opacity-50';

function previousDay(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** Comidas guardadas y copia de otro día. */
export default function SavedMeals({
  view,
  date,
  meal,
  mealLabels,
  loggedMeals,
  onLogged,
}: SavedMealsProps) {
  const [meals, setMeals] = useState<SavedMeal[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [name, setName] = useState('');
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [fromDate, setFromDate] = useState(() => previousDay(date));
  const [fromMeal, setFromMeal] = useState<Meal | ''>('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  // Reintentar la misma acción reutiliza el requestId: no duplica.
  const requests = useRef(new Map<string, string>());

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const res = await fetch('/api/meals');
      if (!res.ok) throw new Error('meals_load_failed');
      const body = (await res.json()) as { meals: SavedMeal[] };
      setMeals(body.meals);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function send(url: string, method: string, body?: object) {
    setBusy(true);
    setMessage('');
    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; count?: number };
      if (res.ok) return data;
      setMessage(
        data.error === 'nothing_to_copy'
          ? 'Ese día no tiene registros que copiar.'
          : 'No se pudo completar. Inténtalo otra vez.',
      );
    } catch {
      setMessage('Sin conexión. Inténtalo otra vez.');
    } finally {
      setBusy(false);
    }
    return null;
  }

  async function addToDay(key: string, url: string, body: object) {
    const requestId = requests.current.get(key) ?? crypto.randomUUID();
    requests.current.set(key, requestId);
    const data = await send(url, 'POST', { ...body, requestId });
    if (!data) return;
    requests.current.delete(key);
    setMessage(`Registros añadidos: ${data.count ?? 0}.`);
    onLogged();
  }

  async function save() {
    if (!name.trim()) return;
    // Otra comida u otro nombre es otro guardado: no debe devolver el anterior.
    const key = `save:${date}:${meal}:${name.trim()}`;
    const id = requests.current.get(key) ?? crypto.randomUUID();
    requests.current.set(key, id);
    if (await send('/api/meals', 'POST', { id, name: name.trim(), date, meal })) {
      requests.current.delete(key);
      setName('');
      setMessage('Comida guardada.');
      await load();
    }
  }

  return (
    <section aria-label="Comidas guardadas y copia" className="flex flex-col gap-3">
      <div className={`flex-col gap-3 ${view === 'meals' ? 'flex' : 'hidden'}`}>
        <h3 className="text-lg font-bold text-text">Comidas guardadas</h3>
        {failed ? (
          <div className="flex flex-col gap-2">
            <p className="text-base text-text">No se pudieron cargar tus comidas guardadas.</p>
            <button type="button" onClick={() => void load()} className={SECONDARY}>
              Reintentar
            </button>
          </div>
        ) : meals === null ? (
          <p className="text-sm text-muted">Cargando…</p>
        ) : meals.length === 0 ? (
          <p className="text-sm text-muted">Aún no tienes comidas guardadas.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {meals.map((saved) => (
              <li key={saved.id} className="flex flex-col gap-2 border-t border-border pt-3">
                {renaming?.id === saved.id ? (
                  <form
                    className="flex flex-col gap-2"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!renaming.name.trim()) return;
                      if (await send(`/api/meals/${saved.id}`, 'PATCH', { name: renaming.name })) {
                        setRenaming(null);
                        await load();
                      }
                    }}
                  >
                    <input
                      value={renaming.name}
                      maxLength={100}
                      aria-label="Nuevo nombre"
                      onChange={(e) => setRenaming({ id: saved.id, name: e.target.value })}
                      className={INPUT}
                    />
                    <div className="flex gap-2">
                      <button type="submit" disabled={busy} className={PRIMARY}>
                        Guardar nombre
                      </button>
                      <button type="button" onClick={() => setRenaming(null)} className={SECONDARY}>
                        Cancelar
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="flex items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-base font-semibold text-text">{saved.name}</p>
                        <p className="break-words text-sm text-muted">
                          {saved.items.map((i) => `${i.foodName} ${num(i.grams)} g`).join(', ')}
                        </p>
                      </div>
                      <span className="numeric shrink-0 text-base text-text">{num(saved.totals.kcal, 0)} kcal</span>
                    </div>
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void addToDay(`${saved.id}:${date}:${meal}`, `/api/meals/${saved.id}/log`, {
                            date,
                            meal,
                          })
                        }
                        className={PRIMARY}
                      >
                      Añadir a {mealLabels[meal].toLowerCase()}
                    </button>
                    <details>
                      <summary className="flex h-12 cursor-pointer items-center text-sm font-semibold text-muted">
                        Más opciones
                      </summary>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setRenaming({ id: saved.id, name: saved.name })}
                          className={SECONDARY}
                        >
                          Renombrar
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            if (!window.confirm(`¿Borrar la comida «${saved.name}»?`)) return;
                            if (await send(`/api/meals/${saved.id}`, 'DELETE')) await load();
                          }}
                          className="h-12 px-4 text-sm font-semibold text-danger disabled:opacity-50"
                        >
                          Borrar
                        </button>
                      </div>
                    </details>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        {loggedMeals.includes(meal) && (
          <div className="flex flex-col gap-2 border-t border-border pt-3">
            <label className="flex flex-col gap-2">
              <span className="text-sm font-semibold text-text">
                Guardar {mealLabels[meal].toLowerCase()} de este día como
              </span>
              <input
                value={name}
                maxLength={100}
                placeholder="Mi desayuno"
                onChange={(e) => setName(e.target.value)}
                className={INPUT}
              />
            </label>
            <button
              type="button"
              disabled={busy || !name.trim()}
              onClick={() => void save()}
              className={SECONDARY}
            >
              Guardar comida
            </button>
          </div>
        )}
      </div>

      <div className={`flex-col gap-3 ${view === 'copy' ? 'flex' : 'hidden'}`}>
        <h3 className="text-lg font-bold text-text">Copiar de otro día</h3>
        <label className="flex flex-col gap-2">
          <span className="text-sm font-semibold text-text">Día de origen</span>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className={INPUT}
          />
        </label>
        <label className="flex flex-col gap-2">
          <span className="text-sm font-semibold text-text">Qué copiar</span>
          <select
            value={fromMeal}
            onChange={(e) => setFromMeal(e.target.value as Meal | '')}
            className={INPUT}
          >
            <option value="">Todo el día</option>
            {(Object.keys(mealLabels) as Meal[]).map((m) => (
              <option key={m} value={m}>
                {mealLabels[m]}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={busy || !fromDate || fromDate === date}
          onClick={() =>
            void addToDay(`copy:${fromDate}:${fromMeal}:${date}`, '/api/nutrition/copy', {
              fromDate,
              toDate: date,
              ...(fromMeal && { meal: fromMeal }),
            })
          }
          className={PRIMARY}
        >
          Copiar a este día
        </button>
      </div>

      {message && (
        <p role="status" className="text-base text-text">
          {message}
        </p>
      )}
    </section>
  );
}
