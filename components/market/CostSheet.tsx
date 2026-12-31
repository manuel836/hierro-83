'use client';

import Link from 'next/link';
import { useRef } from 'react';
import BottomSheet from '../BottomSheet';
import type { PriceState } from './useMenuCosts';
import WebPrices, { KeepPrices, MAX_SHOPS } from './WebPrices';
import { count } from '../../lib/format';
import { costText, type RecipeCost } from '../../lib/market/cost';
import { GOOD_BY_ID } from '../../lib/market/goods';
import { weightText } from '../../lib/market/needs';
import type { OwnPrice } from '../../lib/market/store';
import { STORES, STORE_ORDER, type Offer, type StoreId } from '../../lib/market/types';
import { shortDate } from '../../lib/stats/calendar';

interface CostSheetProps {
  /** Nombre del platillo. */
  title: string;
  cost: RecipeCost;
  /** Las tiendas de la persona. */
  stores: StoreId[];
  /** Publicadas y anotadas. */
  offers: Offer[];
  onPrice: (price: OwnPrice) => void;
  state: PriceState;
  today: string;
  onRetry: () => void;
  onClose: () => void;
}

const NOTES: Record<NonNullable<PriceState>, string> = {
  searching: 'Buscando precios de hoy…',
  failed: 'Faltan algunos precios de hoy: esos son los últimos que tenía.',
  offline: 'Sin conexión: son los precios guardados.',
  error: 'No se pudo actualizar: son los precios guardados.',
};

const LINK = 'flex min-h-11 w-fit items-center font-semibold text-accent';

const from = (offer: Offer, today: string) => {
  const day = shortDate(offer.seenOn, today);
  if (offer.source === 'mine') return `tu precio, ${day}`;
  return offer.source === 'estimate' ? `PROFECO de otra ciudad, ${day}` : `PROFECO, ${day}`;
};

/** Cuánto cuesta cada ingrediente de una comida. Los precios se anotan en el súper. */
export default function CostSheet({ title, cost, stores, offers, state, today, onPrice, onRetry, onClose }: CostSheetProps) {
  const { items, total, missing } = cost;
  /** «Reintentar» desaparece al tocarlo: el foco se queda en el aviso. */
  const note = useRef<HTMLDivElement>(null);
  const sought = [...new Set(items.map(({ good }) => good))];
  // Primero las tiendas de estos precios; el mercado no tiene página.
  const shops = [...new Set([...items.flatMap(({ offer }) => offer?.store ?? []), ...stores])].filter(
    (store) => store !== 'mercado',
  );

  return (
    <BottomSheet open title={title} onClose={onClose}>
      <div className="flex flex-col gap-3 pt-3">
        {missing.length < items.length ? (
          <div>
            <p className="numeric text-xl text-text">
              {total < 1 ? '' : 'Unos '}
              {costText(total)}
            </p>
            {missing.length > 0 && (
              <p className="text-sm text-muted">
                Sin contar {count(missing.length, 'ingrediente', 'ingredientes')}
              </p>
            )}
          </div>
        ) : (
          <p className="text-base text-text">No hay precio de estos ingredientes.</p>
        )}

        {/* El lugar del aviso está reservado: al llegar los precios nada brinca. */}
        <div ref={note} tabIndex={-1} className="flex min-h-11 items-center justify-between gap-3">
          <p role={state === 'failed' ? 'alert' : 'status'} className="min-w-0 break-words text-sm text-muted">
            {state && NOTES[state]}
          </p>
          {state === 'failed' && (
            <button
              type="button"
              onClick={() => {
                note.current?.focus();
                onRetry();
              }}
              className="min-h-11 shrink-0 px-2 text-sm font-semibold text-accent"
            >
              Reintentar
            </button>
          )}
        </div>

        <ul aria-label="Ingredientes" className="divide-y divide-border border-y border-border">
          {items.map((item, i) => (
            <li key={i} className="flex items-start justify-between gap-3 py-2">
              <div className="min-w-0 break-words">
                <p className="text-base font-semibold text-text">{item.name}</p>
                <p className="text-sm text-text">
                  {weightText(item.grams, GOOD_BY_ID.get(item.good))} de compra
                </p>
                {item.offer && (
                  <p className="text-sm text-muted">
                    {STORES[item.offer.store]} · {from(item.offer, today)}
                  </p>
                )}
              </div>
              <p className={`numeric shrink-0 text-base ${item.cost === null ? 'text-muted' : 'text-text'}`}>
                {item.cost === null ? 'sin precio' : costText(item.cost)}
              </p>
            </li>
          ))}
        </ul>

        {/* Con otros ingredientes, lo encontrado ya no vale. */}
        <WebPrices key={sought.join()} goods={sought} stores={shops}>
          <KeepPrices
            options={sought.map((good) => ({
              good: GOOD_BY_ID.get(good)!,
              offer: items.find((item) => item.good === good)!.offer,
            }))}
            sought={shops.slice(0, MAX_SHOPS)}
            stores={STORE_ORDER.filter((store) => stores.includes(store))}
            offers={offers}
            onSaved={onPrice}
          />
        </WebPrices>

        <div className="text-sm text-muted">
          <p>Es la parte que usa esta receta; en la tienda pagas el paquete completo.</p>
          <p className="pt-2">
            Precios: PROFECO, Quién es Quién en los Precios (CC BY 4.0), y los que tú anotas. Son aproximados.
          </p>
          <a href="https://qqp.profeco.gob.mx/" target="_blank" rel="noreferrer" className={LINK}>
            qqp.profeco.gob.mx
          </a>
          <Link href="/nutricion/super" className={LINK}>
            Ver lista del súper
          </Link>
        </div>
      </div>
    </BottomSheet>
  );
}
