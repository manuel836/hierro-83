/**
 * Menú de un día: qué platillo va en cada comida, con qué alimentos y cuánto
 * de cada uno. Puro y determinista: el mismo contexto da el mismo menú.
 */
import type { NutritionTarget } from '../foods/store';
import { GOOD_BY_FOOD } from '../market/goods';
import { DISHES, type Dish, type DishSlot, type MealKind } from './dishes';
import { slotsFor } from './plan';
import { fits, handUnit, POOL_BY_SLUG, titleName } from './pool';
import { clamp, distance, enoughProtein, LEAST, MOST, onTarget, PROTEIN_FLOOR, scaleFor } from './rest';
import type {
  DayMenu,
  Done,
  FoodRole,
  MealSlot,
  MenuItem,
  MenuMeal,
  MenuOverrides,
  NutriAnswers,
  PoolFood,
  PoolGroup,
  SlotId,
} from './types';
import { VALUES } from './values';

export interface MenuContext {
  answers: NutriAnswers;
  /** Meta de ESE día. */
  target: NutritionTarget;
  /** AAAA-MM-DD, semilla de la variedad. */
  date: string;
  overrides?: MenuOverrides;
  /** Lo que ya se comió, si una comida fue otra cosa. */
  done?: Done;
}

/** Carbohidrato del día en cetogénica; el tope es 50 g y se apunta abajo. */
const KETO_MAX_CARBS_G = 40;
const KETO_CAP_G = 50;
/** Sodio de los alimentos al que se apunta con poca sal. */
const SODIUM_MAX_MG = 2100;
/** Para los demás, por cada kcal: unos 2,800 mg en un día de 2,500 kcal. */
const SODIUM_PER_KCAL = 1.1;
/** Fibra por kcal que se procura no pasar: mucho frijol en un día cae pesado. */
const FIBER_PER_KCAL = 0.018;
/** Cucharaditas de aceite por comida, salvo en las dietas altas en grasa. */
const MAX_OIL = 3;
/** Comida grande: desde aquí caben la porción máxima de tortilla o arroz y más aceite. */
const BIG_MEAL_KCAL = 900;

// ------------------------------------------------------------ Preferencia

/** Número estable en [0,1) a partir de un texto (FNV-1a y mezcla final). */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Para comprar una vez por semana y que alcance: `days` días tipo se turnan
 * (A, B, C, A…) con los productos de una canasta corta, tantos por grupo.
 */
const VARIETY: Record<
  NutriAnswers['budget'],
  { days: number; basket: Record<PoolGroup, number> }
> = {
  tight: {
    days: 2,
    basket: { carnes: 2, pescados: 1, lacteos: 3, leguminosas: 2, cereales: 3, frutas: 2, verduras: 5, grasas: 2, extras: 2 },
  },
  normal: {
    days: 3,
    basket: { carnes: 3, pescados: 1, lacteos: 3, leguminosas: 2, cereales: 4, frutas: 3, verduras: 6, grasas: 3, extras: 2 },
  },
  free: {
    days: 5,
    basket: { carnes: 4, pescados: 2, lacteos: 4, leguminosas: 3, cereales: 5, frutas: 4, verduras: 8, grasas: 4, extras: 3 },
  },
};
/** Días que un producto conserva su lugar en la canasta; no todos cambian a la vez. */
const BASKET_DAYS = 35;

/** El contexto con el turno y la canasta ya resueltos. */
interface Kitchen extends MenuContext {
  turn: Turn;
  /** null: ese día se cocina con todo, porque con la canasta no cuadraba. */
  basket: Set<string> | null;
}

interface Turn {
  day: number;
  /** Qué día tipo toca. */
  position: number;
  /** Cuántas veces se ha renovado. */
  round: number;
  /** Día en que se estrenó: con la canasta de entonces se queda. */
  born: number;
}

/** Cada semana se estrena un día tipo. Con menú fijo hay dos y no cambian. */
function turnOf({ answers, date }: MenuContext): Turn {
  const day = Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
  if (answers.method === 'structured') {
    return { day, position: new Date(day * 86_400_000).getUTCDay() % 2, round: 0, born: 0 };
  }
  const { days } = VARIETY[answers.budget];
  const position = day % days;
  const round = Math.floor((day - 7 * position) / (7 * days));
  return { day, position, round, born: 7 * (position + days * round) };
}

const lowSalt = (a: NutriAnswers) => a.lowSodium || a.method === 'dash';

function allowed(slug: string, a: NutriAnswers): boolean {
  const food = POOL_BY_SLUG.get(slug);
  return (
    !!food &&
    VALUES.has(slug) &&
    fits(food, a.diet, a.allergens) &&
    !a.excluded.includes(slug) &&
    !a.unavailable.includes(slug) &&
    !(food.salty && lowSalt(a))
  );
}

const isSoy = (slug: string) => POOL_BY_SLUG.get(slug)?.allergens.includes('soy') ?? false;

/** Quien come carne o pescado no espera tofu ni soya, salvo que le guste. */
function soyPenalty({ diet, favorites, budget }: NutriAnswers, slugs: string[]): number {
  if (diet === 'vegan' || diet === 'vegetarian') return 0;
  if (!slugs.length || !slugs.every(isSoy) || slugs.some((s) => favorites.includes(s))) return 0;
  // La soya texturizada rinde: con presupuesto ajustado sale de vez en cuando.
  return budget === 'tight' && slugs.includes('soya-texturizada-seca') ? 0.4 : 1;
}

/** Lo que pesa el precio al llenar la canasta. */
const PRICE = {
  tight: { 1: 0, 2: 0.3, 3: 1 },
  normal: { 1: 0, 2: 0.1, 3: 0.35 },
  free: { 1: 0, 2: 0, 3: 0 },
} as const;

