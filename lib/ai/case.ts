/**
 * «Cuenta tu caso»: de un texto libre a respuestas que los cuestionarios ya
 * tienen. El modelo que decide solo puede elegir opciones de la app; los números y
 * las listas de alimentos o ejercicios se sacan aparte. Puro.
 */
import { normalize } from '../foods/search';
import { num } from '../format';
import { POOL as FOODS } from '../nutriplan/pool';
import { SPLITS } from '../planner/methods';
import { POOL as EXERCISES } from '../planner/pool';
import type { SplitPreference } from '../planner/types';
import { EATING_CASE, TRAINING_CASE, type CaseQuestion, type Figure } from './case-questions';
import type { NumberField, Question } from './cloudflare';
import type { CaseKind, Understood } from './understood';
import { wordsOf } from './words';

const CASES: Record<CaseKind, CaseQuestion[]> = { comida: EATING_CASE, entreno: TRAINING_CASE };
const LISTED: Record<CaseKind, { slug: string; name: string }[]> = {
  comida: FOODS.map(({ slug, name }) => ({ slug, name })),
  entreno: EXERCISES.map(({ slug, name }) => ({ slug, name })),
};

const NOTHING = 'nada';
const SURE = 0.6;
const SURE_ANY = 0.7;

/** Las preguntas para el modelo que decide, sobre lo que escribió la persona. */
export function caseQuestions(kind: CaseKind, said: string): Record<string, Question> {
  const questions: Record<string, Question> = {};
  const plain = normalize(said);
  for (const question of CASES[kind]) {
    if (question.kind === 'one') {
      if (question.onlyIf && !question.onlyIf.test(plain)) continue;
      questions[question.field] = {
        type: 'choice',
        instructions: `Según lo que la persona cuenta de sí misma: ${question.ask}`,
        criteria: {
          ...Object.fromEntries(
            question.options.map(({ label, hint }, i) => [`o${i}`, hint ? `${label} (${hint})` : label]),
          ),
          [NOTHING]: 'No lo dice, o no queda claro',
        },
      };
    } else if (question.kind === 'any') {
      question.options.forEach(({ label }, i) => {
        questions[`${question.field}-${i}`] = {
          type: 'noul',
          instructions: `${question.ask}: ${label}`,
        };
      });
    }
  }
  return questions;
}

/** Los números para el modelo que los saca. */
export function caseNumbers(kind: CaseKind): Record<string, NumberField> {
  return Object.fromEntries(
    CASES[kind].flatMap((question) =>
      question.kind === 'number'
        ? [
            [
              question.field,
              {
                type: 'number' as const,
                instructions: question.ask,
                unit: question.unit,
                ...(question.whole ? { integer: true } : { decimals: 1 }),
              },
            ],
          ]
        : [],
    ),
  );
}

/** Como se les dice aquí, para que el modelo los reconozca. */
const ALSO: [name: RegExp, alias: string][] = [
  [/^(push-up|flexi)/i, 'lagartija'],
  [/^(zancada|sentadilla en tijera)/i, 'desplante'],
  [/^press de barra sobre la cabeza/i, 'press militar'],
  [/^crunch/i, 'abdominal'],
  [/^elevación de (talones|pantorrilla)/i, 'pantorrilla'],
  [/^curl de piernas/i, 'femoral'],
  [/^aperturas en máquina/i, 'pec deck'],
  [/^fondos/i, 'dips'],
];
const nameWithAlias = (name: string) => {
  const alias = ALSO.find(([pattern]) => pattern.test(name))?.[1];
  return alias ? `${name} (${alias})` : name;
};

