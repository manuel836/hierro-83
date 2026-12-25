/**
 * Lo que comió en lugar del menú: qué registros del diario son, cuánto llevaron y
 * cómo se explica lo que cambió después. Puro.
 */
import { num } from '../format';
import type { NutritionTarget } from '../foods/store';
import { menuKey, stableId } from '../nutrition/stable-id';
import type { FoodLogDetail } from '../nutrition/store';
import type { DayState } from './menu-day';
import { nearKcal } from './rest';
import type { DayMenu, Done, MealSlot, MenuMeal, NutriAnswers, NutriReason, SlotId } from './types';

export type DayLog = Pick<
  FoodLogDetail,
  'clientId' | 'meal' | 'foodName' | 'servingG' | 'servings' | 'kcal' | 'proteinG' | 'carbsG' | 'fatG'
>;

export interface Ate {
  /** Sus registros en el diario; sin ninguno, no comió nada. */
  ids: string[];
  foods: { name: string; grams: number | null }[];
  macros: NutritionTarget;
}

export const ATE_NOTHING: Ate = { ids: [], foods: [], macros: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 } };

export function ateFrom(logs: DayLog[]): Ate {
  const total = (key: keyof NutritionTarget) =>
    Math.round(logs.reduce((sum, log) => sum + log[key], 0) * 10) / 10;
  return {
    ids: logs.map((log) => log.clientId),
    foods: logs.map(({ foodName, servingG, servings }) => ({
      name: foodName,
      grams: servingG === null ? null : Math.round(servingG * servings),
    })),
    macros: { kcal: total('kcal'), proteinG: total('proteinG'), carbsG: total('carbsG'), fatG: total('fatG') },
  };
}

/** Agrega lo recién anotado; lo que ya estaba no se repite. */
export const mergeLogs = (logs: DayLog[], added: DayLog[]): DayLog[] => [
  ...logs.filter((log) => !added.some((one) => one.clientId === log.clientId)),
  ...added,
];

/**
 * Los registros del diario que son de esa comida. Desayuno, comida y cena son una
 * sola; dos colaciones comparten nombre, y ahí cuentan los suyos o, si todavía no se
 * sabe cuáles son, los que no son de la otra. `fromMenu`: los registrados desde el
 * menú y de qué comida son.
 */
export function logsOf(
  slot: MealSlot,
  slots: MealSlot[],
  logs: DayLog[],
  ate: DayState['ate'] = {},
  fromMenu: ReadonlyMap<string, SlotId> = new Map(),
): DayLog[] {
  const named = logs.filter((log) => log.meal === slot.meal);
  if (!slots.some((other) => other.id !== slot.id && other.meal === slot.meal)) return named;
  const own = ate[slot.id]?.ids;
  if (own) return named.filter((log) => own.includes(log.clientId));
  const taken = new Set(Object.values(ate).flatMap(({ ids }) => ids));
  return named.filter(({ clientId }) => !taken.has(clientId) && (fromMenu.get(clientId) ?? slot.id) === slot.id);
}

/** A qué hora ya pasó cada comida, con holgura; la cena y la de la noche, nunca. */
const GONE_AT: Partial<Record<SlotId, number>> = { desayuno: 13, 'media-manana': 15, comida: 19, tarde: 22 };

/** Apunta cuáles ya pasaron a esa hora sin registrarse: no se acomoda lo que ya se comió. */
export function passTime(state: DayState, slots: MealSlot[], hour: number): DayState {
  const gone = slots.map((s) => s.id).filter((id) => hour >= (GONE_AT[id] ?? 24));
  return { ...state, asPlanned: [...new Set([...(state.asPlanned ?? []), ...gone])] };
}

/**
 * Marca que esa comida fue lo que dice el diario, o que no comió nada. Las de antes sin
 * registrar también, si el diario tiene algo suyo: ya pasaron, y eso es lo que comió.
 */