/** Qué producto se compra: la pechuga asada y la deshebrada son la misma. */
const goodOf = (slug: string) => GOOD_BY_FOOD.get(slug)?.id ?? slug;
/** Costo de cada producto: el de su alimento más barato. */
const COST = new Map<string, number>();
for (const { slug, cost } of POOL_BY_SLUG.values()) {
  COST.set(goodOf(slug), Math.min(cost, COST.get(goodOf(slug)) ?? cost));
}

/** Lugar en la fila para entrar a la canasta; menor, antes. Cambia cada cinco semanas. */
function basketScore(answers: NutriAnswers, slug: string, born: number): number {
  const { favorites, budget } = answers;
  const food = POOL_BY_SLUG.get(slug)!;
  const good = goodOf(slug);
  const period = Math.floor((born + Math.floor(hash(good) * BASKET_DAYS)) / BASKET_DAYS);
  return (
    hash(`${good}|${period}`) +
    PRICE[budget][food.cost] +
    // Los embutidos, solo de vez en cuando.
    (food.group === 'carnes' && food.salty ? 0.4 : 0) +
    soyPenalty(answers, [slug]) -
    (favorites.includes(slug) ? 0.6 : 0)
  );
}

/** Los productos con los que se cocina en esos días, elegidos como si no faltara ninguno. */
function basketOf(answers: NutriAnswers, born: number): Set<string> {
  const basket = new Set<string>();
  for (const [group, size] of Object.entries(VARIETY[answers.budget].basket)) {
    const goods = new Map<string, number>();
    for (const [slug, food] of POOL_BY_SLUG) {
      if (food.group !== group || !allowed(slug, answers)) continue;
      const score = basketScore(answers, slug, born);
      goods.set(goodOf(slug), Math.min(score, goods.get(goodOf(slug)) ?? Infinity));
    }
    const ranked = [...goods].sort(([, x], [, y]) => x - y).slice(0, size);
    for (const [good] of ranked) basket.add(good);
  }
  return basket;
}

/**
 * El atún trae mercurio: va en un día tipo de cada tres (de dos, si solo hay
 * dos) y una vez al día, salvo que las alergias no dejen otro platillo.
 */
const TUNA = 'atun-agua-lata';
const offToday = (ctx: Kitchen, slug: string) => slug === TUNA && ctx.turn.position % 3 !== 0;

const inBasket = (ctx: Kitchen, slug: string) =>
  (ctx.basket?.has(goodOf(slug)) ?? true) && !offToday(ctx, slug);

/** Lo de fuera de la canasta va después de todo lo de adentro. */
const OUTSIDE = 10;

/** Menor es mejor. Cada alimento tiene su número: quitar uno no baraja el resto. */
function foodScore(ctx: Kitchen, slot: SlotId, slug: string): number {
  const { favorites, method, budget } = ctx.answers;
  const food = POOL_BY_SLUG.get(slug)!;
  const { position, born } = ctx.turn;
  // En cetogénica, por cada 5 g de carbohidrato de su porción mínima pierde un turno.
  const carbs =
    method === 'keto' ? (VALUES.get(slug)!.carbs * food.min * food.unit.grams) / 500 : 0;
  const turn = inBasket(ctx, slug)
    ? hash(`${position}|${born}|${slot}|${slug}`) +
      (budget === 'tight' ? 0.5 * (food.cost - 1) : 0) -
      (favorites.includes(slug) ? 0.3 : 0)
    : OUTSIDE + basketScore(ctx.answers, slug, born);
  return turn + carbs + (offToday(ctx, slug) ? OUTSIDE : 0);
}

/** Por grupos: los de la forma de comer elegida, los demás y los de pura soya. */
function inGroups(answers: NutriAnswers, slot: SlotId, dishes: Dish[]): Dish[][] {
  const { method } = answers;
  const onlySoy = (dish: Dish) =>
    dish.slots.some((s) => !s.optional && soyPenalty(answers, s.foods) === 1);
  // Con la flexible va todo, menos los pensados solo para pocos carbohidratos.
  const lowCarb = (dish: Dish) => dish.suits.every((m) => m === 'keto' || m === 'low-carb');
  const suits = (dish: Dish) =>
    method === 'flexible' ? !lowCarb(dish) : dish.suits.includes(method);
  const usual = dishes.filter((dish) => !onlySoy(dish));
  const own = usual.filter(suits);
  // Con menos de tres suyos se aburre: rotan con los demás.
  const groups = own.length >= 3 ? [own, usual.filter((dish) => !suits(dish))] : [usual];
  const byHash = (x: Dish, y: Dish) => hash(`${slot}|${x.id}`) - hash(`${slot}|${y.id}`);
  return [...groups, dishes.filter(onlySoy)]
    .filter((group) => group.length > 0)
    .map((group) => [...group].sort(byHash));
}

const KIND: Record<SlotId, MealKind> = {
  desayuno: 'breakfast',
  comida: 'lunch',
  cena: 'dinner',
  'media-manana': 'snack',
  tarde: 'snack',
  noche: 'snack',
};
const PREP = { none: 0, quick: 1, cook: 2 } as const;

const complete = new WeakMap<NutriAnswers, NutriAnswers>();
/** Las mismas respuestas, como si no faltara ningún alimento. */
function nothingMissing(answers: NutriAnswers): NutriAnswers {
  if (answers.excluded.length + answers.unavailable.length === 0) return answers;
  const known = complete.get(answers) ?? { ...answers, excluded: [], unavailable: [] };
  complete.set(answers, known);
  return known;
}
const withEverything = (ctx: Kitchen): Kitchen => ({
  ...ctx,
  answers: nothingMissing(ctx.answers),
});

/**
 * Platillos de esa comida por grupos, como si no faltara nada, y los que sí se
 * pueden armar. Separarlos evita que quitar un alimento mueva los turnos.
 */
