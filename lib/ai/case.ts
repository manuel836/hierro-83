/**
 * «Cuenta tu caso»: de un texto libre a respuestas que los cuestionarios ya
 * tienen. El modelo que decide solo puede elegir opciones de la app; los números y
 * las listas de alimentos o ejercicios se sacan aparte. Puro.
 */
import { normalize } from '../foods/search';
import { num } from '../format';
import { POOL as FOODS } from '../nutriplan/pool';
import { focusName, listOf, WEEKDAY_NAMES } from '../planner/focus';
import { SPLITS } from '../planner/methods';
import { POOL as EXERCISES } from '../planner/pool';
import type { DayFocus, SplitPreference } from '../planner/types';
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

/** Lo que dijo de sus días, leído aparte (`days.ts`). */
export interface CaseDays {
  /** Qué entrena cada día. */
  focus?: DayFocus[];
  /** Los de «de lunes a viernes». */
  range?: number[];
}

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** De un sí con esta seguridad para abajo, ese día no entrena. */
const NOT_THAT_DAY = 0.2;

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
  { focus: asked = [], range = [] }: CaseDays = {},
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
        // Un día en medio de «de lunes a viernes» no hace falta que lo haya nombrado.
        .filter(({ value, chance }) =>
          field === 'weekdays' && range.includes(value as number)
            ? chance > NOT_THAT_DAY
            : chance >= SURE_ANY,
        )
        .sort((a, b) => b.chance - a.chance)
        // «Las piernas» son varios músculos.
        .flatMap(({ value, label: name, all }): { value: string | number; label: string }[] =>
          all ?? [{ value, label: name }],
        )
        .filter((option, i, all) => all.findIndex((o) => o.value === option.value) === i)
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
  // Un día que descansa no se vuelve de entreno por una frase mal leída.
  const focus = asked
    .filter(({ day }) => (chances[`weekdays-${day}`]?.si ?? 1) > NOT_THAT_DAY)
    .sort((a, b) => a.day - b.day);
  return tidy(kind, [
    ...found,
    ...(focus.length > 0
      ? [
          {
            field: 'dayFocus',
            step: 'split',
            label: 'Qué toca cada día',
            said: '',
            value: focus,
            always: false,
          },
        ]
      : []),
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
  const put = (item: Understood) => {
    const at = items.findIndex(({ field }) => field === item.field);
    items = at < 0 ? [...items, item] : items.map((old, i) => (i === at ? item : old));
  };
  const focus = get('dayFocus') as DayFocus[] | undefined;
  const named = (focus ?? []).map((f) => f.day);
  let weekdays = [
    ...new Set([...((get('weekdays') as number[] | undefined) ?? []), ...named]),
  ].sort((a, b) => a - b);
  const said = get('daysPerWeek') as number | undefined;
  // Entendió más días de los que dijo: los que repartió son los seguros.
  if (focus && said !== undefined && weekdays.length > said) weekdays = named;
  // Repartió más días de los que contó: los nombró uno por uno, así que esos son.
  const total = focus && said !== undefined && said < weekdays.length ? undefined : said;
  if (weekdays.length > 0) {
    const names = capital(listOf(weekdays.map((day) => WEEKDAY_NAMES[day])));
    const item = { field: 'weekdays', step: 'weekdays', label: 'Qué días', said: names, value: weekdays };
    if (total === undefined && weekdays.length >= 2 && weekdays.length <= 6) {
      put({ ...item, always: false });
      put({
        field: 'daysPerWeek',
        step: 'days',
        label: 'Días por semana',
        said: `${weekdays.length} días`,
        value: weekdays.length,
        always: false,
      });
    } else if (total === weekdays.length) {
      put({ ...item, always: false });
    } else if (focus && total !== undefined && total > weekdays.length) {
      // Dijo cuántos y solo repartió algunos: los demás se le preguntan.
      put({ ...item, always: true });
    } else {
      without('weekdays');
    }
  }
  if (focus) {
    const all = (get('weekdays') as number[] | undefined) ?? [];
    const free = get('daysPerWeek') === all.length ? all.filter((day) => !focus.some((f) => f.day === day)) : [];
    put({
      ...items.find(({ field }) => field === 'dayFocus')!,
      said: [
        ...focus.map(({ day, groups }) => `${capital(WEEKDAY_NAMES[day])}: ${focusName(groups)}`),
        ...(free.length > 0
          ? [`${capital(listOf(free.map((day) => WEEKDAY_NAMES[day])))}: ${free.length === 1 ? 'lo' : 'los'} elijo yo`]
          : []),
      ].join('\n'),
    });
  }
  const days = get('daysPerWeek') as number | undefined;
  const split = get('split') as SplitPreference | undefined;
  // Sus días mandan sobre un reparto con nombre.
  if (split && (focus || days === undefined || !SPLITS[split].days.includes(days))) without('split');
  // Powerlifting necesita barra, rack y banco.
  const place = get('equipment');
  if (get('goal') === 'powerlifting' && place !== 'gym' && place !== 'home-barbell') {
    without('equipment');
  }
  const order = TRAINING_CASE.flatMap(({ field }) => (field === 'weekdays' ? [field, 'dayFocus'] : [field]));
  const rank = (field: string) => (order.includes(field) ? order.indexOf(field) : order.length);
  return [...items].sort((a, b) => rank(a.field) - rank(b.field));
}