export function markAte(
  state: DayState,
  at: SlotId,
  slots: MealSlot[],
  logs: DayLog[],
  fromMenu?: ReadonlyMap<string, SlotId>,
  nothing = false,
): DayState {
  const ate = { ...state.ate };
  delete ate[at];
  if (nothing) ate[at] = ATE_NOTHING;
  const index = slots.findIndex((s) => s.id === at);
  // Primero la que acaba de decir: si no, una colación de antes se quedaría con lo suyo.
  for (const slot of [slots[index], ...slots.slice(0, index)]) {
    if (state.logged?.[slot.id] || ate[slot.id]) continue;
    const own = logsOf(slot, slots, logs, ate, fromMenu);
    if (own.length > 0) ate[slot.id] = ateFrom(own);
  }
  return { ...state, ate };
}

/** Los registros que salieron del menú y de qué comida son. */
export async function registeredIds({ logged = {}, requests }: DayState): Promise<Map<string, SlotId>> {
  const pairs = (Object.entries(logged) as [SlotId, MenuMeal][]).flatMap(([slot, { items }]) => {
    const id = requests?.[slot]?.id;
    return id ? items.map(async ({ slug }, i) => [await stableId(id, menuKey(i, slug)), slot] as const) : [];
  });
  return new Map(await Promise.all(pairs));
}

/** El diario manda: lo que allá se corrigió o se borró se nota aquí. */
export function followDiary(state: DayState, slots: MealSlot[], logs: DayLog[]): DayState {
  if (!state.ate) return state;
  const ate: DayState['ate'] = {};
  for (const slot of slots) {
    const saved = state.ate[slot.id];
    if (!saved) continue;
    const now = logsOf(slot, slots, logs, state.ate);
    if (now.length > 0) ate[slot.id] = ateFrom(now);
    else if (saved.ids.length === 0) ate[slot.id] = saved;
  }
  return { ...state, ate };
}

/** Lo que el menú necesita saber del día; nada si no hay una comida distinta. */
export function doneOf({ ate = {}, logged = {}, asPlanned }: DayState): Done | undefined {
  if (Object.keys(ate).length === 0) return undefined;
  const macros = (meals: Partial<Record<SlotId, { macros: NutritionTarget }>>) =>
    Object.fromEntries(Object.entries(meals).map(([slot, meal]) => [slot, meal.macros])) as Done['ate'];
  return { ate: macros(ate), logged: macros(logged), asPlanned };
}

