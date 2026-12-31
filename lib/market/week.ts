/**
 * La semana de compras: sus menús, lo marcado en el teléfono y lo último visto
 * para usarlo sin señal. Puro: el almacenamiento se recibe de fuera.
 */
import { count, num } from '../format';
import { buildDayMenu, type MenuContext } from '../nutriplan/menu';
import { loadDay, type DayStorage } from '../nutriplan/menu-day';
import type { NutriPlanView } from '../nutriplan/store';
import type { DayMenu } from '../nutriplan/types';
import { addDays, datePart, shortDate } from '../stats/calendar';
import { GOOD_BY_ID } from './goods';
import { weightText } from './needs';
import type { OwnPrice } from './store';
import { STORES, type Choice, type Offer, type ShopPrefs, type StoreId } from './types';

const LAST = 'hierro83-super-ultimo';
const MARKS = 'hierro83-super-marcas';
/** Una compra por semana: al sexto día la lista vuelve a salir limpia. */
const MARK_DAYS = 6;

/** Olvida la última lista: era de un plan con menú. */
export const forgetLast = (storage: Pick<Storage, 'removeItem'>): void => storage.removeItem(LAST);

export type WeekPlan = Pick<NutriPlanView, 'answers' | 'targets'>;

/**
 * «Ya lo tengo» y «en el carrito»: qué producto y qué día se marcó. No depende del
 * día en que empieza la lista: la despensa se revisa el viernes y se compra el sábado.
 */
export interface Marks {
  have: Record<string, string>;
  done: Record<string, string>;
}
export const NO_MARKS: Marks = { have: {}, done: {} };

/** Ofertas publicadas de un producto; `on` vacío: venían incompletas y se vuelven a pedir. */
export interface Published {
  on: string;
  offers: Offer[];
}

/**
 * Junta una respuesta incompleta con lo que ya se tenía, tienda por tienda. Lo de
 * su ciudad manda; un estimado de otra no reemplaza un precio de la suya.
 */
export function mergeLate(before: Offer[], late: Offer[]): Offer[] {
  const locals = new Set(before.filter((o) => o.source === 'local').map((o) => o.store));
  const fresh = late.filter((o) => o.source === 'local' || !locals.has(o.store));
  const stores = new Set(fresh.map((o) => o.store));
  return [...fresh, ...before.filter((o) => !stores.has(o.store))];
}

export interface LastResult {
  /** AAAA-MM-DD en que se guardó. */
  on: string;
  plan: WeekPlan;
  prefs: ShopPrefs;
  prices: OwnPrice[];
  offers: Record<string, Published>;
}

/** Los siete días desde esa fecha, con lo que la persona cambió en su teléfono. */
export function weekContexts(plan: WeekPlan, start: string, storage: DayStorage | null): MenuContext[] {
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i);
    const { dishes, foods, dayType } = loadDay(storage, date);
    return {
      answers: plan.answers,
      target: plan.targets[dayType ?? 'default'] ?? plan.targets.default,
      date,
      overrides: { dishes, foods },
    };
  });
}

export const weekMenus = (plan: WeekPlan, start: string, storage: DayStorage | null): DayMenu[] =>
  weekContexts(plan, start, storage).map(buildDayMenu);

function read(storage: DayStorage | null, key: string): Record<string, unknown> {
  try {
    const saved: unknown = JSON.parse(storage?.getItem(key) ?? 'null');
    return isObject(saved) ? saved : {};
  } catch {
    return {};
  }
}

