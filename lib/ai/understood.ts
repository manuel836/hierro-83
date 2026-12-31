/**
 * Lo que se entendió de un caso y cómo pasa al borrador del cuestionario. Aparte de
 * `case.ts` para que la pantalla no descargue los catálogos. Puro.
 */

export type CaseKind = 'comida' | 'entreno';

/** Una respuesta entendida, para que la persona la acepte o la quite. */
export interface Understood {
  /** Campo del borrador del cuestionario. */
  field: string;
  /** Pregunta que contesta. */
  step: string;
  label: string;
  /** La respuesta, en palabras. */
  said: string;
  /** Lo que va en el borrador. */
  value: unknown;
  /** Se marca, pero la pregunta se hace igual. */
  always: boolean;
}

/** Se preguntan aunque su caso hable de su cuerpo. */
const ALWAYS_ASKED = ['body-fat'];

/** Preguntas que ya no hace falta hacer. */
export const answeredSteps = (items: readonly Understood[]): string[] => [
  ...new Set(
    items.filter((item) => !item.always && !ALWAYS_ASKED.includes(item.step)).map((item) => item.step),
  ),
];

const LIFTS = ['squat', 'bench-press', 'deadlift'];
/** Se suman a lo que ya había marcado; las demás listas lo reemplazan. */
const ADDED = ['excluded', 'favorites', 'allergens', 'soreAreas', 'missingStations'];

/** Pasa lo aceptado al borrador del cuestionario. */
export function applyCase<T extends object>(draft: T, items: readonly Understood[]): T {
  const next = { ...draft } as Record<string, unknown>;
  for (const { field, value } of items) {
    if (LIFTS.includes(field)) {
      next.maxes = { ...(next.maxes as object | undefined), [field]: value };
    } else if (ADDED.includes(field)) {
      const added = value as string[];
      const had = (next[field] as string[] | undefined) ?? [];
      next[field] = [...new Set([...had, ...added])];
      // Con una alergia más, el «No» de antes ya no dice si esta ha sido grave.
      if (field === 'allergens' && next.noMenu === false && added.some((one) => !had.includes(one))) {
        delete next.noMenu;
      }
      // Lo último que dijo manda: no puede gustarle y no comerlo a la vez.
      const other = field === 'favorites' ? 'excluded' : field === 'excluded' ? 'favorites' : null;
      if (other && next[other]) {
        next[other] = (next[other] as string[]).filter((slug) => !added.includes(slug));
      }
    } else {
      next[field] = value;
    }
  }
  return next as T;
}