function dishesFor(ctx: Kitchen, slot: SlotId): { groups: Dish[][]; possible: Dish[] } {
  const makeable = ({ answers: a }: Kitchen) =>
    DISHES.filter(
      (dish) =>
        dish.at.includes(KIND[slot]) &&
        (a.method !== 'keto' || dish.suits.includes('keto')) &&
        dish.slots.every((s) => s.optional || s.foods.some((f) => allowed(f, a))),
    );
  const possible = makeable(ctx);
  // Si con lo que puede cocinar no hay nada, se sube un nivel.
  let level: number = PREP[ctx.answers.cooking];
  while (level < 2 && !possible.some((dish) => PREP[dish.prep] <= level)) level += 1;
  const all = makeable(withEverything(ctx)).filter((dish) => PREP[dish.prep] <= level);
  return { groups: inGroups(ctx.answers, slot, all), possible };
}

// -------------------------------------------------------------- Alimentos

interface Pick {
  place: DishSlot;
  food: PoolFood;
  /** Lugar opcional que ya entró: se queda. */
  kept?: true;
}

/**
 * El alimento de cada lugar que no es opcional (los opcionales los decide
 * solveMeal). `avoid`: productos que ya fueron la proteína de otra comida.
 */
function pickFoods(ctx: Kitchen, slot: SlotId, dish: Dish, avoid: Set<string>): Pick[] {
  const picks: Pick[] = [];
  for (const place of dish.slots.filter((s) => !s.optional)) {
    const options = place.foods
      .filter((f) => allowed(f, ctx.answers) && !picks.some((p) => p.food.slug === f))
      .map((f) => ({ f, score: foodScore(ctx, slot, f) }))
      .sort((x, y) => x.score - y.score)
      .map(({ f }) => f);
    if (options.length === 0) continue;
    let slug = options[0];
    const isMainProtein = place.role === 'protein' && !picks.some((p) => p.place.role === 'protein');
    if (isMainProtein && avoid.has(goodOf(slug))) {
      // Se repite antes que comprar otra carne; el atún, nunca.
      const other = options.find((f) => !avoid.has(goodOf(f)));
      if (other && (inBasket(ctx, other) || slug === TUNA)) slug = other;
    }
    picks.push({ place, food: POOL_BY_SLUG.get(slug)! });
  }
  return picks;
}

/** Producto que hace de proteína principal. */
const mainProtein = (picks: Pick[]): string | undefined => {
  const slug = picks.find((p) => p.place.role === 'protein')?.food.slug;
  return slug && goodOf(slug);
};

/** Aplica los cambios de alimento de esa comida, si caben en el mismo lugar. */
function swapFoods(ctx: Kitchen, picks: Pick[], swaps: Record<string, string>): Pick[] {
  const result = [...picks];
  result.forEach(({ place, food }, i) => {
    let slug = food.slug;
    const seen = new Set<string>();
    while (swaps[slug] && !seen.has(slug)) {
      seen.add(slug);
      slug = swaps[slug];
    }
    const taken = result.some((p, j) => j !== i && p.food.slug === slug);
    if (place.foods.includes(slug) && allowed(slug, ctx.answers) && !taken) {
      // Lo que la persona pidió se queda, aunque el lugar fuera opcional.
      if (slug !== food.slug) result[i] = { place, food: POOL_BY_SLUG.get(slug)!, kept: true };
    }
  });
  return result;
}

// ------------------------------------------------------------- Cantidades

interface Goal {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  /** Tope de carbohidrato en cetogénica; Infinity en las demás. */
  maxCarbs: number;
  /** Lo que se procura no pasar de sodio y de fibra. */
  maxSodium: number;
  maxFiber: number;
  maxOil: number;
}

/** Ración normal de verdura y de fruta, en gramos. */
const NORMAL_GRAMS: Partial<Record<FoodRole, number>> = { vegetable: 120, fruit: 150 };

/** Lo que limita a una comida que se vuelve a servir. */
interface Limits {
  /** Calorías de las que no baja ni pasa. */
  kcal: [least: number, most: number];
  /** Entre qué pasos se mueve cada alimento y a cuál tiende. */
  items: { min: number; max: number; normal: number }[];
}

