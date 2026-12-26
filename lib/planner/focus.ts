/** Qué toca cada día cuando lo decide la persona, con las palabras del gimnasio. Puro. */
import type { MuscleGroup } from '../exercises/muscles';
import type { DayFocus } from './types';

/** 0 = lunes. */
export const WEEKDAY_NAMES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
export const WEEKDAY_LABELS = WEEKDAY_NAMES.map(capital);

export const LEG_DAY: MuscleGroup[] = ['cuádriceps', 'isquiotibiales', 'glúteos', 'pantorrillas'];
export const ARMS: MuscleGroup[] = ['bíceps', 'tríceps'];
export const UPPER: MuscleGroup[] = ['pecho', 'espalda', 'hombros', ...ARMS];

/** Los que se eligen para un día, como se les dice en el gimnasio. */
export const FOCUS_NAMES: Partial<Record<MuscleGroup, string>> = {
  pecho: 'pecho',
  espalda: 'espalda',
  hombros: 'hombros',
  bíceps: 'bíceps',
  tríceps: 'tríceps',
  cuádriceps: 'cuádriceps',
  isquiotibiales: 'femoral',
  glúteos: 'glúteo',
  pantorrillas: 'pantorrilla',
  core: 'abdomen',
};
export const FOCUS_GROUPS = Object.keys(FOCUS_NAMES) as MuscleGroup[];

/** Varios músculos que juntos tienen nombre, de lo más grande a lo más chico. */
const TOGETHER: [name: string, groups: MuscleGroup[], also?: MuscleGroup[]][] = [
  ['cuerpo completo', [...UPPER, 'cuádriceps', 'isquiotibiales', 'glúteos'], ['pantorrillas', 'core']],
  ['torso', UPPER],
  ['pierna', ['cuádriceps', 'isquiotibiales', 'glúteos'], ['pantorrillas']],
  ['brazos', ARMS],
];

const list = new Intl.ListFormat('es');
/** «a, b y c». */
export const listOf = (items: Iterable<string>) => list.format(items);

/** «pecho y tríceps», «pierna y hombros», «cuádriceps». */
export function focusName(groups: readonly MuscleGroup[]): string {
  const names = new Map<MuscleGroup, string>();
  for (const [name, all, also = []] of TOGETHER) {
    if (!all.every((g) => groups.includes(g) && !names.has(g))) continue;
    for (const g of [...all, ...also]) names.set(g, name);
  }
  return listOf(new Set(groups.map((g) => names.get(g) ?? FOCUS_NAMES[g] ?? g)));
}

/**
 * Lo que sigue valiendo con los días de ahora: uno por día y solo en días que sí
 * entrena. Sin días fijos no hay a cuál ponérselo.
 */
export function focusFor(
  focus: readonly DayFocus[] | undefined,
  weekdays: readonly number[],
): DayFocus[] {
  return [...weekdays]
    .sort((a, b) => a - b)
    .flatMap((day) => {
      const groups = [...new Set(focus?.find((f) => f.day === day)?.groups ?? [])];
      return groups.length ? [{ day, groups }] : [];
    });
}
