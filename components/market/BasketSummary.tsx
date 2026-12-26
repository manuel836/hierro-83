'use client';

import { ChevronDown } from 'lucide-react';
import { savingAgainst } from '../../lib/market/basket';
import { STORES, STORE_ORDER, type ShoppingPlan, type ShopPrefs, type StoreId } from '../../lib/market/types';
import { pesos, placeName, seenText } from '../../lib/market/week';
import { count } from '../../lib/format';

/** Un solo renglón para todos los avisos: así ninguno empuja la lista. */
export interface SummaryNote {
  text: string;
  warning?: boolean;
  action?: { label: string; run: () => void };
}

interface BasketSummaryProps {
  plan: ShoppingPlan;
  prefs: ShopPrefs;
  /** La tienda que se está viendo; null: la recomendada. */
  selected: StoreId | null;
  /** Lo que hay que saber ahora; null: solo si los precios son estimados. */
  note: SummaryNote | null;
  today: string;
  onSelect: (store: StoreId | null) => void;
}

const names = (stores: StoreId[]) =>
  new Intl.ListFormat('es-MX').format(stores.map((store) => STORES[store]));

/** «$120 más», por lo mismo que trae la recomendada. */
function Difference({ amount }: { amount: number }) {
  const rounded = Math.round(amount);
  if (rounded === 0) return null;
  return (
    <span className="block text-sm text-muted">
      {rounded > 0 ? `${pesos(rounded)} más` : `${pesos(-rounded)} menos`}
    </span>
  );
}

/** Dónde conviene comprar y cuánto se va a pagar. */
export default function BasketSummary({ plan, prefs, selected, note, today, onSelect }: BasketSummaryProps) {
  const chosen = plan.single.find((b) => b.stores[0] === selected);
  const basket = chosen ?? plan.best;
  const empty = basket.choices.length === 0;
  const seen = seenText(basket.choices, today);
  const unknown = STORE_ORDER.filter(
    (store) => prefs.stores.includes(store) && !plan.single.some((b) => b.stores[0] === store),
  );

  function advice(): string | null {
    if (empty) return 'Toca un producto para anotar su precio.';
    if (chosen) return null;
    if (basket.stores.length > 1) {
      const first = plan.single[0].stores[0];
      return plan.saving >= 1
        ? `Ahorras ${pesos(plan.saving)} contra comprar todo en ${placeName(first)}`
        : null;
    }
    if (prefs.maxStops === 1 || prefs.stores.length === 1) return null;
    return prefs.minSaving > 0
      ? `Otra parada ahorraría menos de ${pesos(prefs.minSaving)} en lo que usas esta semana`
      : 'Otra parada no ahorraría nada en lo que usas esta semana';
  }

  // El alto se reserva: los precios llegan sin empujar la lista.
  return (
    <section aria-label="Resumen de la compra" className="flex min-h-[16rem] flex-col gap-2 rounded-lg bg-accent-soft p-4">
      <p className="break-words text-lg font-bold text-text">
        {empty
          ? 'Todavía no hay precios'
          : basket.stores.length === 1
            ? `Todo en ${placeName(basket.stores[0])}`
            : names(basket.stores)}
      </p>
      {!empty && (
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="numeric text-4xl font-extrabold text-text">{pesos(basket.total)}</span>
          <span className="text-base text-text">aprox.</span>
          {basket.missing.length > 0 && (
            <span className="text-sm text-muted">
              sin contar {count(basket.missing.length, 'producto sin precio', 'productos sin precio')}
            </span>
          )}
        </p>
      )}
      {/* Pegado al total: un hueco más empujaría la lista. */}
      {seen && <p className="numeric -mt-2 text-sm text-muted">{seen}</p>}
      {advice() && <p className="text-sm text-text">{advice()}</p>}
      <div role="status" className="flex min-h-11 items-center justify-between gap-2">
        <p className={`numeric min-w-0 text-sm ${note?.warning ? 'font-semibold text-warning' : 'text-muted'}`}>
          {note?.text ??
            (basket.estimated > 0 && 'Precios estimados con otras ciudades: confírmalos en la tienda')}
        </p>
        {note?.action && (
          <button
            type="button"
            onClick={note.action.run}
            className="min-h-11 shrink-0 rounded-md bg-surface px-3 text-sm font-semibold text-accent"
          >
            {note.action.label}
          </button>
        )}
      </div>

      {chosen && (
        <button
          type="button"
          onClick={() => onSelect(null)}
          className="min-h-11 w-fit rounded-md bg-surface px-3 text-sm font-semibold text-accent"
        >
          Volver a la recomendada
        </button>
      )}

      {plan.single.length > 0 && (
        <details className="group mt-auto">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 text-sm font-semibold text-accent">
            Comparar tiendas
            <ChevronDown aria-hidden="true" className="h-5 w-5 group-open:rotate-180" />
          </summary>
          <ul className="flex flex-col gap-2 pt-1">
            {plan.single.map((b) => (
              <li key={b.stores[0]}>
                <button
                  type="button"
                  aria-pressed={chosen === b}
                  onClick={() => onSelect(b.stores[0])}
                  className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-md border bg-surface px-3 py-2 text-left ${
                    chosen === b ? 'border-accent' : 'border-border'
                  }`}
                >
                  <span className="min-w-0 break-words text-base text-text">
                    {STORES[b.stores[0]]}
                    {b.missing.length > 0 && (
                      <span className="numeric block text-sm text-muted">sin precio: {b.missing.length}</span>
                    )}
                  </span>
                  <span className="numeric shrink-0 text-right text-base text-text">
                    {pesos(b.total)}
                    <Difference amount={savingAgainst(b, plan.best)} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <p className="pt-2 text-sm text-muted">
            «Más» y «menos» comparan los mismos productos con la compra recomendada.
          </p>
          {unknown.length > 0 && (
            <p className="pt-2 text-sm text-text">
              No hay precios publicados de {names(unknown)}. Anota los tuyos y entran en la comparación.
            </p>
          )}
        </details>
      )}
    </section>
  );
}