/** Cuántos pasos de cada alimento acercan más la comida a su meta. */
function solve(picks: Pick[], goal: Goal, only?: Limits): { steps: number[]; error: number } {
  // Ocho tortillas son normales en una comida de 1,000 kcal, no en una de 500.
  const room = Math.min(1, Math.max(0.5, goal.kcal / BIG_MEAL_KCAL));
  const maxOil = room < 1 ? goal.maxOil : goal.maxOil + 2;
  const items = picks.map(({ place, food, kept }, i) => {
    const v = VALUES.get(food.slug)!;
    const grams = food.unit.grams * food.step;
    const min = Math.round(food.min / food.step);
    const limit = place.role === 'carb' ? food.max * room : food.max;
    const oil = food.slug.startsWith('aceite-');
    const max = Math.max(min, Math.round((oil ? Math.min(maxOil, limit) : limit) / food.step));
    const normal = NORMAL_GRAMS[place.role];
    return {
      role: place.role,
      optional: place.optional === true && !kept,
      min,
      max,
      normal: normal ? Math.min(max, Math.max(min, normal / grams)) : null,
      ...only?.items[i],
      kcal: (v.kcal * grams) / 100,
      protein: (v.protein * grams) / 100,
      carbs: (v.carbs * grams) / 100,
      fat: (v.fat * grams) / 100,
      sodium: (v.sodium * grams) / 100,
      fiber: (v.fiber * grams) / 100,
    };
  });

  const errorOf = (steps: number[]) => {
    let kcal = 0;
    let protein = 0;
    let carbs = 0;
    let fat = 0;
    let sodium = 0;
    let fiber = 0;
    let shape = 0;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const n = steps[i];
      kcal += item.kcal * n;
      protein += item.protein * n;
      carbs += item.carbs * n;
      fat += item.fat * n;
      sodium += item.sodium * n;
      fiber += item.fiber * n;
      // Lo opcional entra si ayuda; las salsas y el limón, si no estorban.
      if (item.optional && (item.role === 'extra') === (n === 0)) shape += 0.02;
      if (n === 0) continue;
      if (item.normal !== null) shape += 0.4 * ((n - item.normal) / item.normal) ** 2;
      else shape += 0.15 * ((n - (item.min + item.max) / 2) / item.max) ** 2;
    }
    const off = (value: number, wanted: number, floor: number) =>
      ((value - wanted) / Math.max(wanted, floor)) ** 2;
    // Pesa más que lo demás: es un tope, no una preferencia.
    const outside = only ? Math.max(0, only.kcal[0] - kcal, kcal - only.kcal[1]) : 0;
    return (
      4 * outside +
      shape +
      25 * off(kcal, goal.kcal, 100) +
      (protein < goal.protein ? 10 : 0.5) * off(protein, goal.protein, 10) +
      1.5 * off(carbs, goal.carbs, 20) +
      1.5 * off(fat, goal.fat, 10) +
      Math.max(0, carbs - goal.maxCarbs) * 50 +
      Math.max(0, sodium - goal.maxSodium) / 200 +
      0.3 * (Math.max(0, fiber - goal.maxFiber) / 10) ** 2
    );
  };

  const steps = items.map((item) => (item.optional ? 0 : Math.round((item.min + item.max) / 2)));
  let error = errorOf(steps);
  const keep = (i: number, n: number) => {
    const before = steps[i];
    steps[i] = n;
    const next = errorOf(steps);
    if (next < error - 1e-9) {
      error = next;
      return true;
    }
    steps[i] = before;
    return false;
  };
  const valid = (i: number, n: number) =>
    (n >= items[i].min && n <= items[i].max) || (n === 0 && items[i].optional);

  /** Sube uno y baja otro: saca al descenso de los empates entre dos alimentos. */
  const trade = () => {
    for (let i = 0; i < items.length; i++) {
      for (let j = 0; j < items.length; j++) {
        if (i === j || !valid(i, steps[i] + 1) || !valid(j, steps[j] - 1)) continue;
        steps[i] += 1;
        if (keep(j, steps[j] - 1)) return true;
        steps[i] -= 1;
      }
    }
    return false;
  };

  for (let pass = 0; pass < 30; pass++) {
    let moved = false;
    items.forEach((item, i) => {
      if (item.optional && keep(i, 0)) moved = true;
      for (let n = item.min; n <= item.max; n++) if (keep(i, n)) moved = true;
    });
    if (!moved && !trade()) break;
  }
  return { steps, error };
}

// ------------------------------------------------------------------- Menú

/** Lo que le toca a cada comida según su parte de cada macro. */
function shares(target: NutritionTarget, slots: MealSlot[]) {
  const macroKcal = target.proteinG * 4 + target.carbsG * 4 + target.fatG * 9;
  return slots.map((s) => {
    const protein = target.proteinG * s.protein;
    const carbs = target.carbsG * s.carbs;
    const fat = target.fatG * s.fat;
    const part = macroKcal > 0 ? (protein * 4 + carbs * 4 + fat * 9) / macroKcal : 1 / slots.length;
    return { kcal: target.kcal * part, protein, carbs, fat };
  });
}

/**
 * Cerca de su parte: con 6 % por comida, el día casi siempre queda dentro del
 * 7 %. Con canasta, a la proteína se le deja más margen: lo que falte lo ponen
 * las comidas siguientes.
 */
const fitsGoal = (ctx: Kitchen, picks: Pick[], steps: number[], goal: Goal) => {
  let kcal = 0;
  let protein = 0;
  let carbs = 0;
  picks.forEach(({ food }, i) => {
    const v = VALUES.get(food.slug)!;
    const grams = steps[i] * food.step * food.unit.grams;
    kcal += (v.kcal * grams) / 100;
    protein += (v.protein * grams) / 100;
    carbs += (v.carbs * grams) / 100;
  });
  return (
    Math.abs(kcal - goal.kcal) <= goal.kcal * 0.06 &&
    protein >= goal.protein * (ctx.basket ? 0.8 : 0.9) &&
    carbs <= goal.maxCarbs
  );
};

/** Topes de una parte del día: el carbohidrato y la fibra van juntos. */
const limits = ({ answers: a, target }: MenuContext, carbShare: number, sodiumShare: number) => ({
  maxCarbs: a.method === 'keto' ? KETO_MAX_CARBS_G * carbShare : Infinity,
  maxSodium: (lowSalt(a) ? SODIUM_MAX_MG : target.kcal * SODIUM_PER_KCAL) * sodiumShare,
  maxFiber: target.kcal * FIBER_PER_KCAL * carbShare,
  maxOil: a.method === 'keto' || a.method === 'low-carb' ? Infinity : MAX_OIL,
});

/**
 * Cantidades de la comida. Lo opcional se suma de a un lugar: se queda la
 * primera opción, por preferencia, que ayude. Así quitar una que no sale no
 * cambia nada.
 */
function solveMeal(ctx: Kitchen, slot: SlotId, dish: Dish, required: Pick[], goal: Goal) {
  const order = (p: Pick) => dish.slots.indexOf(p.place);
  let best = { picks: required, ...solve(required, goal) };
  for (const place of dish.slots.filter((s) => s.optional)) {
    const options = place.foods
      .filter((f) => allowed(f, ctx.answers) && !best.picks.some((p) => p.food.slug === f))
      .map((f) => ({ f, score: foodScore(ctx, slot, f) }))
      .sort((x, y) => x.score - y.score);
    for (const { f } of options) {
      // Por algo que se puede omitir no se compra otro producto, salvo que haga falta.
      if (!inBasket(ctx, f) && fitsGoal(ctx, best.picks, best.steps, goal)) break;
      const pick = { place, food: POOL_BY_SLUG.get(f)! };
      const picks = [...best.picks, pick].sort((x, y) => order(x) - order(y));
      const result = solve(picks, goal);
      if (result.steps[picks.indexOf(pick)] === 0) continue;
      // Lo que ya entró no lo puede sacar un lugar posterior.
      best = { picks: picks.map((p) => (p === pick ? { ...p, kept: true } : p)), ...result };
      break;
    }
  }
  return best;
}

