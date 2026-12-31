/** Lo que cuesta una receta: la parte que usa de cada producto que se compra. Puro. */
import type { MenuItem } from '../nutriplan/types';
import { choose } from './basket';
import { GOOD_BY_FOOD } from './goods';
import type { Basket, Offer, StoreId } from './types';

export interface ItemCost {
  slug: string;
  name: string;
  /** `Good.id` de lo que se compra para eso. */
  good: string;
  /** Gramos de compra: con hueso, cáscara o en crudo. */
  grams: number;
  /** Pesos que toca a esta receta; null si nadie da su precio. */
  cost: number | null;
  /** De dónde sale el precio. */
  offer: Offer | null;
}

export interface RecipeCost {
  items: ItemCost[];
  /** Suma de lo que tiene precio. */
  total: number;
  /** Lo que no tiene precio, por su nombre. */
  missing: string[];
}

/**
 * `week`: la compra que la lista del súper recomienda para la semana. De ahí salen la tienda y el paquete,
 * para que las dos pantallas digan lo mismo; a la receta le toca la parte que usa. Lo que no esté en esa
 * compra se busca primero en las tiendas a las que ya va y luego en las demás de `stores`.
 */
export function recipeCost(
  items: Pick<MenuItem, 'slug' | 'name' | 'grams'>[],
  week: Pick<Basket, 'stores' | 'choices'>,
  offers: Offer[],
  stores: StoreId[],
  today: string,
): RecipeCost {
  const bought = new Map(week.choices.map(({ need, offer }) => [need.good, offer]));
  const priced = items.map(({ slug, name, grams: eaten }): ItemCost => {
    const good = GOOD_BY_FOOD.get(slug);
    if (!good) throw new Error(`Sin producto de compra para «${slug}»`);
    const grams = eaten * good.foods[slug];
    const need = { good: good.id, grams };
    const offer =
      bought.get(good.id) ??
      (choose(need, offers, week.stores, today) ?? choose(need, offers, stores, today))?.offer ??
      null;
    return { slug, name, good: good.id, grams, cost: offer && (offer.price * grams) / offer.grams, offer };
  });
  return {
    items: priced,
    total: priced.reduce((sum, { cost }) => sum + (cost ?? 0), 0),
    missing: priced.filter(({ cost }) => cost === null).map(({ name }) => name),
  };
}

/** «$38», «menos de $1»: con centavos parecería exacto. */
export const costText = (pesos: number): string =>
  pesos < 1 ? 'menos de $1' : `$${Math.round(pesos).toLocaleString('es-MX')}`;