/** Para sacar qué alimentos o ejercicios quiere y cuáles no, con las palabras que usó. */
export function listPrompt(kind: CaseKind): string {
  const food = kind === 'comida';
  return `Una persona en México cuenta su caso. Busca en lo que escribió ${
    food
      ? 'los alimentos que NO come o no le gustan, y los que le gustan mucho'
      : 'los ejercicios que NO quiere hacer, y los que le gustan o quiere conservar'
  }, y ubícalos en la LISTA.

Contesta un renglón por cada cosa que nombró, así:
no|sus palabras|números de la LISTA separados por comas
sí|sus palabras|números de la LISTA separados por comas
Si no nombró ninguna, contesta solo: nada

- Copia sus palabras tal cual, solo las que nombran ${
    food
      ? 'el alimento o el grupo («pescado», «brócoli»)'
      : 'el ejercicio («sentadillas búlgaras», «lagartijas»)'
  }.
- Si nombra un grupo («${food ? 'no como pescado' : 'odio las sentadillas'}»), pon todos los números de ese grupo.
- Solo lo que dijo: no supongas. ${
    food ? 'Decir que lo come no es decir que le encanta.' : 'Decir que hace un ejercicio no es decir que le gusta.'
  }
- No cuentan: ${
    food
      ? 'ser vegetariano o vegano, ni la lactosa o el gluten: eso se le pregunta aparte. Una alergia a un alimento de la LISTA sí cuenta como «no»'
      : 'un músculo que quiere hacer crecer, una parte del cuerpo que le molesta, un aparato que no hay en su gimnasio, ni lo que levanta hoy'
  }.

LISTA:
${LISTED[kind].map(({ name }, i) => `${i + 1} ${nameWithAlias(name)}`).join('\n')}`;
}

export interface CaseLists {
  excluded: string[];
  favorites: string[];
}

/** Lo que no nombra un alimento ni un ejercicio, aunque el modelo lo tome así. */
const NOT_A_CHOICE: Record<CaseKind, RegExp> = {
  comida: /^(vegetarian[oa]|vegan[oa]|lactosa|gluten|celiac[oa]|alergi[ac]|alergic[oa]|intoleran\w*|dieta)$/,
  entreno:
    /^(rodilla|hombro|espalda|pecho|pierna|brazo|gluteo|cadera|cuello|muneca|codo|tobillo|biceps|triceps|cuadricep|cuadriceps|femoral|isquio|pantorrilla|abdomen|core|lumbar|cintura|musculo|maquina|aparato|polea|cable|mancuerna|barra|disco|pesa|peso|libre|gym|gimnasio|casa|cardio)$/,
};

/**
 * Los renglones «no|pescado|12, 13». Solo valen si esas palabras están en lo que
 * escribió y nombran algo: con «me molesta la rodilla» el modelo quitaba toda la pierna.
 */
export function readLists(kind: CaseKind, reply: string, said: string): CaseLists {
  const spoken = new Set(wordsOf(said));
  const lists: Record<'no' | 'si', Set<string>> = { no: new Set(), si: new Set() };
  for (const row of reply.split('\n')) {
    const [side, words, numbers] = row.split('|').map((part) => part.trim());
    const list = lists[normalize(side) as 'no' | 'si'];
    if (!list || numbers === undefined) continue;
    const quoted = wordsOf(words);
    if (!quoted.every((word) => spoken.has(word))) continue;
    if (quoted.every((word) => NOT_A_CHOICE[kind].test(word))) continue;
    for (const n of numbers.match(/\d+/g) ?? []) {
      const slug = LISTED[kind][Number(n) - 1]?.slug;
      if (slug) list.add(slug);
    }
  }
  return {
    excluded: [...lists.no],
    favorites: [...lists.si].filter((slug) => !lists.no.has(slug)),
  };
}

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const inLimits = (value: number | null | undefined, { low, high }: Figure): value is number =>
  value !== null && value !== undefined && value >= low && value <= high;

const ageRange = (age: number) =>
  age < 18 ? 'under-18' : age < 40 ? '18-39' : age < 60 ? '40-59' : '60-plus';