const family = (dish: Dish) => dish.id.split('-')[0];

interface Choice {
  slot: MealSlot;
  part: ReturnType<typeof shares>[number];
  dish?: Dish;
  /** Productos que ya fueron la proteína de una comida anterior. */
  avoid: Set<string>;
}

/**
 * Los platillos de una comida en orden de preferencia, sin contar lo que falta.
 * Cada día tipo tiene los suyos, así no toca lo mismo dos días seguidos; entre
 * los que alcanzan la meta se turnan cada vez que el día tipo se renueva. Los que
 * llevan un favorito tienen dos turnos por vuelta.
 */
function rank(
  { answers, turn }: Kitchen,
  [first = [], ...rest]: Dish[][],
  repeats: (dish: Dish) => number,
  reaches: (dish: Dish) => boolean,
  main: (dish: Dish) => string | undefined,
): Dish[] {
  const { favorites, budget, method } = answers;
  const fixed = method === 'structured';
  const days = fixed ? 2 : VARIETY[budget].days;
  // Con menos platillos que días tipo, se van alternando.
  const few = first.length < days;
  const own = few ? first : first.filter((_, i) => i % days === turn.position);
  const good = own.filter((dish) => repeats(dish) === 0 && reaches(dish));
  const cheap = good.filter((dish) => (COST.get(main(dish) ?? '') ?? 1) === 1);
  const pool = budget === 'tight' && cheap.length > 0 ? cheap : good;
  const liked = pool.filter((d) => d.slots.some((s) => s.foods.some((f) => favorites.includes(f))));
  const turns = [...pool, ...liked];
  const today = (few ? (fixed ? turn.position : turn.day) : turn.round) % Math.max(1, turns.length);
  const others = [...good, ...own, ...first, ...rest.flat()]
    .map((dish) => ({ dish, times: repeats(dish) }))
    .sort((x, y) => x.times - y.times)
    .map(({ dish }) => dish);
  return [...new Set([...turns.slice(today), ...turns.slice(0, today), ...others])];
}

const chosen = new WeakMap<NutriAnswers, Map<string, Choice[]>>();

/**
 * El platillo de cada comida. Se elige como si no faltara ningún alimento: así
 * «No lo tengo» cambia ese alimento y no voltea el menú. Solo se descarta el
 * platillo que ya no se puede armar. Se juzga con la parte de cada comida, sin lo
 * que arrastra el día: un cambio en una no voltea los platillos de las demás.
 */