/** «Taco de carne · Refresco de cola · 2 más», sin los detalles entre paréntesis. */
export function ateTitle({ foods }: Ate): string {
  if (foods.length === 0) return 'No comiste nada';
  const short = foods.map(({ name }) => name.replace(/\s*[(,].*$/, '') || name);
  // El punto se queda en el renglón de lo que separa.
  return [...short.slice(0, 2), ...(short.length > 2 ? [`${short.length - 2} más`] : [])].join('\u00a0· ');
}

/** Sin cifras de calorías: también las lee quien lleva su plan por porciones. */
export const REST_REASONS: NutriReason[] = [
  {
    title: 'Por qué acomodar lo que falta',
    text: 'El cuerpo no lo hace solo: 12 hombres que un día comieron la mitad de más tuvieron la misma hambre al siguiente, y comieron lo mismo.',
    evidence: ['deighton-2019'],
  },
  {
    title: 'Por qué no compensar mañana',
    text: 'Entre quienes bajaban de peso contó cuánto comían en promedio, más que si variaba de un día a otro. Y cuidarse con flexibilidad se asoció con bajar más y mantenerlo; hacerlo con rigidez, con bajar menos.',
    evidence: ['rosenbaum-2016', 'westenhoefer-2013'],
  },
  {
    title: 'Por qué anotar también lo que bebiste y las salsas',
    text: 'La mayoría de los platos de restaurante que se midieron llevaban por lo menos lo de una comida completa, y las personas calculan de menos: más, mientras más grande es la comida.',
    evidence: ['roberts-2018', 'block-2013'],
  },
  {
    title: 'Hasta dónde cambia una comida',
    text: 'Ninguna baja de dos tercios de lo que llevaba ni sube más de la mitad, para que siga siendo una comida.',
    evidence: [],
  },
];

export interface RestNote {
  title: string;
  /** Qué pasó con cada comida que cambió. */
  changes: { label: string; text: string }[];
  notes: string[];
}

const near10 = (kcal: number) => num(Math.round(kcal / 10) * 10, 0);

/**
 * Qué cambió y por qué, sin regañar. Por porciones no lleva ni una cifra.
 * `assumed`: las comidas de antes que no registró y se cuentan como venían.
 */
export function restNote(
  menu: DayMenu,
  target: NutritionTarget,
  { tracking, gentle, goal }: Pick<NutriAnswers, 'tracking' | 'gentle' | 'goal'>,
  assumed: string[],
): RestNote {
  const byHand = tracking === 'portions';
  const rest = menu.rest ?? [];
  const mealOf = (slot: SlotId) => menu.meals.find((m) => m.slot === slot) as MenuMeal;
  const changes = rest
    .filter((r) => r.changed)
    .map(({ slot, before }) => {
      const { label, macros } = mealOf(slot);
      const share = macros.kcal / before.kcal - 1;
      // Casi las mismas calorías: lo que cambió fue la proteína.
      if (Math.abs(share) < 0.1 && macros.proteinG > before.proteinG * 1.1) {
        const text = byHand
          ? 'más proteína'
          : `${num(macros.proteinG, 0)} g de proteína (eran ${num(before.proteinG, 0)})`;
        return { label, text };
      }
      const text = byHand
        ? `un poco ${share < 0 ? 'menos' : 'más'}`
        : `${near10(macros.kcal)} kcal (eran ${near10(before.kcal)})`;
      return { label, text };
    });
  const title = changes.length > 0
    ? 'Acomodé lo que falta'
    : rest.length > 0
      ? 'Lo que falta sigue igual'
      : 'Ya no queda comida que acomodar';

  const notes: string[] = [];
  if (assumed.length > 0) {
    const names = new Intl.ListFormat('es').format(assumed.map((label) => label.toLowerCase()));
    notes.push(`Cuento lo del menú en: ${names}. Si fue distinto, dilo en su tarjeta.`);
  }
  const off = target.kcal - menu.totals.kcal;
  const far = !nearKcal(menu.totals, target);
  if (gentle && rest.length > 0) notes.push('Tu plan va con calma: no recorto ni aumento nada.');
  if (far && off > 0 && rest.length > 0) {
    // Sin nombrar alimentos: aquí no se sabe a qué es alérgico.
    const more = goal === 'gain' ? 'Agrega una colación.' : 'Si te da hambre, sírvete más.';
    notes.push(byHand ? more : `El día queda unas ${near10(off)} kcal abajo de tu meta. ${more}`);
  }
  // Solo si falta de verdad: por unos gramos no se le dice que sirva otra cosa que lo acomodado.
  const poor = menu.totals.proteinG < target.proteinG * 0.8;
  if (poor && !gentle && rest.length > 0 && (!far || off > 0)) {
    const missing = byHand
      ? 'A tu día le falta proteína'
      : `A tu día le faltan unos ${num(target.proteinG - menu.totals.proteinG, 0)} g de proteína`;
    notes.push(`${missing}: sirve más de la que lleven las comidas que quedan.`);
  }
  if (far && off < 0) {
    notes.push(
      byHand
        ? 'El día queda arriba de tu plan. No lo compenses mañana: un día no cambia tu semana.'
        : `El día queda unas ${near10(-off)} kcal arriba de tu meta: en la semana son ${near10(-off / 7)} al día. No las compenses mañana.`,
    );
  } else if (!far || rest.length === 0) {
    notes.push('Mañana sigue tu menú normal.');
  }
  return { title, changes, notes };
}
