/**
 * «Cuenta tu caso»: qué entrena cada día. El modelo solo copia sus palabras por día;
 * aquí se vuelven músculos, y si no las dijo no cuentan. Puro.
 */
import type { MuscleGroup } from '../exercises/muscles';
import { normalize } from '../foods/search';
import { ARMS, LEG_DAY, UPPER, WEEKDAY_NAMES } from '../planner/focus';
import type { DayFocus } from '../planner/types';
import { wordsOf } from './words';

/**
 * Como se les dice aquí. Las frases van antes: «espalda baja» no es espalda. `whole`:
 * nombra varios juntos, y lo que le siga puede ser en cuál se enfoca.
 */
const SAID: [pattern: string, groups: MuscleGroup[], whole?: 'whole'][] = [
  ['espalda baja|lumbar(?:es)?', ['lumbar']],
  ['curl (?:de )?(?:femoral|piernas?)', ['isquiotibiales']],
  ['jalon(?:es)? al pecho', ['espalda']],
  ['piernas? (?:anterior|frontal|de (?:adelante|enfrente))|extension(?:es)? de piernas?', ['cuádriceps']],
  [
    'piernas? (?:posterior|trasera|de atras)|cadena posterior|peso muerto(?: rumano| convencional| sumo)?',
    ['isquiotibiales', 'glúteos'],
  ],
  ['cuerpo completo|todo el cuerpo|full ?body', [...UPPER, ...LEG_DAY], 'whole'],
  ['torso|tren superior|parte de arriba', UPPER, 'whole'],
  ['piernas?|tren inferior|parte de abajo', LEG_DAY, 'whole'],
  ['empujes?|push', ['pecho', 'hombros', 'tríceps'], 'whole'],
  ['tiron|jalon|traccion|pull', ['espalda', 'bíceps'], 'whole'],
  ['pechos?|pectoral(?:es)?|banca|press (?:plano|inclinado)', ['pecho']],
  ['espalda|dorsal(?:es)?|remos?|dominadas|jalones', ['espalda']],
  ['hombros?|deltoides?|press militar', ['hombros']],
  ['antebrazos?', ['antebrazo']],
  ['brazos?', ARMS, 'whole'],
  ['biceps?', ['bíceps']],
  ['triceps?', ['tríceps']],
  ['cuadriceps?|cuadris?|sentadillas?|prensa', ['cuádriceps']],
  ['femoral(?:es)?|isquios?|isquiotibial(?:es)?', ['isquiotibiales']],
  ['gluteos?|pompas?|pompis|nalgas?|hip thrust', ['glúteos']],
  ['pantorrillas?|chamorros?|gemelos?', ['pantorrillas']],
  ['abdomen|abdominal(?:es)?|abs|core', ['core']],
  ['aductor(?:es)?|entrepierna', ['aductores']],
];
const ANY = new RegExp(`\\b(?:${SAID.map(([pattern]) => `(${pattern})`).join('|')})\\b`, 'g');

/** Lo que solo junta dos cosas: «pierna y glúteo». Otra cosa enfoca: «pierna, más glúteo». */
const JOINS = /^\s*(?:,|\+|\/|-|y|e|con)\s*$/;

/** «pierna enfocada en cuádriceps» → cuádriceps; «pecho y bíceps» → los dos. */
export function groupsIn(words: string): MuscleGroup[] {
  const plain = normalize(words);
  const found = [...plain.matchAll(ANY)].map((match) => {
    const [, groups, whole] = SAID[match.slice(1).findIndex((part) => part !== undefined)];
    return { groups, whole, from: match.index, to: match.index + match[0].length };
  });
  const kept = found.filter((one, i) => {
    const next = found[i + 1];
    // Un nombre general seguido de su parte: solo enfoca, no pide todo.
    const focuses =
      one.whole &&
      next?.groups.every((g) => one.groups.includes(g)) &&
      !JOINS.test(plain.slice(one.to, next.from));
    return !focuses;
  });
  return [...new Set(kept.flatMap(({ groups }) => groups))];
}

const DAYS = WEEKDAY_NAMES.map((name) => normalize(name));
const START = DAYS.map((name) => new RegExp(`\\b${name.slice(0, 3)}`));

const DAY = `(${DAYS.join('|')})s?`;
const RANGE = new RegExp(`\\b(?:de|desde)(?: el| los)? ${DAY} (?:a|al|hasta)(?: el| los)? ${DAY}\\b`, 'g');
const EXCEPT = new RegExp(
  `\\b(?:menos|excepto|exceptuando|salvo|quitando|sin)(?: el| los)? ${DAY}(?: (?:y|ni)(?: el| los)? ${DAY})?\\b`,
  'g',
);

/** «De domingo a viernes, menos el martes»: los días que quedan en medio también cuentan. */
export function rangeOf(said: string): number[] {
  const plain = normalize(said).replace(/[^a-z0-9ñ]+/g, ' ');
  const days = new Set<number>();
  for (const [, from, to] of plain.matchAll(RANGE)) {
    for (let day = DAYS.indexOf(from); ; day = (day + 1) % 7) {
      days.add(day);
      if (day === DAYS.indexOf(to)) break;
    }
  }
  for (const [, ...names] of plain.matchAll(EXCEPT)) {
    for (const name of names) if (name) days.delete(DAYS.indexOf(name));
  }
  return [...days].sort((a, b) => a - b);
}

/** ¿Dice qué entrena algún día? Sin eso no vale la pena preguntarle al modelo. */
export const saysDays = (said: string): boolean =>
  START.some((day) => day.test(normalize(said))) && groupsIn(said).length > 0;

export const DAYS_PROMPT = `Una persona en México cuenta cómo entrena. Copia qué parte del cuerpo o qué ejercicio entrena cada día.

Contesta un renglón por cada día en que dice qué entrena, así:
día|sus palabras de ese día

- Copia sus palabras tal cual, completas: también en qué se enfoca ese día.
- Si dice lo mismo para varios días, pon un renglón por cada día.
- Si de un día solo dice que entrena, que descansa o que corre, no lo pongas.
- Lo que le gusta entrenar, sin decir qué día, no va en ningún día.
- Solo cómo entrena ahora o cómo quiere entrenar, no lo que hacía antes.
- Si no dice qué entrena ningún día, contesta solo: nada`;

/** Los renglones «lunes|pecho». Solo valen con días y palabras que sí escribió. */
export function readDays(reply: string, said: string): DayFocus[] {
  const spoken = new Set(wordsOf(said));
  const plain = normalize(said);
  const focus = new Map<number, MuscleGroup[]>();
  for (const row of reply.split('\n')) {
    const [name, words] = row.split('|').map((part) => part.trim());
    if (!words || !wordsOf(words).every((word) => spoken.has(word))) continue;
    const groups = groupsIn(words);
    if (groups.length === 0) continue;
    DAYS.forEach((dayName, day) => {
      if (!normalize(name).includes(dayName) || !START[day].test(plain)) return;
      focus.set(day, [...new Set([...(focus.get(day) ?? []), ...groups])]);
    });
  }
  return [...focus].map(([day, groups]) => ({ day, groups })).sort((a, b) => a.day - b.day);
}
