/** Respaldo de precios de PROFECO: lo genera scripts/build-prices.mjs. */
import data from '../../data/precios.json';
import type { Offer, StoreId } from './types';

type Saved = [good: string, store: string, label: string, grams: number, loose: number, price: number, seenOn: string];

export function savedOffers(good: string): Offer[] {
  return (data.offers as Saved[])
    .filter(([id]) => id === good)
    .map(([, store, label, grams, loose, price, seenOn]) => ({
      good,
      store: store as StoreId,
      label,
      grams,
      loose: loose === 1,
      price,
      seenOn,
      source: 'estimate',
    }));
}

/** Precio de en medio por gramo entre todas las tiendas; null si no hay. */
export function usualPerGram(good: string): number | null {
  const prices = savedOffers(good)
    .map((offer) => offer.price / offer.grams)
    .sort((a, b) => a - b);
  return prices[Math.floor(prices.length / 2)] ?? null;
}
