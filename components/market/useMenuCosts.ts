'use client';

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useToday } from '../useToday';
import { recipeCost, type RecipeCost } from '../../lib/market/cost';
import { GOOD_BY_FOOD, GOOD_BY_ID, GOODS } from '../../lib/market/goods';
import { shoppingPlan } from '../../lib/market/basket';
import { needsFor } from '../../lib/market/needs';
import { savedOffers } from '../../lib/market/snapshot';
import type { OwnPrice } from '../../lib/market/store';
import type { ShopPrefs } from '../../lib/market/types';
import { loadLast, weekMenus, type Published, type WeekPlan } from '../../lib/market/week';
import type { DayStorage } from '../../lib/nutriplan/menu-day';
import type { MenuItem } from '../../lib/nutriplan/types';
import { useOffers } from './useOffers';

/** Con señal débil, a los ocho segundos se sigue con lo guardado. */
const LOAD_TIMEOUT_MS = 8000;
const NOTHING: Record<string, Published> = {};

interface Market {
  prefs: ShopPrefs;
  prices: OwnPrice[];
  /** Lo publicado que ya estaba en el teléfono, de esa ciudad. */
  offers: Record<string, Published>;
  /** `saved`: lo del teléfono, mientras contesta el servidor. */
  from: 'saved' | 'server' | 'offline' | 'error';
}

/** Por qué lo que se ve puede no ser de hoy; null: no hay nada que decir. */
export type PriceState = 'searching' | 'failed' | 'offline' | 'error' | null;

/** En modo privado, hasta leer `localStorage` puede fallar. */
function storage(): DayStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

/**
 * Lo que cuestan las comidas del menú. `asked`: los ingredientes de la comida cuyos
 * precios se están viendo; solo de esos se pregunta a PROFECO. `days`: lo que cambió en cada día,
 * ya guardado en el teléfono, de donde lo lee la semana.
 */
export function useMenuCosts(plan: WeekPlan | null, days: unknown, asked: MenuItem[] | null) {
  const today = useToday();
  const [market, setMarket] = useState<Market | null>(null);
  const connected = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  /** Se pide una vez por visita; si falló, otra vez cuando vuelva la señal. */
  const done = useRef(false);
  const enabled = !!plan;

  useEffect(() => {
    if (!enabled || !connected || done.current) return;
    done.current = true;
    const kept = loadLast(storage());
    if (kept) {
      const { prefs, prices, offers } = kept;
      setMarket((prev) => prev ?? { prefs, prices, offers, from: 'saved' });
    }
    async function load() {
      let from: Market['from'] = 'offline';
      try {
        const res = await fetch('/api/market', { signal: AbortSignal.timeout(LOAD_TIMEOUT_MS) });
        from = 'error';
        if (!res.ok) throw new Error('market_load_failed');
        const { prefs, prices } = (await res.json()) as { prefs: ShopPrefs; prices: OwnPrice[] };
        if (!prefs?.stores || !prices) throw new Error('market_load_failed');
        const offers = kept && kept.prefs.city === prefs.city ? kept.offers : NOTHING;
        setMarket({ prefs, prices, offers, from: 'server' });
      } catch {
        done.current = false;
        setMarket((prev) => prev && { ...prev, from });
      }
    }
    void load();
  }, [enabled, connected]);

  // Arma siete menús: solo se rehace si cambia el plan, el día o un platillo.
  const week = useMemo(
    () => (plan && today ? needsFor(weekMenus(plan, today, storage())) : null),
    // `days` no se usa aquí: avisa que lo guardado cambió.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plan, today, days],
  );

  const goods = [...new Set(asked?.map(({ slug }) => GOOD_BY_FOOD.get(slug)!.id))].join(',');
  const { byGood, progress, missed, retry } = useOffers({
    goods,
    city: market?.prefs.city ?? null,
    today,
    online: connected && market?.from === 'server',
    known: market?.offers ?? NOTHING,
  });

  /** La misma compra que recomienda la lista del súper, y todo lo que tiene precio. */
  const shop = useMemo(() => {
    if (!market || !week) return null;
    const offers = [
      ...GOODS.flatMap(({ id }) => byGood[id]?.offers ?? savedOffers(id)),
      ...market.prices,
    ];
    return { offers, basket: shoppingPlan(week, offers, market.prefs, today).best };
  }, [market, week, byGood, today]);

  /** null mientras no se sepan sus tiendas. */
  const costOf = (items: MenuItem[]): RecipeCost | null =>
    market && shop && recipeCost(items, shop.basket, shop.offers, market.prefs.stores, today);

  /** El que acaba de anotar: el costo cambia al momento. */
  const addPrice = (price: OwnPrice) =>
    setMarket((prev) => prev && { ...prev, prices: [price, ...prev.prices.filter((p) => p.id !== price.id)] });

  function priceState(): PriceState {
    if (!market) return null;
    if (!connected || market.from === 'offline') return 'offline';
    if (market.from === 'error') return 'error';
    if (progress) return 'searching';
    const stale = goods
      .split(',')
      .some((good) => GOOD_BY_ID.get(good)?.search && byGood[good]?.on !== today);
    return missed && stale ? 'failed' : null;
  }

  return { today, costOf, stores: market?.prefs.stores ?? [], offers: shop?.offers ?? [], addPrice, state: priceState(), retry };
}