function choose(ctx: Kitchen): Choice[] {
  const { kcal, proteinG, carbsG, fatG } = ctx.target;
  const { position, round, day } = ctx.turn;
  const known = chosen.get(ctx.answers) ?? new Map<string, Choice[]>();
  chosen.set(ctx.answers, known);
  // Un día tipo se repite igual; solo con muy pocos platillos importa el día.
  const type = [kcal, proteinG, carbsG, fatG, position, round, ctx.basket === null].join('|');
  const saved = known.get(type) ?? known.get(`${type}|${day}`);
  if (saved) return saved;

  const slots = slotsFor(ctx.answers);
  const parts = shares(ctx.target, slots);
  const full = withEverything(ctx);
  const used = new Set<string>();
  const proteins = new Set<string>();
  const tuna = goodOf(TUNA);
  /** Lo que de verdad se sirve, con lo que falta: la comida y si ya hubo atún. */
  let lunchProtein: string | undefined;
  let tunaServed = false;
  let daily = false;
  const choices = slots.map((slot, i): Choice => {
    const goal = { ...parts[i], ...limits(ctx, slot.carbs, 1 / slots.length) };
    const avoid = new Set(proteins);
    const avoidNow = new Set(proteins);
    if (slot.id === 'cena' && lunchProtein) avoidNow.add(lunchProtein);
    if (tunaServed) avoidNow.add(tuna);
    const served = (dish: Dish) => mainProtein(pickFoods(ctx, slot.id, dish, avoidNow));
    const tried = new Map<Dish, { picks: Pick[]; fits: boolean; error: number }>();
    const attempt = (dish: Dish) => {
      const known = tried.get(dish);
      if (known) return known;
      const required = pickFoods(full, slot.id, dish, avoid);
      const { picks, steps, error } = solveMeal(full, slot.id, dish, required, goal);
      const result = { picks, fits: fitsGoal(full, picks, steps, goal), error };
      tried.set(dish, result);
      return result;
    };
    const main = (dish: Dish) => mainProtein(pickFoods(full, slot.id, dish, avoid));
    const repeats = (dish: Dish) =>
      (used.has(family(dish)) ? 2 : 0) + (avoid.has(main(dish) ?? '') ? 1 : 0);

    /** Atún fuera de su día o por segunda vez en el día. */
    const tooMuchTuna = (dish: Dish) =>
      served(dish) === tuna && (offToday(ctx, TUNA) || tunaServed);

    const { groups, possible } = dishesFor(ctx, slot.id);
    daily ||= (groups[0]?.length ?? 0) < VARIETY[ctx.answers.budget].days;
    const ranked = rank(full, groups, repeats, (dish) => attempt(dish).fits, main).filter((dish) =>
      possible.includes(dish),
    );
    const safe = ranked.filter((dish) => !tooMuchTuna(dish));
    const list = safe.length > 0 ? safe : ranked;
    // Si ninguno alcanza la meta, el que más se acerca.
    const dish =
      list.find((d) => attempt(d).fits) ??
      list.reduce<Dish | undefined>(
        (best, d) => (best && attempt(best).error <= attempt(d).error ? best : d),
        undefined,
      );
    if (dish) {
      used.add(family(dish));
      const protein = mainProtein(attempt(dish).picks);
      if (protein) proteins.add(protein);
      const now = served(dish);
      if (slot.id === 'comida') lunchProtein = now;
      tunaServed ||= now === tuna;
    }
    return { slot, part: parts[i], dish, avoid: avoidNow };
  });
  known.set(daily ? `${type}|${day}` : type, choices);
  return choices;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

const sum = (list: NutritionTarget[]): NutritionTarget =>
  list.reduce(
    (total, m) => ({
      kcal: round1(total.kcal + m.kcal),
      proteinG: round1(total.proteinG + m.proteinG),
      carbsG: round1(total.carbsG + m.carbsG),
      fatG: round1(total.fatG + m.fatG),
    }),
    { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
  );

function itemOf({ place, food }: Pick, steps: number, byHand: boolean): MenuItem {
  const v = VALUES.get(food.slug)!;
  const grams = Math.round(steps * food.step * food.unit.grams * 100) / 100;
  return {
    slug: food.slug,
    name: food.name,
    role: place.role,
    grams,
    measure: measureOf(food, grams, byHand),
    macros: {
      kcal: round1((v.kcal * grams) / 100),
      proteinG: round1((v.protein * grams) / 100),
      carbsG: round1((v.carbs * grams) / 100),
      fatG: round1((v.fat * grams) / 100),
    },
  };
}

/** Pone en el título el nombre del primer alimento de cada tipo. */
function titleOf(dish: Dish, foods: { role: FoodRole; slug: string; name: string }[]): string {
  const title = dish.title.replace(/\{(\w+)\}/g, (_, role: string) => {
    const food = foods.find((f) => f.role === role);
    return food ? titleName(food) : '';
  });
  return title.charAt(0).toUpperCase() + title.slice(1);
}

/**
 * La cocina de ese día. La canasta corta manda mientras el día cuadre con ella.
 * Se juzga sin los cambios de la persona: «No lo tengo» no voltea el menú.
 */
function kitchenOf(ctx: MenuContext): Kitchen {
  const turn = turnOf(ctx);
  const plain = { ...ctx, answers: nothingMissing(ctx.answers), overrides: undefined };
  const basket = basketOf(plain.answers, turn.born);
  const works = cook({ ...plain, turn, basket }).menu.gap === null;
  return { ...ctx, turn, basket: works ? basket : null };
}

export function buildDayMenu(ctx: MenuContext): DayMenu {
  const kitchen = kitchenOf(ctx);
  const day = cook(kitchen);
  return ctx.done ? settle(kitchen, day, ctx.done) : day.menu;
}

/** Una comida servida y de dónde sale cada cantidad. */
interface Served {
  slot: MealSlot;
  dish: Dish;
  picks: Pick[];
  steps: number[];
  meal: MenuMeal;
}

function plate(ctx: Kitchen, slot: MealSlot, dish: Dish, picks: Pick[], steps: number[]): Served {
  const byHand = ctx.answers.tracking === 'portions';
  const items = picks.flatMap((pick, i) => (steps[i] > 0 ? [itemOf(pick, steps[i], byHand)] : []));
  const meal: MenuMeal = {
    slot: slot.id,
    meal: slot.meal,
    label: slot.label,
    dishId: dish.id,
    title: titleOf(dish, items),
    items,
    macros: sum(items.map((item) => item.macros)),
  };
  const used = (_: unknown, i: number) => steps[i] > 0;
  return { slot, dish, picks: picks.filter(used), steps: steps.filter(used), meal };
}

/** Fibra (g) y sodio (mg) de lo servido. */
const minerals = (meals: MenuMeal[]) => {
  let fiber = 0;
  let sodium = 0;
  for (const item of meals.flatMap((m) => m.items)) {
    const v = VALUES.get(item.slug)!;
    fiber += (v.fiber * item.grams) / 100;
    sodium += (v.sodium * item.grams) / 100;
  }
  return { fiber, sodium };
};

/** El día completo; `totals` puede no salir de `meals` si una comida fue otra cosa. */
function dayOf(ctx: Kitchen, meals: MenuMeal[], totals: NutritionTarget): DayMenu {
  const { fiber, sodium } = minerals(meals);
  const kcal = Math.round(ctx.target.kcal - totals.kcal);
  const proteinG = Math.round(ctx.target.proteinG - totals.proteinG);
  return {
    meals,
    totals,
    fiberG: round1(fiber),
    sodiumMg: Math.round(sodium),
    gap: onTarget(totals, ctx.target) ? null : { proteinG, kcal },
  };
}

/** ¿Se puede quitar sin dejar el platillo sin proteína ni el título a medias? */
const spare = ({ dish, picks }: Served, pick: Pick) => {
  const { role } = pick.place;
  const another = picks.some((p) => p !== pick && p.place.role === role);
  return role !== 'protein' && (another || !dish.title.includes(`{${role}}`));
};

/**
 * En cetogénica, si hasta las porciones mínimas pasan del tope del día, sale lo
 * que se pueda omitir: primero la grasa con carbohidrato (aguacate, nueces) de la
 * comida que ya lleva otra. Lo que la persona puso a mano se queda.
 */
function underCap(ctx: Kitchen, served: Served[], goals: Goal[]): Served[] {
  const list = [...served];
  while (sum(list.map((s) => s.meal.macros)).carbsG > KETO_CAP_G) {
    const [out] = list
      .flatMap((s, i) => {
        const byHand = Object.values(ctx.overrides?.foods?.[s.slot.id] ?? {});
        return s.picks
          .filter((pick) => spare(s, pick) && !byHand.includes(pick.food.slug))
          .map((pick) => {
            const carbs = s.meal.items.find((item) => item.slug === pick.food.slug)!.macros.carbsG;
            const fats = s.picks.filter((p) => p.place.role === 'fat').length;
            return { i, pick, carbs, easy: pick.place.role === 'fat' && fats > 1 };
          });
      })
      .filter(({ carbs }) => carbs > 0)
      .sort((x, y) => Number(y.easy) - Number(x.easy) || y.carbs - x.carbs || y.i - x.i);
    if (!out) break;
    const { slot, dish, picks } = list[out.i];
    const left = picks.filter((p) => p !== out.pick);
    list[out.i] = plate(ctx, slot, dish, left, solve(left, goals[out.i]).steps);
  }
  return list;
}

function cook(ctx: Kitchen): { menu: DayMenu; served: Served[] } {
  let served: Served[] = [];
  const goals: Goal[] = [];
  // Lo que el día debería llevar hasta esta comida.
  const due = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  let carbShare = 0;
  const choices = choose(ctx);

  for (const [index, { slot, part, dish: planned, avoid }] of choices.entries()) {
    due.kcal += part.kcal;
    due.protein += part.protein;
    due.carbs += part.carbs;
    due.fat += part.fat;
    carbShare += slot.carbs;
    if (!planned) continue;

    const wanted = ctx.overrides?.dishes?.[slot.id];
    const fixed = wanted && dishesFor(ctx, slot.id).possible.find((d) => d.id === wanted);
    const dish = fixed || planned;
    const own = pickFoods(ctx, slot.id, dish, avoid);

    // La comida compensa lo que faltó o sobró antes, sin deformarse.
    const before = served.map((s) => s.meal);
    const eaten = sum(before.map((m) => m.macros));
    const { fiber, sodium } = minerals(before);
    const carry = (wanted: number, share: number) =>
      Math.min(share * 1.5, Math.max(share * 0.6, wanted));
    const limit = limits(ctx, carbShare, (index + 1) / choices.length);
    const goal: Goal = {
      kcal: carry(due.kcal - eaten.kcal, part.kcal),
      protein: carry(due.protein - eaten.proteinG, part.protein),
      carbs: carry(due.carbs - eaten.carbsG, part.carbs),
      fat: carry(due.fat - eaten.fatG, part.fat),
      // Lo que queda del tope se reparte entre las comidas que faltan.
      maxCarbs:
        ctx.answers.method === 'keto'
          ? ((KETO_MAX_CARBS_G - eaten.carbsG) * slot.carbs) / (1 - carbShare + slot.carbs)
          : Infinity,
      maxSodium: limit.maxSodium - sodium,
      maxFiber: limit.maxFiber - fiber,
      maxOil: limit.maxOil,
    };
    const base = solveMeal(ctx, slot.id, dish, own, goal);
    const picks = swapFoods(ctx, base.picks, ctx.overrides?.foods?.[slot.id] ?? {});
    const steps = picks.some((p, i) => p !== base.picks[i]) ? solve(picks, goal).steps : base.steps;
    served.push(plate(ctx, slot, dish, picks, steps));
    goals.push(goal);
  }
  if (ctx.answers.method === 'keto') served = underCap(ctx, served, goals);

  const meals = served.map((s) => s.meal);
  return { menu: dayOf(ctx, meals, sum(meals.map((m) => m.macros))), served };
}

/**
 * El día cuando una comida fue otra cosa: las que faltan son las mismas, servidas
 * en otra cantidad. Así no hay nada que comprar ni se pierde lo ya cocinado.
 */
function settle(ctx: Kitchen, { menu, served }: ReturnType<typeof cook>, { ate, logged, asPlanned = [] }: Done): DayMenu {
  const last = served.findLastIndex(({ slot }) => ate[slot.id]);
  if (last < 0) return menu;
  const waiting = served.filter(({ slot }, i) => i > last && !logged[slot.id] && !asPlanned.includes(slot.id));
  const past = served.filter((s) => !waiting.includes(s));
  const eaten = sum(past.map(({ slot, meal }) => ate[slot.id] ?? logged[slot.id] ?? meal.macros));
  const totalOf = (list: Served[]) => sum([eaten, ...list.map((s) => s.meal.macros)]);
  const far = (list: Served[]) => distance(totalOf(list), ctx.target);
  const enough = (list: Served[]) => enoughProtein(totalOf(list), ctx.target);
  const still = ctx.answers.gentle || onTarget(totalOf(waiting), ctx.target);
  // Se prueba soltando la proteína, sin tocarla y con más: que recortar no la deje corta.
  // Si moverlas no acerca el día a su meta, o le quita proteína, se quedan como estaban.
  const floor = Math.min(totalOf(waiting).proteinG * 0.95, ctx.target.proteinG * PROTEIN_FLOOR);
  const tries = (still ? [] : [LEAST, 1, 1.2])
    .map((leastProtein) => serveAgain(ctx, waiting, eaten, leastProtein))
    .filter((list) => far(list) < far(waiting) && totalOf(list).proteinG >= floor);
  const again = tries.find(enough) ?? tries.sort((a, b) => far(a) - far(b))[0] ?? waiting;
  const meals = served.map((s) => (again[waiting.indexOf(s)] ?? s).meal);
  return {
    ...dayOf(ctx, meals, totalOf(again)),
    rest: waiting.map(({ slot, meal }, i) => ({
      slot: slot.id,
      before: meal.macros,
      changed: again[i].meal !== meal,
    })),
  };
}

/** De qué depende cada alimento al servir más o menos; la verdura se queda igual. */
const DRIVES: Record<FoodRole, keyof NutritionTarget | null> = {
  protein: 'proteinG',
  carb: 'carbsG',
  fruit: 'carbsG',
  fat: 'fatG',
  extra: null,
  vegetable: null,
};

/** Todas cambian en la misma proporción; lo que una no alcance a mover, lo toma la que sigue. */
function serveAgain(ctx: Kitchen, waiting: Served[], eaten: NutritionTarget, leastProtein: number): Served[] {
  const { target } = ctx;
  const scale = scaleFor(
    {
      kcal: target.kcal - eaten.kcal,
      proteinG: target.proteinG - eaten.proteinG,
      carbsG: target.carbsG - eaten.carbsG,
      fatG: target.fatG - eaten.fatG,
    },
    sum(waiting.map((s) => s.meal.macros)),
    leastProtein,
  );
  let kcal = 0;
  let protein = 0;
  return waiting.map((served) => {
    const { slot, dish, picks, steps, meal } = served;
    const m = meal.macros;
    const own = limits(ctx, slot.carbs, 1 / ctx.answers.meals);
    const { fiber, sodium } = minerals([meal]);
    kcal += m.kcal * scale.kcal;
    protein += m.proteinG * scale.proteinG;
    const goal: Goal = {
      kcal: clamp(kcal, m.kcal * LEAST, m.kcal * MOST),
      protein: clamp(protein, m.proteinG * Math.min(1, scale.proteinG), m.proteinG * MOST),
      carbs: m.carbsG * scale.carbsG,
      fat: m.fatG * scale.fatG,
      // Lo que el menú ya permitía no estorba ahora.
      maxCarbs: Math.max(own.maxCarbs, m.carbsG),
      maxSodium: Math.max(own.maxSodium, sodium),
      maxFiber: Math.max(own.maxFiber, fiber),
      maxOil: own.maxOil,
    };
    // Cada alimento solo se mueve hacia donde va lo que aporta: menos es menos de todo.
    const items = picks.map(({ place, food }, i) => {
      const drive = DRIVES[place.role];
      const by = drive ? scale[drive] : 1;
      const [min, max] = [Math.round(food.min / food.step), Math.round(food.max / food.step)];
      return {
        min: by < 1 ? min : steps[i],
        max: by > 1 ? Math.max(max, steps[i]) : steps[i],
        normal: clamp(steps[i] * by, min, Math.max(max, steps[i])),
      };
    });
    const only: Limits = { kcal: [m.kcal * LEAST, m.kcal * MOST], items };
    const next = plate(ctx, slot, dish, picks, solve(picks, goal, only).steps);
    const same = Math.abs(next.meal.macros.kcal - m.kcal) < m.kcal * 0.05
      && Math.abs(next.meal.macros.proteinG - m.proteinG) < m.proteinG * 0.1;
    // Por un pellizco no vale la pena cambiarla.
    const chosen = same ? served : next;
    kcal -= chosen.meal.macros.kcal;
    protein -= chosen.meal.macros.proteinG;
    return chosen;
  });
}

/** Otros platillos para esa comida, el actual fuera; los mejores primero. */
export function dishOptions(
  ctx: MenuContext,
  slot: SlotId,
  limit = 6,
): { id: string; title: string }[] {
  const kitchen = kitchenOf(ctx);
  const current = buildDayMenu(ctx).meals.find((m) => m.slot === slot);
  const choice = choose(kitchen).find((c) => c.slot.id === slot);
  if (!current || !choice) return [];
  const goal = { ...choice.part, ...limits(ctx, choice.slot.carbs, 1 / ctx.answers.meals) };
  const { groups, possible } = dishesFor(kitchen, slot);
  const { avoid } = choice;
  return groups
    .flat()
    .filter((dish) => dish.id !== current.dishId && possible.includes(dish))
    .map((dish) => {
      const result = solveMeal(kitchen, slot, dish, pickFoods(kitchen, slot, dish, avoid), goal);
      return { dish, picks: result.picks, good: fitsGoal(kitchen, result.picks, result.steps, goal) };
    })
    // Primero los que alcanzan la meta; el orden entre ellos es el de preferencia.
    .sort((x, y) => Number(y.good) - Number(x.good))
    .slice(0, limit)
    .map(({ dish, picks }) => ({
      id: dish.id,
      title: titleOf(
        dish,
        picks.map((p) => ({ role: p.place.role, slug: p.food.slug, name: p.food.name })),
      ),
    }));
}

/** Con qué cambiar un alimento en esa comida (mismo lugar del platillo). */
export function foodOptions(ctx: MenuContext, slot: SlotId, slug: string): PoolFood[] {
  const kitchen = kitchenOf(ctx);
  const meal = cook(kitchen).menu.meals.find((m) => m.slot === slot);
  const dish = DISHES.find((d) => d.id === meal?.dishId);
  const role = meal?.items.find((i) => i.slug === slug)?.role;
  const place = dish?.slots.find((s) => s.role === role && s.foods.includes(slug));
  if (!meal || !place) return [];
  return place.foods
    .filter((f) => allowed(f, ctx.answers) && !meal.items.some((i) => i.slug === f))
    .map((f) => ({ f, score: foodScore(kitchen, slot, f) }))
    .sort((x, y) => x.score - y.score)
    .map(({ f }) => POOL_BY_SLUG.get(f)!);
}

const FRACTIONS: Record<number, string> = { 1: '1/4', 2: '1/2', 3: '3/4' };

/** «180 g», «1/2 taza», «3 tortillas»; con la mano, «2 palmas» en vez de gramos. */
export function measureOf(food: PoolFood, grams: number, byHand = false): string {
  if (food.unit.one === 'g' && !byHand) return `${Math.round(grams)} g`;
  const unit = byHand ? handUnit(food) : food.unit;
  // Con la mano, de media en media: más fino no se distingue.
  const quarters =
    unit === food.unit
      ? Math.round((grams / unit.grams) * 4)
      : Math.max(2, Math.round((grams / unit.grams) * 2) * 2);
  const amount = [Math.floor(quarters / 4) || '', FRACTIONS[quarters % 4] ?? '']
    .filter(Boolean)
    .join(' ');
  return `${amount || 0} ${quarters <= 4 ? unit.one : unit.many}`;
}
