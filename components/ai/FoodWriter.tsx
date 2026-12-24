'use client';

import { Minus, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  nudgeAmount,
  scaleFoodMacros,
  servingsFor,
  type FoodRow,
  type PortionUnit,
} from '../../lib/foods/search';
import { count, num, parseNumber } from '../../lib/format';
import AiGate from './AiGate';
import { useAi } from './useAi';

interface FoodWriterProps {
  foods: FoodRow[];
  /** Plan por porciones: no se enseña ni una caloría ni gramos de macros. */
  noNumbers: boolean;
  /** Fecha y comida: si cambian, lo que se guarda ya no es lo mismo. */
  destination?: string;
  /** Guarda todo; false si no se pudo (el aviso lo pone este componente). */
  onSave: (items: { foodId: string; servings: number }[], requestId: string) => Promise<boolean>;
  /** Abre el buscador con lo que no se encontró. */
  onSearch: (text: string) => void;
}

interface Item {
  said: string;
  foodId: string | null;
  portion?: number | null;
  amount?: number;
  grams?: number;
  guessed?: boolean;
}

/** Un renglón en revisión; `portion` null son gramos. */
interface Row {
  key: number;
  said: string;
  foodId: string | null;
  portion: number | null;
  amount: string;
  guessed: boolean;
}

const PRIMARY =
  'flex min-h-14 w-full items-center justify-center rounded-md bg-accent px-5 text-base font-semibold text-on-accent disabled:opacity-50';
const SECONDARY =
  'flex min-h-12 w-full items-center justify-center rounded-md bg-surface-muted px-5 text-sm font-semibold text-text disabled:opacity-50';
const STEP_BUTTON =
  'flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-surface-muted text-text';
const FIELD = 'h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text';

const round2 = (n: number) => Math.round(n * 100) / 100;

function toRow(item: Item, key: number, food: FoodRow | undefined): Row {
  const asked = item.portion ?? null;
  // Con la biblioteca vieja la porción puede no existir: se pasa a gramos.
  const portion = asked !== null && food?.portions?.[asked] ? asked : null;
  const amount = portion === asked ? item.amount : item.grams;
  return {
    key,
    said: item.said,
    foodId: food ? item.foodId : null,
    portion,
    amount: String(amount ?? ''),
    guessed: item.guessed === true,
  };
}

function servingsOf(row: Row, food: FoodRow): number | null {
  const unit: PortionUnit =
    row.portion === null
      ? { kind: 'grams' }
      : { kind: 'portion', grams: food.portions![row.portion].grams };
  return servingsFor(unit, parseNumber(row.amount), Number(food.serving_g));
}

