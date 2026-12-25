/**
 * La cocina de la semana: cuánto cocer, qué lleva cada recipiente y dónde se guarda. Sale del menú,
 * así que lo que se cuece es exactamente lo que piden los recipientes. Puro.
 */
import { GOOD_BY_FOOD } from '../market/goods';
import { amountText, weightText } from '../market/needs';
import { measureOf } from '../nutriplan/menu';
import { POOL_BY_SLUG } from '../nutriplan/pool';
import type { DayMenu, MenuItem, SlotId } from '../nutriplan/types';
import { addDays, daysBetween } from '../stats/calendar';
import { COOKS, FRIDGE_DAYS, SAME_DAY, type Cook } from './cook';
import { placeJobs, type Job } from './order';
import type { Box, Fish, Gear, Kitchen, Portion, Step, Store } from './types';

/** Días que cubre, contando el de cocinar: los mismos que la lista del súper. */
export const KITCHEN_DAYS = 7;
/** El día de cocinar, lo de la mañana ya pasó. */
const BEFORE_COOKING: SlotId[] = ['desayuno', 'media-manana'];
/** El pescado crudo aguanta hasta el día siguiente. */
const RAW_FISH_DAYS = 1;
/** Un recipiente para compartir no pasa de un kilo: más grande tarda en enfriarse. */
const SHARED_GRAMS = 1000;
/** Lo que cabe en una charola, en una sola capa, y las que caben en el horno. */
const TRAY_GRAMS = 1200;
const TRAYS = 2;
/** Repartir cada recipiente, y limpiar al final. */
const PACK_MINUTES = 2;
const CLEAN_MINUTES = 10;

const cookOf = (slug: string): Cook => COOKS[slug]!;
const freezes = (slug: string) => cookOf(slug).freezes !== false;
const keeps = (slug: string) => cookOf(slug).fridge ?? FRIDGE_DAYS;
const grows = (slug: string) => COOKS[slug]?.grows ?? 1;

const total = (portions: readonly { grams: number }[]) => portions.reduce((sum, { grams }) => sum + grams, 0);

/** Como se come; el menú cuenta en seco lo que crece al remojarlo. */
function portion({ slug, name, grams, measure }: MenuItem, byHand: boolean): Portion {
  const cooked = grams * grows(slug);
  return { slug, name, grams: cooked, measure: cooked === grams ? measure : measured(slug, cooked, byHand) };
}

/** Cuánto es ya cocido. Las medidas con la mano están en lo que cuenta el menú. */
function measured(slug: string, cooked: number, byHand: boolean): string {
  const food = POOL_BY_SLUG.get(slug)!;
  if (byHand) return measureOf(food, cooked / grows(slug), true);
  return food.unit.one === 'g' ? weightText(cooked) : measureOf(food, cooked);
}

/** Lleva su recipiente: carne o soya; o, en la comida y la cena, dos cosas cocidas. */
function isPlate(slot: SlotId, cooked: readonly MenuItem[]): boolean {
  if (cooked.some(({ slug }) => POOL_BY_SLUG.get(slug)?.group === 'carnes' || slug === 'soya-texturizada-seca')) return true;
  return cooked.length >= 2 && (slot === 'comida' || slot === 'cena');
}

/** `menus`: siete días desde el de cocinar. */
export function planKitchen(menus: readonly DayMenu[], day: string, gear: Gear, byHand = false): Kitchen {
  const boxes: Box[] = [];
  /** Lo que solo acompaña: se junta por alimento. */
  const sides = new Map<string, { date: string; portion: Portion }[]>();
  const fish = new Map<string, Fish>();

  menus.forEach((menu, offset) => {
    const date = addDays(day, offset);
    for (const { slot, label, title, items } of menu.meals) {
      if (offset === 0 && BEFORE_COOKING.includes(slot)) continue;
      const cooked = items.filter(({ slug }) => COOKS[slug] && !cookOf(slug).sauce);
      const plate = isPlate(slot, cooked);
      for (const item of items) {
        if (SAME_DAY[item.slug]) {
          const one = fish.get(item.slug) ?? { slug: item.slug, name: item.name, how: SAME_DAY[item.slug]!, portions: [] };
          one.portions.push({ date, amount: amountOf(item.slug, item.grams), store: offset <= RAW_FISH_DAYS ? 'fridge' : 'freezer' });
          fish.set(item.slug, one);
        } else if (COOKS[item.slug] && (!plate || cookOf(item.slug).sauce)) {
          sides.set(item.slug, [...(sides.get(item.slug) ?? []), { date, portion: portion(item, byHand) }]);
        }
      }
      if (!plate) continue;
      // Lo que no se congela y no aguanta tantos días se cuece a media semana.
      const later = cooked.filter(({ slug }) => !freezes(slug) && offset > keeps(slug));
      const foods = cooked.filter((item) => !later.includes(item));
      const lasts = Math.min(...foods.map(({ slug }) => keeps(slug)));
      const store: Store =
        offset === 0 && slot === 'comida' ? 'now' : !foods.length ? 'midweek' : offset <= lasts ? 'fridge' : 'freezer';
      boxes.push({
        id: `${date} ${slot}`,
        date,
        until: date,
        meal: { slot, label, title },
        foods: foods.map((item) => portion(item, byHand)),
        later: later.map((item) => portion(item, byHand)),
        fresh: items.filter(({ slug }) => !COOKS[slug] || cookOf(slug).sauce).map((item) => portion(item, byHand)),
        store,
      });
    }
  });

  const shared = [...sides].flatMap(([slug, uses]) => {
    const near = uses.filter(({ date }) => daysBetween(day, date) <= keeps(slug));
    const far = uses.filter((use) => !near.includes(use));
    return [
      ...sharedBoxes(slug, near, 'fridge', byHand),
      ...sharedBoxes(slug, far, freezes(slug) ? 'freezer' : 'midweek', byHand),
    ];
  });
  boxes.push(...shared);

  /** Cuánto de cada cosa se cuece: al principio y a media semana. */
  const first = new Map<string, number>();
  const second = new Map<string, number>();
  for (const { foods, later, store } of boxes) {
    for (const { slug, grams } of foods) {
      const into = store === 'midweek' ? second : first;
      into.set(slug, (into.get(slug) ?? 0) + grams);
    }
    for (const { slug, grams } of later) second.set(slug, (second.get(slug) ?? 0) + grams);
  }

  const main = steps(first, gear, byHand);
  const repeat = steps(second, gear, byHand);
  const wants = boxes.filter(({ later, store }) => later.length || store === 'midweek').map(({ date }) => date).sort();
  const packed = boxes.filter(({ store }) => store === 'fridge' || store === 'freezer').length;
  const packing = packed ? packed * PACK_MINUTES + CLEAN_MINUTES : 0;
  return {
    day,
    soak: [...first.keys()].filter((slug) => cookOf(slug).soak).map((slug) => ({ id: slug, raw: rawText(slug, first.get(slug)!) })),
    steps: main.steps,
    fish: [...fish.values()],
    boxes,
    midweek: wants.length ? { date: addDays(wants[0], -1), steps: repeat.steps } : null,
    minutes: { total: main.total + packing, hands: main.hands + packing },
  };
}

