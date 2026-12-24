/** Las cuentas de la compra: qué oferta conviene, en qué tiendas y cuánto se paga. Puro. */
import { GOOD_BY_ID } from './goods';
import {
  STORE_ORDER,
  type Basket,
  type Choice,
  type Need,
  type Offer,
  type ShoppingPlan,
  type ShopPrefs,
  type StoreId,
} from './types';

/** Días durante los que un precio anotado manda sobre los de PROFECO. */
const MINE_DAYS = 60;
/** Lo que puede faltar de un paquete sin que valga la pena comprar otro. */
const TOLERANCE = 0.02;
/** Semanas que se aprovecha lo que se congela. */
const FROZEN_WEEKS = 8;
/** Cuánto más barato debe salir el kilo para sugerir una compra grande. */
const BULK_DISCOUNT = 0.15;
/** Pesos que debe ahorrar el paquete completo; por menos no vale la vuelta. */
const BULK_SAVING = 20;
const MAX_TIPS = 3;
/**
 * Parte de lo cubrible que debe tener precio para que una combinación compita.
 * Sin eso gana la tienda de la que se sabe un solo precio.
 */
const COVERAGE = 0.7;

type BulkTip = { need: Need; offer: Offer; weeks: number; savesPerKg: number };
interface Ranked {
  /** Las tiendas que se le permitieron, aunque en alguna no compre nada. */
  stores: StoreId[];
  basket: Basket;
  /** Su total con lo que le falta, al precio más caro de otra tienda. */
  comparable: number;
}

