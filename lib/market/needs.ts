/** Lo que hay que comprar para los menús, y cómo se pide en la tienda. Puro. */
import { count, num } from '../format';
import type { DayMenu } from '../nutriplan/types';
import { GOOD_BY_FOOD, GOOD_BY_ID, GOODS, type Good } from './goods';
import type { Need } from './types';

export function needsFor(menus: DayMenu[]): Need[] {
  const totals = new Map<string, number>();
  for (const item of menus.flatMap((menu) => menu.meals.flatMap((meal) => meal.items))) {
    const good = GOOD_BY_FOOD.get(item.slug);
    if (!good) throw new Error(`Sin producto de compra para «${item.slug}»`);
    totals.set(good.id, (totals.get(good.id) ?? 0) + item.grams * good.foods[item.slug]);
  }
  // A décimas de gramo: 100 × 1.1 no debe pedir 50 g de más por el punto flotante.
  return GOODS.map((good) => ({
    good: good.id,
    grams: Math.round((totals.get(good.id) ?? 0) * 10) / 10,
  })).filter((need) => need.grams > 0);
}

export function amountText(need: Need): string {
  const good = GOOD_BY_ID.get(need.good);
  if (!good) throw new Error(`Producto desconocido: «${need.good}»`);
  if (good.piece) {
    const pieces = Math.max(1, Math.ceil(need.grams / good.piece.grams));
    return count(pieces, good.piece.one, good.piece.many);
  }
  const each = good.liquid ?? 1;
  const amount = need.grams / each;
  const rounded = Math.max(1, Math.ceil(amount / 50)) * 50;
  return weightText((rounded < 1000 ? rounded : Math.ceil(amount / 100) * 100) * each, good);
}

/** «700 g», «1.5 kg»; la leche y el aceite, en litros. */
export function weightText(grams: number, good?: Pick<Good, 'liquid'>): string {
  const amount = Math.round(grams / (good?.liquid ?? 1));
  if (amount < 1000) return `${num(amount)} ${good?.liquid ? 'ml' : 'g'}`;
  return `${num(amount / 1000)} ${good?.liquid ? 'L' : 'kg'}`;
}