function write(storage: DayStorage | null, key: string, value: unknown): void {
  try {
    storage?.setItem(key, JSON.stringify(value));
  } catch {
    // Sin espacio o bloqueado: dura mientras la pantalla siga abierta.
  }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

/** Lo marcado en esta compra; lo de la anterior ya no cuenta. */
export function loadMarks(storage: DayStorage | null, today: string): Marks {
  const saved = read(storage, MARKS);
  const oldest = addDays(today, 1 - MARK_DAYS);
  const valid = (value: unknown) =>
    Object.fromEntries(
      Object.entries(isObject(value) ? value : {}).filter(
        (entry): entry is [string, string] =>
          typeof entry[1] === 'string' && entry[1] >= oldest && entry[1] <= today,
      ),
    );
  return { have: valid(saved.have), done: valid(saved.done) };
}

export function saveMarks(storage: DayStorage | null, marks: Marks): void {
  write(storage, MARKS, marks);
}

/** Pone o quita una marca. */
export function toggleMark(marks: Marks, kind: keyof Marks, good: string, today: string): Marks {
  const { [good]: known, ...rest } = marks[kind];
  return { ...marks, [kind]: known ? rest : { ...rest, [good]: today } };
}

const isOffer = (value: unknown): value is Offer =>
  isObject(value) &&
  typeof value.good === 'string' &&
  typeof value.store === 'string' &&
  typeof value.label === 'string' &&
  typeof value.seenOn === 'string' &&
  Number(value.grams) > 0 &&
  Number(value.price) > 0;

/** null si no hay nada guardado o está incompleto. */
export function loadLast(storage: DayStorage | null): LastResult | null {
  const { on, plan, prefs, prices, offers } = read(storage, LAST);
  if (typeof on !== 'string' || !isObject(plan) || !isObject(prefs)) return null;
  if (!isObject(plan.answers) || !isObject(plan.targets) || !isObject(plan.targets.default)) return null;
  if (strings(prefs.stores).length === 0) return null;
  const published: Record<string, Published> = {};
  for (const [good, entry] of Object.entries(isObject(offers) ? offers : {})) {
    if (!isObject(entry) || typeof entry.on !== 'string' || !Array.isArray(entry.offers)) continue;
    published[good] = { on: entry.on, offers: entry.offers.filter(isOffer) };
  }
  return {
    on,
    plan: plan as unknown as WeekPlan,
    prefs: prefs as unknown as ShopPrefs,
    prices: Array.isArray(prices) ? (prices.filter(isOffer) as OwnPrice[]) : [],
    offers: published,
  };
}

export function saveLast(storage: DayStorage | null, last: LastResult): void {
  write(storage, LAST, last);
}

export function priceChunks(goods: string[], size = 5): string[][] {
  return Array.from({ length: Math.ceil(goods.length / size) }, (_, i) =>
    goods.slice(i * size, (i + 1) * size),
  );
}

/** «Del jue 25 al mié 31 de dic». */
export function periodText(start: string): string {
  const end = addDays(start, 6);
  const day = (date: string) => `${datePart(date, { weekday: 'short' })} ${datePart(date, { day: 'numeric' })}`;
  const month = (date: string) => datePart(date, { month: 'short' });
  const first = month(start) === month(end) ? day(start) : `${day(start)} de ${month(start)}`;
  return `Del ${first} al ${day(end)} de ${month(end)}`;
}

/** De qué días son los precios elegidos: «Precios vistos del 16 al 22 dic»; null si no hay. */
export function seenText(choices: Choice[], today: string): string | null {
  const days = choices.map((c) => c.offer.seenOn).sort();
  if (days.length === 0) return null;
  const [first, last] = [days[0], days[days.length - 1]];
  if (first === last) return `Precios vistos el ${shortDate(last, today)}`;
  // En el mismo mes, el mes se dice una vez.
  const from = first.slice(0, 7) === last.slice(0, 7) ? datePart(first, { day: 'numeric' }) : shortDate(first, today);
  return `Precios vistos del ${from} al ${shortDate(last, today)}`;
}

/** Sin centavos: «$742». */
export const pesos = (value: number): string => `$${num(Math.round(value), 0)}`;

/** Para después de «en»: «en Walmart», «en el mercado». */
export const placeName = (store: StoreId): string =>
  store === 'mercado' ? 'el mercado' : STORES[store];

/** Lo que trae una oferta: «900 g», «1.5 kg», «12 huevos». */
export function contentText(offer: Pick<Offer, 'good' | 'grams'>): string {
  const piece = GOOD_BY_ID.get(offer.good)?.piece;
  if (piece) return count(Math.max(1, Math.round(offer.grams / piece.grams)), piece.one, piece.many);
  return weightText(offer.grams, GOOD_BY_ID.get(offer.good));
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Los precios que anota la persona no llevan nombre: se describen por su contenido. */
export const offerName = (offer: Offer): string =>
  capital(offer.label || `paquete de ${contentText(offer)}`);

/** Qué se pide en la tienda: «2 × Verde Valle, bolsa 900 g», «A granel: saladette», «Romana». */
export function offerLine({ offer, packs }: Choice): string {
  const good = GOOD_BY_ID.get(offer.good);
  // «Jitomate saladette» ya dice que es saladette.
  const said = good?.name.toLowerCase().includes(offer.label.toLowerCase());
  if (offer.loose) return said ? 'A granel' : `A granel: ${offer.label}`;
  // Suelto por pieza: cuántas son ya se ve arriba.
  if (offer.grams === good?.piece?.grams) return said ? '' : capital(offer.label);
  return `${packs} × ${offerName(offer)}`;
}
