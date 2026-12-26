/**
 * Foto de un ticket, un anaquel, un folleto o la app de una tienda → precios de los
 * productos de la lista del súper. El modelo
 * copia lo impreso y dice a qué producto se parece; la app saca de ahí el
 * contenido, los kilos, la fecha y el precio. Puro.
 */
import { GOODS, type Good } from '../market/goods';
import { STORES, type StoreId } from '../market/types';
import { normalize } from '../foods/search';

/** Lo que se anota de cada renglón, igual que si la persona lo escribiera. */
export interface TicketLine {
  /** Producto de la lista; null si no es de los que compara la app. */
  good: string | null;
  /** Lo impreso, para que la persona lo reconozca. */
  text: string;
  /** Gramos de un paquete, o de lo que se pesó. Null si no se pudo saber. */
  grams: number | null;
  /** Se vendió por peso. */
  loose: boolean;
  /** Precio de un paquete, o de un kilo si es por peso. */
  price: number;
  /** Algo no cuadra: que la persona lo compare con su ticket. */
  doubt: boolean;
}

export interface Ticket {
  store: StoreId | null;
  /** AAAA-MM-DD, o null si no se lee. */
  date: string | null;
  lines: TicketLine[];
}

export const TICKET_PROMPT = `Lees fotos con precios de tiendas de México y las copias a renglones. Casi siempre es un ticket de súper; también puede ser la etiqueta de un anaquel, un folleto, un letrero de mercado o la pantalla de una tienda en línea. Si hay varias fotos, son partes seguidas de lo mismo, de arriba a abajo, y se traslapan un poco: no repitas un producto que sale en dos fotos.

Primer renglón: tienda | fecha
- tienda: ${Object.keys(STORES).join(', ')} u otra. Bodega Aurrerá es aurrera; un puesto o letrero a mano, mercado. Si no dice cuál es, ?
- fecha: la del ticket, tal como está impresa. Si no se ve o no es un ticket, ?

Después, un renglón por cada producto, en el orden en que salen, sin omitir ninguno y sin inventar:
número | producto | detalle | total
- número: el del producto de la LISTA que corresponde. Si no es ninguno (limpieza, refrescos, higiene, comida preparada), 0.
- producto: lo impreso, tal cual, con su contenido (18PZ, 400G, 1K), sin el código de barras.
- detalle: la línea de abajo si dice cuánto pesó o cuántos fueron («0.980 KG @ 169.00/KG», «2 X 29.50»). Si no hay, -
- total: lo que se pagó por ese producto. Con «2 X 29.50   59.00», 59.00.

Si no es un ticket, cambian el detalle y el total:
- detalle: si el precio es por kilo, «1.000 KG @ 24.90/KG»; si es por varios («2 x $50»), «2 X 25.00»; si no, -
- total: el precio de hoy. No el tachado, ni el de antes, ni lo que sale por 100 gramos, ni el que pide tarjeta.

No copies descuentos, impuestos, totales, cambio ni datos de la tarjeta. Si no hay precios, escribe: nada

LISTA:
${GOODS.map((good, i) => `${i + 1} ${good.name}`).join('\n')}`;

export const TICKET_ASK = 'Copia los precios.';

const MAX_LINES = 80;
const MAX_PRICE = 20_000;
const MAX_GRAMS = 50_000;
const MAX_AGE_DAYS = 180;

const toNumber = (text: string | undefined): number | null => {
  const value = Number((text ?? '').replace(/[$\s]/g, '').replace(/,(?=\d{3}\b)/g, '').replace(',', '.'));
  return text?.trim() && Number.isFinite(value) && value > 0 ? value : null;
};
const cents = (value: number) => Math.round(value * 100) / 100;
/** Iguales salvo por el redondeo del ticket. */
const close = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.05, b * 0.01);

// «18PZ», «400G», «1.36K», «12/1L», «4PK 140G».
const CONTENT =
  /(?:(\d{1,3})\s*(?:pzas?|pz|pk|pack|p|x|\/)\s*)?(\d+(?:[.,]\d+)?)\s*(kgs?|k|grs?|g|mls?|lts?|l|pzas?|pzs?|piezas?|p)\b/g;
const EGG_BOXES = /\b(6|12|18|24|30|36|60|90)\b/;

function gramsPer(unit: string, good: Good | null): number | null {
  if (/^k/.test(unit)) return 1000;
  if (/^g/.test(unit)) return 1;
  if (/^l/.test(unit)) return 1000 * (good?.liquid ?? 1);
  if (/^ml/.test(unit)) return good?.liquid ?? 1;
  return good?.piece?.grams ?? null;
}

