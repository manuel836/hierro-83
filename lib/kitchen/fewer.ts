/**
 * Cocinar menos cosas: lo que sale en una sola comida se cambia por algo que ya se va a cocer, si
 * cabe en ese platillo y el día sigue cuadrando. Puro.
 */
import { buildDayMenu, foodOptions, type MenuContext } from '../nutriplan/menu';
import { addSwap } from '../nutriplan/menu-day';
import type { DayMenu, SlotId } from '../nutriplan/types';
import { COOKS } from './cook';
import { planKitchen } from './plan';
import type { Gear, Kitchen } from './types';

export interface Swap {
  date: string;
  slot: SlotId;
  label: string;
  from: string;
  to: string;
  fromName: string;
  toName: string;
}

export interface Fewer {
  swaps: Swap[];
  /** Los siete días, ya con los cambios. */
  contexts: MenuContext[];
  kitchen: Kitchen;
}

/** Un cambio vale la pena si ahorra al menos esto. */
const WORTH_MINUTES = 3;

const cost = ({ minutes }: Kitchen) => minutes.hands + minutes.total;

/** En cuántas comidas sale cada cosa que se cuece. */
function usesOf(menus: readonly DayMenu[]): Map<string, { day: number; slot: SlotId; label: string }[]> {
  const uses = new Map<string, { day: number; slot: SlotId; label: string }[]>();
  menus.forEach(({ meals }, day) => {
    for (const { slot, label, items } of meals) {
      for (const { slug } of items) {
        if (COOKS[slug]) uses.set(slug, [...(uses.get(slug) ?? []), { day, slot, label }]);
      }
    }
  });
  return uses;
}

/** null si no hay nada que valga la pena cambiar. */
export function cookFewer(contexts: readonly MenuContext[], gear: Gear): Fewer | null {
  const day = contexts[0].date;
  const byHand = contexts[0].answers.tracking === 'portions';
  let now = contexts.map((ctx) => ({ ctx, menu: buildDayMenu(ctx) }));
  let kitchen = planKitchen(now.map(({ menu }) => menu), day, gear, byHand);
  const swaps: Swap[] = [];

  for (;;) {
    const uses = usesOf(now.map(({ menu }) => menu));
    let best: { swap: Swap; now: typeof now; kitchen: Kitchen } | null = null;
    for (const [from, where] of uses) {
      // Cambiar una de varias no quita nada que cocer.
      if (where.length > 1) continue;
      const [{ day: index, slot, label }] = where;
      const { ctx } = now[index];
      for (const option of foodOptions(ctx, slot, from)) {
        // Por algo que ya se va a cocer; si no, solo se cambia un trabajo por otro.
        if (!uses.has(option.slug)) continue;
        const { foods } = addSwap({ foods: ctx.overrides?.foods }, slot, from, option.slug);
        const next = { ...ctx, overrides: { ...ctx.overrides, foods } };
        const menu = buildDayMenu(next);
        // El día tiene que seguir cuadrando, y no traer algo nuevo que cocer.
        if (menu.gap && !now[index].menu.gap) continue;
        const after = now.map((one, i) => (i === index ? { ctx: next, menu } : one));
        const then = planKitchen(after.map((one) => one.menu), day, gear, byHand);
        if (then.steps.length + (then.midweek?.steps.length ?? 0) >= kitchen.steps.length + (kitchen.midweek?.steps.length ?? 0)) continue;
        if (cost(then) > cost(kitchen) - WORTH_MINUTES || (best && cost(then) >= cost(best.kitchen))) continue;
        const fromName = now[index].menu.meals.find((meal) => meal.slot === slot)!.items.find((item) => item.slug === from)!.name;
        best = { swap: { date: ctx.date, slot, label, from, to: option.slug, fromName, toName: option.name }, now: after, kitchen: then };
      }
    }
    if (!best) break;
    swaps.push(best.swap);
    ({ now, kitchen } = best);
  }
  return swaps.length ? { swaps, contexts: now.map(({ ctx }) => ctx), kitchen } : null;
}
