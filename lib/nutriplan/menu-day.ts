/**
 * Lo que la persona cambia del menú de un día y cómo se guarda en el teléfono.
 * Puro: el almacenamiento y los ids se reciben de fuera.
 */
import type { AppliesTo } from '../validation/food';
import type { Meal } from '../validation/nutrition';
import { num } from '../format';
import { addDays } from '../stats/calendar';
import type { Ate } from './ate';
import type {
  DayMenu,
  MenuMeal,
  MenuOverrides,
  NutriAnswers,
  SlotId,
  Tracking,
} from './types';
import type { NutritionTarget } from '../foods/store';

const PREFIX = 'hierro83-menu-';
const KEEP_DAYS = 14;

export interface DayState extends MenuOverrides {
  dayType?: AppliesTo;
  /** Platillos ya vistos con «Otra opción». */
  seen?: Partial<Record<SlotId, string[]>>;
  /** Lo registrado, tal como se mandó al diario. */
  logged?: Partial<Record<SlotId, MenuMeal>>;
  /** Las que fueron otra cosa. */
  ate?: Partial<Record<SlotId, Ate>>;
  /** Las que ya habían pasado sin registrarse cuando lo dijo. */
  asPlanned?: SlotId[];
  /** Id de cada envío, para que reintentar no duplique. */
  requests?: Partial<Record<SlotId, { key: string; id: string; meal: Meal }>>;
}

export type DayStorage = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>;

export function loadDay(storage: DayStorage | null, date: string): DayState {
  try {
    const saved: unknown = JSON.parse(storage?.getItem(PREFIX + date) ?? 'null');
    return saved && typeof saved === 'object' ? (saved as DayState) : {};
  } catch {
    return {};
  }
}

export function saveDay(storage: DayStorage | null, date: string, state: DayState): void {
  try {
    storage?.setItem(PREFIX + date, JSON.stringify(state));
  } catch {
    // Sin espacio o bloqueado: los cambios duran mientras la pantalla siga abierta.
  }
}

/** Borra los días de hace más de dos semanas. */
export function pruneDays(storage: DayStorage | null, today: string): void {
  try {
    if (!storage) return;
    const oldest = PREFIX + addDays(today, -KEEP_DAYS);
    const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i));
    for (const key of keys) {
      if (key?.startsWith(PREFIX) && key < oldest) storage.removeItem(key);
    }
  } catch {
    // Se intentará otro día.
  }
}

/** El mismo contenido conserva su id; si cambió, estrena uno. */
export function requestFor(
  state: DayState,
  slot: SlotId,
  meal: Meal,
  items: { slug: string; grams: number }[],
  newId: () => string,
): { id: string; state: DayState } {
  const key = `${meal}|${items.map((i) => `${i.slug}:${i.grams}`).join(',')}`;
  const saved = state.requests?.[slot];
  if (saved?.key === key) return { id: saved.id, state };
  const id = newId();
  return { id, state: { ...state, requests: { ...state.requests, [slot]: { key, id, meal } } } };
}

/**
 * Si en el diario ya no queda nada de esa comida, se olvida que se registró.
 * También su id: con el anterior, el servidor ignoraría el nuevo envío.
 */
export function forgetDeleted(state: DayState, inDiary: ReadonlySet<Meal>): DayState {
  const requests = { ...state.requests };
  const logged = { ...state.logged };
  let changed = false;
  for (const [slot, request] of Object.entries(requests) as [SlotId, { meal: Meal }][]) {
    if (inDiary.has(request.meal)) continue;
    delete requests[slot];
    delete logged[slot];
    changed = true;
  }
  return changed ? { ...state, requests, logged } : state;
}

/** El siguiente platillo sin ver; visto todo, vuelve a empezar. */
export function nextDish(
  options: string[],
  seen: string[],
  current: string,
): { id: string; seen: string[] } | null {
  if (options.length === 0) return null;
  const unseen = options.find((id) => !seen.includes(id));
  const id = unseen ?? options[0];
  // Vuelta nueva: solo cuenta el que se muestra.
  if (!unseen) return { id, seen: [id] };
  return { id, seen: [...seen.filter((d) => d !== current), current, id] };
}

/** Otro platillo: los cambios de alimento eran del anterior. */
export function changeDish(state: DayState, slot: SlotId, id: string, seen: string[]): DayState {
  const foods = { ...state.foods };
  delete foods[slot];
  return {
    ...state,
    foods,
    dishes: { ...state.dishes, [slot]: id },
    seen: { ...state.seen, [slot]: seen },
  };
}

/** El cambio se anota sobre el alimento que puso el menú, no sobre el anterior cambio. */
export function addSwap(state: DayState, slot: SlotId, from: string, to: string): DayState {
  const swaps = { ...state.foods?.[slot] };
  const original = Object.keys(swaps).find((key) => swaps[key] === from) ?? from;
  if (original === to) delete swaps[original];
  else swaps[original] = to;
  return { ...state, foods: { ...state.foods, [slot]: swaps } };
}

export type FoodList = 'unavailable' | 'excluded' | 'favorites';

/** Lo mismo que hace la base al marcar un alimento, para verlo en el acto. */
export function markFood(
  answers: NutriAnswers,
  slug: string,
  list: FoodList,
  on: boolean,
): NutriAnswers {
  const without = (values: string[]) => values.filter((v) => v !== slug);
  const next = { ...answers, [list]: without(answers[list]) };
  if (!on) return next;
  next[list] = [...next[list], slug];
  if (list === 'favorites') {
    next.excluded = without(next.excluded);
    next.unavailable = without(next.unavailable);
  } else {
    next.favorites = without(next.favorites);
  }
  return next;
}

/** Cuánto le falta o le sobra al menú; por porciones, sin cifras. */
export function gapText(
  gap: NonNullable<DayMenu['gap']>,
  target: NutritionTarget,
  tracking: Tracking,
): string {
  const protein = gap.proteinG > target.proteinG * 0.1;
  const kcal = Math.abs(gap.kcal) > target.kcal * 0.07;
  const intro = 'Con los alimentos que dejaste, el menú de hoy';
  if (tracking === 'portions') {
    return `${intro} ${protein || gap.kcal > 0 ? 'se queda corto' : 'se pasa'}.`;
  }
  const missing = [
    protein ? `${num(gap.proteinG, 0)} g de proteína` : '',
    kcal && gap.kcal > 0 ? `${num(gap.kcal, 0)} kcal` : '',
  ].filter(Boolean);
  const parts = [
    missing.length ? `te faltan ${missing.join(' y ')}` : '',
    kcal && gap.kcal < 0 ? `se pasa por ${num(-gap.kcal, 0)} kcal` : '',
  ].filter(Boolean);
  return `${intro} no cuadra: ${parts.join(' y ') || 'queda un poco fuera de tu meta'}.`;
}