/** Escribir lo que se comió, revisar lo reconocido y guardarlo de una vez. */
export default function FoodWriter({
  foods,
  noNumbers,
  destination = '',
  onSave,
  onSearch,
}: FoodWriterProps) {
  const ai = useAi('food');
  const [text, setText] = useState('');
  /** Null mientras se escribe. */
  const [rows, setRows] = useState<Row[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  /** Reintentar lo mismo conserva su id; si cambió, estrena uno. */
  const attempt = useRef<{ key: string; id: string } | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const reviewing = rows !== null;

  useEffect(() => {
    if (reviewing) heading.current?.focus();
  }, [reviewing]);

  const byId = new Map(foods.map((f) => [f.id, f]));
  const found = (rows ?? []).flatMap((row) => {
    const food = row.foodId ? byId.get(row.foodId) : undefined;
    if (!food) return [];
    const servings = servingsOf(row, food);
    const scaled = servings === null ? null : scaleFoodMacros(food, servings);
    return [{ row, food, servings, scaled }];
  });
  const missing = (rows ?? []).filter((row) => !row.foodId || !byId.has(row.foodId));
  const valid = found.length > 0 && found.every((f) => f.servings !== null);
  const total = found.reduce(
    (sum, f) => ({
      kcal: sum.kcal + (f.scaled?.kcal ?? 0),
      proteinG: sum.proteinG + (f.scaled?.proteinG ?? 0),
    }),
    { kcal: 0, proteinG: 0 },
  );

  async function understand() {
    const answer = await ai.ask<{ items: Item[] }>({ text: text.trim() });
    if (!answer) return;
    setFailed(false);
    setRows(
      answer.items.map((item, i) => toRow(item, i, item.foodId ? byId.get(item.foodId) : undefined)),
    );
  }

  function change(key: number, patch: Partial<Row>) {
    setFailed(false);
    setRows((prev) =>
      (prev ?? []).map((row) => (row.key === key ? { ...row, ...patch, guessed: false } : row)),
    );
  }

  function step(row: Row, direction: 1 | -1) {
    const next = nudgeAmount(parseNumber(row.amount), direction, row.portion === null);
    change(row.key, { amount: String(next) });
  }

  /** Cambiar de medida conserva los gramos, más o menos. */
  function measure(row: Row, food: FoodRow, portion: number | null) {
    const portions = food.portions ?? [];
    const now = parseNumber(row.amount);
    const grams = row.portion === null ? now : now * portions[row.portion].grams;
    const amount =
      grams > 0
        ? String(portion === null ? Math.round(grams) : round2(grams / portions[portion].grams))
        : row.amount;
    change(row.key, { portion, amount });
  }

  function remove(key: number) {
    setFailed(false);
    setRows((prev) => (prev ?? []).filter((row) => row.key !== key));
    // El botón desaparece: el foco no debe irse al fondo, ni la hoja brincar arriba.
    heading.current?.focus({ preventScroll: true });
  }

  function rewrite() {
    setFailed(false);
    flushSync(() => setRows(null));
    area.current?.focus();
  }

  async function save() {
    if (busy.current || !valid) return;
    busy.current = true;
    setSaving(true);
    setFailed(false);
    const items = found.map((f) => ({ foodId: f.food.id!, servings: f.servings! }));
    const key = JSON.stringify({ destination, items });
    if (attempt.current?.key !== key) attempt.current = { key, id: crypto.randomUUID() };
    const saved = await onSave(items, attempt.current.id);
    if (saved) {
      attempt.current = null;
      setText('');
      setRows(null);
    } else {
      setFailed(true);
    }
    busy.current = false;
    setSaving(false);
  }

  return (
    <AiGate ai={ai}>
      {rows === null ? (
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-2">
            <span className="text-sm font-semibold text-text">¿Qué comiste?</span>
            <textarea
              ref={area}
              rows={4}
              maxLength={500}
              value={text}
              readOnly={ai.sending}
              onChange={(e) => setText(e.target.value)}
              placeholder="3 huevos con frijoles, 4 tortillas y un café con leche"
              aria-describedby="food-writer-help"
              className="w-full rounded-md border border-border-input bg-surface p-3 text-base text-text"
            />
          </label>
          <p id="food-writer-help" className="text-sm text-muted">
            Con tus palabras. También puedes dictarlo con el micrófono del teclado.
          </p>
          {ai.problem && (
            <p role="alert" className="text-sm text-danger">
              {ai.problem}
            </p>
          )}
          <button
            type="button"
            disabled={ai.sending || text.trim().length < 2}
            onClick={() => void understand()}
            className={PRIMARY}
          >
            {ai.sending ? 'Leyendo…' : 'Entender'}
          </button>
          {ai.sending && (
            <button type="button" onClick={ai.cancel} className={SECONDARY}>
              Cancelar
            </button>
          )}
          {ai.left !== null && ai.left <= 5 && (
            <p className="text-sm text-muted">
              {ai.left === 1 ? 'Te queda' : 'Te quedan'} {count(ai.left, 'uso', 'usos')} hoy.
            </p>
          )}
        </div>
      ) : (
        <fieldset disabled={saving} className="flex min-w-0 flex-col gap-3">
          <h3 ref={heading} tabIndex={-1} className="text-lg font-semibold text-text">
            Esto entendí
          </h3>
          {found.length === 0 && missing.length === 0 && (
            <p className="text-base text-text">
              No reconocí ningún alimento. Escríbelo de otra forma.
            </p>
          )}
          {found.length > 0 && (
            <ul className="flex flex-col gap-3">
              {found.map(({ row, food, servings, scaled }) => (
                <li key={row.key} className="flex flex-col gap-2 rounded-lg border border-border p-3">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-base font-semibold text-text">{food.name}</p>
                      <p className="break-words text-sm text-muted">
                        «{row.said}»
                        {!noNumbers &&
                          scaled &&
                          ` · ${num(scaled.kcal, 0)} kcal · P ${num(scaled.proteinG, 0)} g`}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Quitar ${food.name}`}
                      onClick={() => remove(row.key)}
                      className="-mr-2 -mt-2 flex h-12 w-12 shrink-0 items-center justify-center rounded-md text-muted"
                    >
                      <X aria-hidden="true" className="h-5 w-5" />
                    </button>
                  </div>
                  {/* En pantallas angostas la medida baja a su propio renglón. */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Menos ${food.name}`}
                        onClick={() => step(row, -1)}
                        className={STEP_BUTTON}
                      >
                        <Minus aria-hidden="true" className="h-5 w-5" />
                      </button>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={row.amount}
                        onChange={(e) => change(row.key, { amount: e.target.value })}
                        aria-label={`Cantidad de ${food.name}`}
                        aria-invalid={servings === null}
                        className={`${FIELD} w-16 min-w-0 px-1 text-center`}
                      />
                      <button
                        type="button"
                        aria-label={`Más ${food.name}`}
                        onClick={() => step(row, 1)}
                        className={STEP_BUTTON}
                      >
                        <Plus aria-hidden="true" className="h-5 w-5" />
                      </button>
                    </div>
                    <select
                      value={row.portion ?? 'grams'}
                      onChange={(e) =>
                        measure(row, food, e.target.value === 'grams' ? null : Number(e.target.value))
                      }
                      aria-label={`Medida de ${food.name}`}
                      className={`${FIELD} min-w-[8.5rem] flex-1`}
                    >
                      {(food.portions ?? []).map((p, i) => (
                        <option key={i} value={i}>
                          {p.label} ({num(p.grams)} g)
                        </option>
                      ))}
                      <option value="grams">gramos</option>
                    </select>
                  </div>
                  {servings === null && (
                    <p className="text-sm text-danger">Escribe una cantidad válida.</p>
                  )}
                  {row.guessed && (
                    <p className="text-sm text-warning">No dijiste cuánto: revisa la cantidad.</p>
                  )}
                </li>
              ))}
            </ul>
          )}
          {missing.length > 0 && (
            <ul className="flex flex-col gap-2">
              {missing.map((row) => (
                <li key={row.key} className="flex items-center gap-2">
                  <p className="min-w-0 flex-1 break-words text-base text-text">
                    No encontré «{row.said}».
                  </p>
                  <button
                    type="button"
                    onClick={() => onSearch(row.said)}
                    className="h-12 shrink-0 rounded-md bg-surface-muted px-4 text-sm font-semibold text-text"
                  >
                    Buscar
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button type="button" onClick={rewrite} className={SECONDARY}>
            Cambiar lo que escribí
          </button>
          {/* Guardar se queda a la vista; tapa también el margen de abajo de la hoja. */}
          <div className="sticky bottom-[calc(-1*max(1rem,env(safe-area-inset-bottom)))] z-[1] -mx-4 mb-[calc(-1*max(1rem,env(safe-area-inset-bottom)))] flex flex-col gap-2 border-t border-border bg-surface px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
            {!noNumbers && valid && (
              <p className="text-base font-semibold text-text">
                Total: {num(total.kcal, 0)} kcal · {num(total.proteinG, 0)} g de proteína
              </p>
            )}
            {failed && (
              <p role="alert" className="text-sm text-danger">
                No se pudo guardar. Inténtalo otra vez.
              </p>
            )}
            <button type="button" disabled={!valid} onClick={() => void save()} className={PRIMARY}>
              {saving
                ? 'Guardando…'
                : found.length === 0
                  ? 'Guardar'
                  : `Guardar ${count(found.length, 'alimento', 'alimentos')}`}
            </button>
          </div>
        </fieldset>
      )}
    </AiGate>
  );
}