/** Lo que pesa crudo o en seco. */
const rawGrams = (slug: string, cooked: number) => (cooked / grows(slug)) * GOOD_BY_FOOD.get(slug)!.foods[slug];

/**
 * «850 g», «1 pieza». Al gramo más cercano de diez: la lista del súper ya redondeó el total hacia
 * arriba, y si cada porción lo hiciera otra vez, la última no alcanzaría.
 */
function amountOf(slug: string, cooked: number): string {
  const good = GOOD_BY_FOOD.get(slug)!;
  const grams = rawGrams(slug, cooked);
  return good.piece ? amountText({ good: good.id, grams }) : weightText(Math.max(1, Math.round(grams / 10)) * 10);
}

/** «850 g de frijol negro». */
function rawText(slug: string, grams: number): string {
  const { name } = GOOD_BY_FOOD.get(slug)!;
  return `${amountOf(slug, grams)} de ${name.charAt(0).toLowerCase()}${name.slice(1)}`;
}

function sharedBoxes(slug: string, uses: { date: string; portion: Portion }[], store: Store, byHand: boolean): Box[] {
  if (!uses.length) return [];
  const food = POOL_BY_SLUG.get(slug)!;
  const boxes: Box[] = [];
  let open: typeof uses = [];
  const close = () => {
    if (!open.length) return;
    const grams = total(open.map((use) => use.portion));
    boxes.push({
      id: `${slug} ${open[0].date}`,
      date: open[0].date,
      until: open[open.length - 1].date,
      meal: null,
      foods: [{ slug, name: food.name, grams, measure: measured(slug, grams, byHand) }],
      later: [],
      fresh: [],
      store,
    });
    open = [];
  };
  for (const use of uses) {
    const full = total(open.map((one) => one.portion)) + use.portion.grams > SHARED_GRAMS;
    // Descongelado aguanta lo mismo que recién hecho, y cuenta desde la noche anterior.
    const old = store === 'freezer' && open.length > 0 && daysBetween(open[0].date, use.date) >= Math.max(1, keeps(slug));
    if (open.length && (full || old)) close();
    open.push(use);
  }
  close();
  return boxes;
}

function steps(amounts: ReadonlyMap<string, number>, gear: Gear, byHand: boolean): { steps: Step[]; total: number; hands: number } {
  const jobs = [...amounts].map(([slug, grams]): Job & { how: string; rounds: number } => {
    const cook = cookOf(slug);
    const other = (gear.pressure && cook.pressure) || (gear.oven && cook.oven) || null;
    const raw = rawGrams(slug, grams);
    const baked = other !== null && other === cook.oven;
    const inPan = other || !cook.batch ? 0 : Math.max(1, Math.ceil(raw / cook.batch[0])) * cook.batch[1];
    const trays = Math.max(1, Math.ceil(raw / TRAY_GRAMS));
    const rounds = baked ? Math.ceil(trays / TRAYS) : 1;
    return {
      id: slug,
      how: other?.how ?? cook.how,
      hands: cook.hands + inPan,
      alone: (other?.alone ?? cook.alone) * rounds,
      after: cook.after ?? 0,
      on: baked ? 'oven' : cook.where,
      trays: Math.min(trays, TRAYS),
      rounds,
    };
  });
  const { placed, total: minutes, hands } = placeJobs(jobs);
  const byId = new Map(jobs.map((job) => [job.id, job]));
  return {
    total: minutes,
    hands,
    steps: placed.map(({ id, at, wait, hands: start, alone, after }) => {
      const food = POOL_BY_SLUG.get(id)!;
      const grams = amounts.get(id)!;
      return {
        id,
        name: food.name,
        raw: rawText(id, grams),
        yields: measured(id, grams, byHand),
        how: byId.get(id)!.how,
        centre: cookOf(id).centre ?? null,
        at,
        wait,
        hands: start + after,
        alone,
        rounds: byId.get(id)!.rounds,
      };
    }),
  };
}
