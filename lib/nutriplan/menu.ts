/**
 * Menú de un día: qué platillo va en cada comida, con qué alimentos y cuánto
 * de cada uno. Puro y determinista: el mismo contexto da el mismo menú.
 */
import type { NutritionTarget } from '../foods/store';
import { DISHES, type Dish, type DishSlot, type MealKind } from './dishes';
import { slotsFor } from './plan';
import { fits, handUnit, POOL_BY_SLUG, titleName } from './pool';
import type {
  DayMenu,
  FoodRole,
  MealSlot,
  MenuItem,
  MenuMeal,
  MenuOverrides,
  NutriAnswers,
  PoolFood,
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
}

/** Carbohidrato del día en cetogénica; el tope es 50 g y se apunta abajo. */
const KETO_MAX_CARBS_G = 40;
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

/** Número de día. Con menú fijo solo hay dos, según el día de la semana. */
function dayOf({ answers, date }: MenuContext): number {
  const day = Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
  return answers.method === 'structured' ? new Date(day * 86_400_000).getUTCDay() % 2 : day;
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

/** Menor es mejor. Cada alimento tiene su número: quitar uno no baraja el resto. */
function foodScore(ctx: MenuContext, slot: SlotId, slug: string): number {
  const { favorites, budget, method } = ctx.answers;
  const food = POOL_BY_SLUG.get(slug)!;
  // Los embutidos, solo de vez en cuando.
  const processed = food.group === 'carnes' && food.salty ? 0.4 : 0;
  const price = budget === 'tight' ? { 1: 0, 2: 0.3, 3: 1 }[food.cost] : 0;
  // En cetogénica, por cada 5 g de carbohidrato de su porción mínima pierde un turno.
  const carbs =
    method === 'keto' ? (VALUES.get(slug)!.carbs * food.min * food.unit.grams) / 500 : 0;
  return (
    hash(`${dayOf(ctx)}|${slot}|${slug}`) +
    price +
    carbs +
    processed +
    soyPenalty(ctx.answers, [slug]) -
    (favorites.includes(slug) ? 0.6 : 0)
  );
}

/**
 * Los platillos por turnos, no al azar: así no toca lo mismo dos días seguidos
 * mientras haya otro. Primero los de la forma de comer elegida; los que llevan
 * un alimento favorito tienen dos turnos por vuelta.
 */
function inTurn(ctx: MenuContext, slot: SlotId, dishes: Dish[]): Dish[] {
  const { method, favorites } = ctx.answers;
  const onlySoy = (dish: Dish) =>
    dish.slots.some((s) => !s.optional && soyPenalty(ctx.answers, s.foods) === 1);
  // Con la flexible va todo, menos los pensados solo para pocos carbohidratos.
  const lowCarb = (dish: Dish) => dish.suits.every((m) => m === 'keto' || m === 'low-carb');
  const suits = (dish: Dish) =>
    method === 'flexible' ? !lowCarb(dish) : dish.suits.includes(method);
  const usual = dishes.filter((dish) => !onlySoy(dish));
  const own = usual.filter(suits);
  // Con menos de tres suyos se aburre: rotan con los demás.
  const groups =
    own.length >= 3 ? [own, usual.filter((dish) => !suits(dish))] : [[...own, ...usual]];

  return [...groups, dishes.filter(onlySoy)].flatMap((group) => {
    const order = [...group].sort((x, y) => hash(`${slot}|${x.id}`) - hash(`${slot}|${y.id}`));
    const liked = order.filter((d) => d.slots.some((s) => s.foods.some((f) => favorites.includes(f))));
    const turns = [...order, ...liked];
    if (!turns.length) return [];
    const today = dayOf(ctx) % turns.length;
    // Si el de hoy no alcanza la meta, sigue uno lejano: ni el de ayer ni el de mañana.
    const next = (today + Math.floor(turns.length / 2)) % turns.length;
    return [...new Set([turns[today], ...turns.slice(next), ...turns.slice(0, next)])];
  });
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

/** Como si no faltara ningún alimento. */
const withEverything = (ctx: MenuContext): MenuContext => ({
  ...ctx,
  answers: { ...ctx.answers, excluded: [], unavailable: [] },
});

/** Platillos que se pueden preparar en esa comida, los preferidos primero. */
function dishesFor(ctx: MenuContext, slot: SlotId): Dish[] {
  const makeable = ({ answers: a }: MenuContext) =>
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
  // Los turnos cuentan también lo que hoy no hay: quitar un alimento no los mueve.
  const all = makeable(withEverything(ctx)).filter((dish) => PREP[dish.prep] <= level);
  return inTurn(ctx, slot, all).filter((dish) => possible.includes(dish));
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
 * solveMeal). `avoid` es la proteína que conviene no repetir.
 */
function pickFoods(ctx: MenuContext, slot: SlotId, dish: Dish, avoid?: string): Pick[] {
  const picks: Pick[] = [];
  for (const place of dish.slots.filter((s) => !s.optional)) {
    let options = place.foods.filter(
      (f) => allowed(f, ctx.answers) && !picks.some((p) => p.food.slug === f),
    );
    const isMainProtein = place.role === 'protein' && !picks.some((p) => p.place.role === 'protein');
    if (isMainProtein && options.some((f) => f !== avoid)) {
      options = options.filter((f) => f !== avoid);
    }
    if (options.length === 0) continue;
    const scored = options.map((f) => ({ f, score: foodScore(ctx, slot, f) }));
    const best = scored.reduce((x, y) => (y.score < x.score ? y : x));
    picks.push({ place, food: POOL_BY_SLUG.get(best.f)! });
  }
  return picks;
}

const mainProtein = (picks: Pick[]) => picks.find((p) => p.place.role === 'protein')?.food.slug;

/** Aplica los cambios de alimento de esa comida, si caben en el mismo lugar. */
function swapFoods(ctx: MenuContext, picks: Pick[], swaps: Record<string, string>): Pick[] {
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

/** Cuántos pasos de cada alimento acercan más la comida a su meta. */
function solve(picks: Pick[], goal: Goal): { steps: number[]; error: number } {
  // Ocho tortillas son normales en una comida de 1,000 kcal, no en una de 500.
  const room = Math.min(1, Math.max(0.5, goal.kcal / BIG_MEAL_KCAL));
  const maxOil = room < 1 ? goal.maxOil : goal.maxOil + 2;
  const items = picks.map(({ place, food, kept }) => {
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
    return (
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

/** Cerca de su parte: con 6 % por comida, el día casi siempre queda dentro del 7 %. */
const fitsGoal = (picks: Pick[], steps: number[], goal: Goal) => {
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
    protein >= goal.protein * 0.9 &&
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
function solveMeal(ctx: MenuContext, slot: SlotId, dish: Dish, required: Pick[], goal: Goal) {
  const order = (p: Pick) => dish.slots.indexOf(p.place);
  let best = { picks: required, ...solve(required, goal) };
  for (const place of dish.slots.filter((s) => s.optional)) {
    const options = place.foods
      .filter((f) => allowed(f, ctx.answers) && !best.picks.some((p) => p.food.slug === f))
      .map((f) => ({ f, score: foodScore(ctx, slot, f) }))
      .sort((x, y) => x.score - y.score);
    for (const { f } of options) {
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

/**
 * El primer platillo, por preferencia, que alcanza su meta; si ninguno, el que
 * más se acerca. Se juzga con la parte de la comida, sin lo que arrastra el
 * día: así un cambio en una comida no voltea los platillos de las demás.
 */
function chooseDish(
  ctx: MenuContext,
  slot: SlotId,
  dishes: Dish[],
  goal: Goal,
  avoid?: string,
): { dish: Dish; picks: Pick[] } | null {
  let closest: { dish: Dish; picks: Pick[]; error: number } | null = null;
  for (const dish of dishes) {
    const required = pickFoods(ctx, slot, dish, avoid);
    const { picks, steps, error } = solveMeal(ctx, slot, dish, required, goal);
    if (fitsGoal(picks, steps, goal)) return { dish, picks };
    if (!closest || error < closest.error) closest = { dish, picks, error };
  }
  return closest;
}

const family = (dish: Dish) => dish.id.split('-')[0];

/**
 * El platillo de cada comida. Se elige como si no faltara ningún alimento: así
 * «No lo tengo» cambia ese alimento y no voltea el menú. Solo se descarta el
 * platillo que ya no se puede armar.
 */
function choose(ctx: MenuContext) {
  const slots = slotsFor(ctx.answers);
  const parts = shares(ctx.target, slots);
  const full = withEverything(ctx);
  const used = new Set<string>();
  let lunchProtein: string | undefined;
  return slots.map((slot, i) => {
    const goal = { ...parts[i], ...limits(ctx, slot.carbs, 1 / slots.length) };
    const avoid = slot.id === 'cena' ? lunchProtein : undefined;
    // Al final, los que repiten familia o, en la cena, la proteína de la comida.
    const repeats = (dish: Dish) =>
      (used.has(family(dish)) ? 2 : 0) +
      (avoid && mainProtein(pickFoods(full, slot.id, dish, avoid)) === avoid ? 1 : 0);
    const list = dishesFor(ctx, slot.id)
      .map((dish) => ({ dish, times: repeats(dish) }))
      .sort((x, y) => x.times - y.times)
      .map(({ dish }) => dish);
    const chosen = chooseDish(full, slot.id, list, goal, avoid);
    if (chosen) used.add(family(chosen.dish));
    if (chosen && slot.id === 'comida') lunchProtein = mainProtein(chosen.picks);
    return { slot, part: parts[i], dish: chosen?.dish };
  });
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

export function buildDayMenu(ctx: MenuContext): DayMenu {
  const meals: MenuMeal[] = [];
  let fiber = 0;
  let sodium = 0;
  // Lo que el día debería llevar hasta esta comida.
  const due = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  let carbShare = 0;
  const choices = choose(ctx);
  let lunchProtein: string | undefined;

  for (const [index, { slot, part, dish: chosen }] of choices.entries()) {
    due.kcal += part.kcal;
    due.protein += part.protein;
    due.carbs += part.carbs;
    due.fat += part.fat;
    carbShare += slot.carbs;
    if (!chosen) continue;

    const fixed = dishesFor(ctx, slot.id).find((d) => d.id === ctx.overrides?.dishes?.[slot.id]);
    const dish = fixed ?? chosen;
    const own = pickFoods(ctx, slot.id, dish, slot.id === 'cena' ? lunchProtein : undefined);
    if (slot.id === 'comida') lunchProtein = mainProtein(own);

    // La comida compensa lo que faltó o sobró antes, sin deformarse.
    const eaten = sum(meals.map((m) => m.macros));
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

    const byHand = ctx.answers.tracking === 'portions';
    const items = picks.flatMap((pick, i) =>
      steps[i] > 0 ? [itemOf(pick, steps[i], byHand)] : [],
    );
    for (const item of items) {
      const v = VALUES.get(item.slug)!;
      fiber += (v.fiber * item.grams) / 100;
      sodium += (v.sodium * item.grams) / 100;
    }
    meals.push({
      slot: slot.id,
      meal: slot.meal,
      label: slot.label,
      dishId: dish.id,
      title: titleOf(dish, items),
      items,
      macros: sum(items.map((item) => item.macros)),
    });
  }

  const totals = sum(meals.map((m) => m.macros));
  const kcal = Math.round(ctx.target.kcal - totals.kcal);
  const proteinG = Math.round(ctx.target.proteinG - totals.proteinG);
  const onTarget =
    Math.abs(ctx.target.kcal - totals.kcal) <= ctx.target.kcal * 0.07 &&
    totals.proteinG >= ctx.target.proteinG * 0.9;
  return {
    meals,
    totals,
    fiberG: round1(fiber),
    sodiumMg: Math.round(sodium),
    gap: onTarget ? null : { proteinG, kcal },
  };
}

/** Otros platillos para esa comida, el actual fuera; los mejores primero. */
export function dishOptions(
  ctx: MenuContext,
  slot: SlotId,
  limit = 6,
): { id: string; title: string }[] {
  const current = buildDayMenu(ctx).meals.find((m) => m.slot === slot);
  const choice = choose(ctx).find((c) => c.slot.id === slot);
  if (!current || !choice) return [];
  const goal = { ...choice.part, ...limits(ctx, choice.slot.carbs, 1 / ctx.answers.meals) };
  const lunch = buildDayMenu(ctx).meals.find((m) => m.slot === 'comida');
  const avoid = slot === 'cena' ? lunch?.items.find((i) => i.role === 'protein')?.slug : undefined;
  return dishesFor(ctx, slot)
    .filter((dish) => dish.id !== current.dishId)
    .map((dish) => {
      const result = solveMeal(ctx, slot, dish, pickFoods(ctx, slot, dish, avoid), goal);
      return { dish, picks: result.picks, good: fitsGoal(result.picks, result.steps, goal) };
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
  const meal = buildDayMenu(ctx).meals.find((m) => m.slot === slot);
  const dish = DISHES.find((d) => d.id === meal?.dishId);
  const role = meal?.items.find((i) => i.slug === slug)?.role;
  const place = dish?.slots.find((s) => s.role === role && s.foods.includes(slug));
  if (!meal || !place) return [];
  return place.foods
    .filter((f) => allowed(f, ctx.answers) && !meal.items.some((i) => i.slug === f))
    .map((f) => ({ f, score: foodScore(ctx, slot, f) }))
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