/** Lo que trae un paquete, en gramos: 18 huevos son 900. */
function contentOf(printed: string, good: Good | null): number | null {
  const found = [...printed.matchAll(CONTENT)].at(-1);
  const box = good?.id === 'huevo' && !found ? EGG_BOXES.exec(printed)?.[1] : undefined;
  const amount = toNumber(found?.[2] ?? box);
  const each = gramsPer(found?.[3] ?? 'pz', good);
  if (amount === null || each === null) return null;
  const grams = Math.round((toNumber(found?.[1]) ?? 1) * amount * each);
  return grams >= 1 && grams <= MAX_GRAMS ? grams : null;
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** «20/12/26», «19-DIC-2026» o «2026/12/22». Tiene que ser reciente y no de mañana. */
export function ticketDate(text: string, today: string): string | null {
  const parts = /(\d{1,4})[^a-z\d]+(\d{1,2}|[a-z]{3,})[^a-z\d]+(\d{1,4})/.exec(normalize(text));
  if (!parts) return null;
  const [, a, middle, c] = parts;
  const month = /^\d/.test(middle) ? Number(middle) : MONTHS.indexOf(middle.slice(0, 3)) + 1;
  const year = (value: string) => (value.length === 4 ? Number(value) : 2000 + Number(value));
  // En México va primero el día; al revés solo si así tiene sentido.
  const options = a.length === 4 ? [[a, c]] : [[c, a], [a, c]];
  for (const [y, d] of options) {
    const day = new Date(Date.UTC(year(y), month - 1, Number(d)));
    if (Number.isNaN(day.getTime()) || day.getUTCMonth() !== month - 1 || day.getUTCDate() !== Number(d)) continue;
    const age = (Date.parse(`${today}T00:00:00Z`) - day.getTime()) / 86_400_000;
    if (age >= 0 && age <= MAX_AGE_DAYS) return day.toISOString().slice(0, 10);
  }
  return null;
}

/** En un ticket los kilos llevan tres decimales: «1,245 KG» no son mil. */
const WEIGHED = /(\d+)[.,](\d{1,3})\s*kgs?\b/;
const PER_KILO = /(\d[\d,]*[.,]\d{2})\s*\/\s*kg|kgs?\s*[@x*]\s*\$?\s*(\d[\d,]*[.,]\d{2})/;
const PIECES = 'pzas?|pzs?|piezas?|un|unid';
// «2 X 29.50», «2 x 59» o «3 PZA 39.00»; no «4 X 140G», que es lo que trae.
const COUNTED = new RegExp(
  `(?:^|\\s)(\\d{1,3})\\s*(?:(?:${PIECES})?\\s*[x@*]|(?:${PIECES})\\b)\\s*\\$?\\s*(\\d[\\d,]*(?:[.,]\\d{2})?)(?![\\d.,]|\\s*(?:g|gr|grs|kgs?|k|mls?|lts?|l)\\b)`,
);
/** Cuántos fueron, sin decir a cómo: «2 PZ», «CANT 6». */
const HOW_MANY = new RegExp(`(?:^|\\s)(\\d{1,3})\\s*(?:${PIECES})\\b|cant\\D{0,3}(\\d{1,3})`);

function lineOf(parts: string[]): TicketLine[] {
  if (parts.length < 4 || !/^\d+$/.test(parts[0])) return [];
  const good = GOODS[Number(parts[0]) - 1] ?? null;
  const text = parts[1].slice(0, 80);
  const total = toNumber(parts[3]);
  if (!text || total === null) return [];
  const printed = normalize(text);
  const detail = normalize(parts[2]);
  const base = { good: good?.id ?? null, text };

  const weighed = WEIGHED.exec(detail);
  const kilos = weighed && toNumber(`${weighed[1]}.${weighed[2]}`);
  if (kilos) {
    const perKilo = PER_KILO.exec(detail);
    const quoted = toNumber(perKilo?.[1] ?? perKilo?.[2]);
    const price = cents(total / kilos);
    const doubt = quoted !== null && !close(price, quoted);
    return price <= MAX_PRICE ? [{ ...base, grams: 1000, loose: true, price, doubt }] : [];
  }

  const counted = COUNTED.exec(detail);
  const count = counted ? Number(counted[1]) : 1;
  const each = toNumber(counted?.[2]);
  const price = each ?? total;
  const grams = contentOf(printed, good);
  const many = HOW_MANY.exec(detail);
  const pieces = many ? many[1] ?? many[2] : '1';
  // Varios, sin decir a cómo: el total no es el precio de uno. «18 PZ» de un 18PZ sí.
  const bundled = each === null && Number(pieces) > 1 && !printed.includes(pieces);
  // Con «2 X 29.50» el total es 59.00; si copió 29.50, el precio es el mismo.
  const doubt = bundled || (each !== null && !close(each * count, total) && !close(each, total));
  return price <= MAX_PRICE ? [{ ...base, grams, loose: false, price: cents(price), doubt }] : [];
}

// Aurrerá y Sam's van antes: sus tickets también dicen «Nueva Wal Mart».
const STORE_NAMES: [RegExp, StoreId][] = [
  [/aurrera/, 'aurrera'],
  [/sam'?s/, 'sams'],
  [/wal ?mart/, 'walmart'],
  [/soriana/, 'soriana'],
  [/chedraui/, 'chedraui'],
  [/mercado/, 'mercado'],
];
const storeOf = (text: string): StoreId | null =>
  STORE_NAMES.find(([name]) => name.test(normalize(text)))?.[1] ?? null;

/** Los renglones del modelo; lo que no tenga la forma pedida se ignora. */
export function readTicket(text: string, today: string): Ticket {
  const rows = text.split('\n').map((line) => line.split('|').map((part) => part.trim()));
  const head = rows.find((parts) => parts.length === 2);
  return {
    store: storeOf(head?.[0] ?? ''),
    date: ticketDate(head?.[1] ?? '', today),
    lines: rows.flatMap(lineOf).slice(0, MAX_LINES),
  };
}

/** Lejos de lo que cuesta en otras partes: casi siempre es un número mal leído. */
export function oddPrice(line: TicketLine, usualPerGram: number | null): boolean {
  if (!line.grams || !usualPerGram) return false;
  const ratio = line.price / line.grams / usualPerGram;
  return ratio < 0.35 || ratio > 3;
}