const cents = (value: number) => Math.round(value * 100) / 100;
const perKg = (offer: Offer) => (offer.price * 1000) / offer.grams;
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const daysBetween = (from: string, to: string) =>
  (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;

/** Dos charolas de carne nunca pesan igual: hasta esta diferencia son lo mismo. */
const SAME_SIZE = 1.25;
const sameKind = (a: Offer, b: Offer) =>
  a.loose === b.loose &&
  (a.loose || Math.max(a.grams, b.grams) <= Math.min(a.grams, b.grams) * SAME_SIZE);

/** De cada presentación, lo último que se anotó: el precio nuevo reemplaza al viejo. */
function latest(offers: Offer[]): Offer[] {
  const kept: Offer[] = [];
  // Del mismo día vale el primero: la lista llega de lo nuevo a lo viejo.
  for (const offer of [...offers].sort((a, b) => b.seenOn.localeCompare(a.seenOn))) {
    if (!kept.some((known) => sameKind(known, offer))) kept.push(offer);
  }
  return kept;
}

/** Ofertas que cuentan de un producto en una tienda: lo anotado hace poco manda. */
function current(offers: Offer[], today: string): Offer[] {
  const recent = (offer: Offer) =>
    offer.source === 'mine' && daysBetween(offer.seenOn, today) <= MINE_DAYS;
  const mine = latest(offers.filter(recent));
  if (mine.length > 0) return mine;
  const others = offers.filter((offer) => offer.source !== 'mine');
  return others.length > 0 ? others : latest(offers);
}

/** Gramos que se alcanzan a usar antes de que se echen a perder. */
function usableGrams(need: Need): number {
  const good = GOOD_BY_ID.get(need.good);
  if (!good) throw new Error(`Producto desconocido: «${need.good}»`);
  return need.grams * (good.freezes ? FROZEN_WEEKS : Math.max(1, good.keeps / 7));
}

function priced(need: Need, offer: Offer): Choice {
  if (offer.loose) {
    return { need, offer, packs: 1, cost: cents((offer.price * need.grams) / offer.grams) };
  }
  const packs = Math.max(1, Math.ceil((need.grams * (1 - TOLERANCE)) / offer.grams));
  return { need, offer, packs, cost: cents(offer.price * packs) };
}

/** De lo que se paga, lo que toca a esta semana: lo que dura no es gasto perdido. */
export function usedCost({ need, offer, packs, cost }: Choice): number {
  if (offer.loose) return cost;
  const usable = Math.min(packs * offer.grams, usableGrams(need));
  return cost * Math.min(1, need.grams / usable);
}

const byValue = (a: Choice, b: Choice) =>
  a.cost - b.cost ||
  perKg(a.offer) - perKg(b.offer) ||
  STORE_ORDER.indexOf(a.offer.store) - STORE_ORDER.indexOf(b.offer.store);

/** Lo que se puede comprar de un producto en esas tiendas. */
function candidates(need: Need, offers: Offer[], stores: StoreId[], today: string): Offer[] {
  return STORE_ORDER.filter((store) => stores.includes(store)).flatMap((store) => {
    const here = offers.filter((offer) => offer.good === need.good && offer.store === store);
    return here.length > 0 ? current(here, today) : [];
  });
}

export function choose(
  need: Need,
  offers: Offer[],
  stores: StoreId[],
  today: string,
): Choice | null {
  const choices = candidates(need, offers, stores, today).map((offer) => priced(need, offer));
  return choices.sort(byValue)[0] ?? null;
}

export function basketFor(
  needs: Need[],
  offers: Offer[],
  stores: StoreId[],
  today: string,
): Basket {
  const choices: Choice[] = [];
  const missing: Need[] = [];
  for (const need of needs) {
    const choice = choose(need, offers, stores, today);
    if (choice) choices.push(choice);
    else missing.push(need);
  }
  const total = cents(sum(choices.map((c) => c.cost)));
  const estimate = sum(choices.filter((c) => c.offer.source === 'estimate').map((c) => c.cost));
  return {
    stores: STORE_ORDER.filter((store) => choices.some((c) => c.offer.store === store)),
    choices,
    missing,
    total,
    estimated: total > 0 ? cents(estimate) / total : 0,
  };
}

/**
 * Pesos de más que se pagan en `base` frente a `other`, solo por lo que tiene
 * precio en las dos: así la persona puede comprobarlo producto por producto.
 */
export function savingAgainst(
  base: Basket,
  other: Basket,
  worth: (choice: Choice) => number = (choice) => choice.cost,
): number {
  const costs = new Map(base.choices.map((c) => [c.need.good, worth(c)]));
  return cents(sum(other.choices.map((c) => (costs.get(c.need.good) ?? worth(c)) - worth(c))));
}

const byComparable = (a: Ranked, b: Ranked) =>
  a.comparable - b.comparable ||
  a.basket.stores.length - b.basket.stores.length ||
  a.basket.missing.length - b.basket.missing.length;

/** Todas las formas de juntar `size` tiendas, en su orden. */
function combos(stores: StoreId[], size: number): StoreId[][] {
  if (size === 0) return [[]];
  return stores.flatMap((store, i) =>
    combos(stores.slice(i + 1), size - 1).map((rest) => [store, ...rest]),
  );
}

/** El mayor de los mejores precios de cada tienda: así, que falte algo nunca abarata. */
function dearest(need: Need, offers: Offer[], stores: StoreId[], today: string): number {
  return Math.max(0, ...stores.map((store) => choose(need, offers, [store], today)?.cost ?? 0));
}

/**
 * Las que tienen precio de casi todo lo cubrible; si ninguna llega, las que más
 * tengan. Tampoco compite la que se queda más de un 10 % atrás de la más
 * completa: el mercado es barato, pero ahí no está ni la leche ni la avena.
 */
function competing(ranked: Ranked[], coverable: number): Ranked[] {
  const most = Math.max(...ranked.map((r) => r.basket.choices.length));
  const close = Math.min(most - 1, most * 0.9);
  const enough = Math.max(close, Math.min(most, coverable * COVERAGE));
  return ranked.filter((r) => r.basket.choices.length >= enough).sort(byComparable);
}

export function shoppingPlan(
  needs: Need[],
  offers: Offer[],
  prefs: ShopPrefs,
  today: string,
): ShoppingPlan {
  const allowed = STORE_ORDER.filter((store) => prefs.stores.includes(store));
  /** Lo que tiene precio en al menos una de sus tiendas. */
  const coverable = needs.filter((n) => choose(n, offers, allowed, today)).length;
  const rank = (stores: StoreId[]): Ranked => {
    const basket = basketFor(needs, offers, stores, today);
    const elsewhere = basket.missing.map((n) => dearest(n, offers, allowed, today));
    return { stores, basket, comparable: cents(basket.total + sum(elsewhere)) };
  };
  const singles = allowed
    .map((store) => rank([store]))
    .filter((r) => r.basket.choices.length > 0);
  if (singles.length === 0) {
    return { single: [], best: basketFor(needs, offers, [], today), saving: 0 };
  }
  const first = competing(singles, coverable);
  const rest = singles
    .filter((r) => !first.includes(r))
    .sort((a, b) => b.basket.choices.length - a.basket.choices.length || byComparable(a, b));

  // Lo que ahorra frente a una sola parada: en caja y por lo que sí se va a usar.
  const base = first[0].basket;
  const paid = (r: Ranked) => savingAgainst(base, r.basket);
  const used = (r: Ranked) => savingAgainst(base, r.basket, usedCost);
  let best = first[0];
  for (let stops = 2; stops <= prefs.maxStops && stops <= allowed.length; stops += 1) {
    const ranked = combos(allowed, stops).map(rank);
    const complete = competing(ranked, coverable);
    const next = ranked
      // Sumarle una tienda a la mejor siempre se considera.
      .filter((r) => complete.includes(r) || best.stores.every((s) => r.stores.includes(s)))
      .sort(byComparable)
      .find((r) => {
        const extra = cents(Math.min(paid(r) - paid(best), used(r) - used(best)));
        return extra > 0 && extra >= prefs.minSaving && r.comparable <= best.comparable;
      });
    if (!next) break;
    best = next;
  }
  return {
    single: [...first, ...rest].map((r) => r.basket),
    best: best.basket,
    saving: paid(best),
  };
}

/** Los paquetes para dos semanas o más que salen bastante más baratos y sí se aprovechan. */
function bulkFor(choice: Choice, offers: Offer[], stores: StoreId[], today: string): BulkTip[] {
  const { need } = choice;
  const limit = perKg(choice.offer) * (1 - BULK_DISCOUNT);
  return stores
    .flatMap((store) => {
      const here = offers.filter((o) => o.good === need.good && o.store === store);
      return current(here, today);
    })
    .filter((offer) => !offer.loose && offer !== choice.offer)
    .filter((offer) => offer.grams >= need.grams * 2 && offer.grams <= usableGrams(need))
    .filter((offer) => perKg(offer) <= limit)
    .map((offer) => ({
      need,
      offer,
      weeks: Math.round(offer.grams / need.grams),
      savesPerKg: cents(perKg(choice.offer) - perKg(offer)),
    }))
    .filter((tip) => (tip.savesPerKg * tip.offer.grams) / 1000 >= BULK_SAVING);
}

export function bulkTips(
  needs: Need[],
  offers: Offer[],
  prefs: ShopPrefs,
  today: string,
): BulkTip[] {
  const { best } = shoppingPlan(needs, offers, prefs, today);
  const stores = STORE_ORDER.filter((store) => prefs.stores.includes(store));
  const weekly = (tip: BulkTip) => (tip.savesPerKg * tip.need.grams) / 1000;
  const bySaving = (a: BulkTip, b: BulkTip) => weekly(b) - weekly(a);
  // Solo la mejor de cada producto: tres avisos de lo mismo no ayudan.
  return best.choices
    .flatMap((choice) => bulkFor(choice, offers, stores, today).sort(bySaving).slice(0, 1))
    .sort(bySaving)
    .slice(0, MAX_TIPS);
}
