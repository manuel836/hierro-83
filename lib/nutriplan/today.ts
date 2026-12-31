/**
 * El menú de un día visto desde el diario: qué comidas faltan por registrar y cómo se anota
 * una. Lee y guarda lo mismo que la pantalla del menú. El teléfono y la red se reciben de fuera.
 */
import { isCooked, loadKitchen } from '../kitchen/phone';
import { menuKey, stableId } from '../nutrition/stable-id';
import type { AppliesTo } from '../validation/food';
import { doneOf, followDiary, logsOf, registeredIds, type DayLog } from './ate';
import { buildDayMenu } from './menu';
import { forgetDeleted, loadDay, requestFor, saveDay, type DayState, type DayStorage } from './menu-day';
import { slotsFor } from './plan';
import type { NutriPlanView } from './store';
import type { MenuMeal } from './types';

/**
 * `missing`: falta un alimento en la biblioteca. `noted`: esa comida ya tiene algo en el diario.
 * `failed`: no quedó. `unsure`: se mandó y no se pudo comprobar.
 */
export type Registered = 'saved' | 'missing' | 'noted' | 'failed' | 'unsure';

/** Lo borrado del diario se olvida también aquí: con su id, anotarlo otra vez no haría nada. */
const known = (storage: DayStorage | null, date: string, logs: DayLog[]): DayState =>
  forgetDeleted(loadDay(storage, date), new Set(logs.map((log) => log.meal)));

/**
 * Las comidas del menú de ese día, con sus cambios, sin las que ya tienen algo en el diario ni las
 * que fueron otra cosa. `logs`: el diario recién leído. `suggested`: el tipo de día que dice. No guarda nada.
 */
export async function pendingMeals(
  plan: NutriPlanView | null,
  date: string,
  storage: DayStorage | null,
  logs: DayLog[],
  { today, suggested }: { today: string; suggested: AppliesTo },
): Promise<MenuMeal[]> {
  if (!plan || plan.answers.noMenu) return [];
  const slots = slotsFor(plan.answers);
  const state = followDiary(known(storage, date, logs), slots, logs);
  const { dishes, foods, ate, logged } = state;
  // Con la comida ya hecha, el menú no cambia porque ese día entrene.
  const dayType = state.dayType ?? (isCooked(loadKitchen(storage, today), date) ? 'default' : suggested);
  const menu = buildDayMenu({
    answers: plan.answers,
    target: plan.targets[dayType],
    date,
    overrides: { dishes, foods },
    done: date < today ? undefined : doneOf(state),
  });
  const fromMenu = await registeredIds(state);
  return menu.meals.filter(({ slot }) => {
    const own = slots.find((one) => one.id === slot)!;
    return !logged?.[slot] && !ate?.[slot] && logsOf(own, slots, logs, ate, fromMenu).length === 0;
  });
}

/** El id de lo que se mandó y no se confirmó: sin espacio en el teléfono, reintentar tampoco lo duplica. */
const tries = new Map<string, string>();

interface Diary {
  /** El diario de ese día en el servidor; null si no se pudo leer. */
  read: () => Promise<DayLog[] | null>;
  post: (url: string, init: RequestInit) => Promise<Response>;
}

/** Anota una comida del menú con sus gramos, igual que «Registrar» en el menú, y comprueba en el diario si quedó. */
export async function registerPlanned(
  plan: Pick<NutriPlanView, 'answers'>,
  date: string,
  meal: MenuMeal,
  storage: DayStorage | null,
  { read, post }: Diary,
): Promise<Registered> {
  const logs = await read();
  if (!logs) return 'failed';
  const items = meal.items.map(({ slug, grams }) => ({ slug, grams }));
  const tryKey = `${date}|${meal.slot}|${JSON.stringify(items)}`;
  const state = known(storage, date, logs);
  const next = requestFor(state, meal.slot, meal.meal, items, () => tries.get(tryKey) ?? crypto.randomUUID());
  const mine = await Promise.all(items.map(({ slug }, i) => stableId(next.id, menuKey(i, slug))));
  const inDiary = (now: DayLog[]) => mine.every((id) => now.some((log) => log.clientId === id));
  const saved = (): Registered => {
    tries.delete(tryKey);
    const now = loadDay(storage, date);
    saveDay(storage, date, {
      ...now,
      requests: { ...now.requests, [meal.slot]: next.state.requests![meal.slot] },
      logged: { ...now.logged, [meal.slot]: meal },
    });
    return 'saved';
  };
  if (inDiary(logs)) return saved();
  const slots = slotsFor(plan.answers);
  const own = slots.find((one) => one.id === meal.slot);
  if (own && logsOf(own, slots, logs, state.ate, await registeredIds(state)).length > 0) return 'noted';

  // Antes de mandar: reintentar conserva el id.
  tries.set(tryKey, next.id);
  saveDay(storage, date, next.state);
  try {
    const res = await post('/api/nutrition/plan/log', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date, meal: meal.meal, items, requestId: next.id }),
    });
    if (res.ok) return saved();
    if (res.status < 500) {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      return body.error === 'food_missing' ? 'missing' : 'failed';
    }
  } catch {
    // Quizá sí llegó: lo dice el diario.
  }
  const after = await read();
  if (!after) return 'unsure';
  return inDiary(after) ? saved() : 'failed';
}