/** Lo que se entendió, en el orden del cuestionario. */
export function understand(
  kind: CaseKind,
  chances: Record<string, Record<string, number>>,
  numbers: Record<string, number | null> = {},
  lists: CaseLists = { excluded: [], favorites: [] },
): Understood[] {
  const found = CASES[kind].flatMap((question): Understood[] => {
    const { field, step, label } = question;
    if (question.kind === 'one') {
      const options = question.options.map((option, i) => ({
        ...option,
        chance: chances[field]?.[`o${i}`] ?? 0,
      }));
      const best = options.reduce((a, b) => (b.chance > a.chance ? b : a));
      if (best.chance < (question.sure ?? SURE)) return [];
      return [{ field, step, label, said: best.label, value: best.value, always: Boolean(question.always) }];
    }
    if (question.kind === 'any') {
      const picked = question.options
        .map((option, i) => ({ ...option, chance: chances[`${field}-${i}`]?.si ?? 0 }))
        .filter(({ chance }) => chance >= SURE_ANY)
        .sort((a, b) => b.chance - a.chance)
        .slice(0, question.max);
      if (picked.length === 0) return [];
      return [
        {
          field,
          step,
          label,
          said: capital(picked.map((option) => lower(option.label)).join(', ')),
          value: picked.map((option) => option.value),
          always: Boolean(question.always),
        },
      ];
    }
    const value = numbers[field];
    if (!inLimits(value, question)) return [];
    // La edad de la rutina es por rangos y no se revisa: basta con decirla.
    if (kind === 'entreno' && field === 'age') {
      return [{ field, step, label, said: `${value} años`, value: ageRange(value), always: false }];
    }
    return [
      { field, step, label, said: `${num(value)} ${question.unit}`, value: String(value), always: true },
    ];
  });

  const names = new Map(LISTED[kind].map(({ slug, name }) => [slug, name]));
  const listed = (field: keyof CaseLists, label: string): Understood[] =>
    lists[field].length === 0
      ? []
      : [
          {
            field,
            step: kind === 'comida' ? 'foods' : 'exercises',
            label,
            said: capital(lists[field].map((slug) => lower(names.get(slug)!)).join(', ')),
            value: lists[field],
            always: true,
          },
        ];
  return tidy(kind, [
    ...found,
    ...listed('excluded', kind === 'comida' ? 'No comes' : 'No quieres hacer'),
    ...listed('favorites', kind === 'comida' ? 'Te gusta' : 'Te gusta hacer'),
  ]);
}

/** Quita lo que se contradice con lo demás; esa pregunta se hace normal. */
function tidy(kind: CaseKind, items: Understood[]): Understood[] {
  const get = (field: string) => items.find((item) => item.field === field)?.value;
  const without = (...fields: string[]) => {
    items = items.filter((item) => !fields.includes(item.field));
  };
  if (kind === 'comida') {
    if (get('trainingDays') === 0) without('trainingMinutes', 'trainTime');
    return items;
  }
  const weekdays = get('weekdays') as number[] | undefined;
  if (weekdays) {
    const days = get('daysPerWeek') as number | undefined;
    if (days === undefined && weekdays.length >= 2 && weekdays.length <= 6) {
      items = [
        ...items,
        {
          field: 'daysPerWeek',
          step: 'days',
          label: 'Días por semana',
          said: `${weekdays.length} días`,
          value: weekdays.length,
          always: false,
        },
      ];
    } else if (days !== weekdays.length) {
      without('weekdays');
    }
  }
  const days = get('daysPerWeek') as number | undefined;
  const split = get('split') as SplitPreference | undefined;
  if (split && (days === undefined || !SPLITS[split].days.includes(days))) without('split');
  // Powerlifting necesita barra, rack y banco.
  const place = get('equipment');
  if (get('goal') === 'powerlifting' && place !== 'gym' && place !== 'home-barbell') {
    without('equipment');
  }
  return items;
}
