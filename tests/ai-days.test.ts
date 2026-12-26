/** «Cuenta tu caso»: qué toca cada día, de sus palabras a los músculos. */
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { understand } from '../lib/ai/case';
import { TRAINING_CASE } from '../lib/ai/case-questions';
import { groupsIn, rangeOf, readDays, saysDays } from '../lib/ai/days';
import { applyCase, type Understood } from '../lib/ai/understood';
import { FOCUS_GROUPS, focusName, WEEKDAY_NAMES } from '../lib/planner/focus';
import { toAnswers, type Draft } from '../lib/planner/draft';
import { plannerAnswersSchema } from '../lib/validation/planner';

const LEGS = ['cuádriceps', 'isquiotibiales', 'glúteos', 'pantorrillas'];
const UPPER = ['pecho', 'espalda', 'hombros', 'bíceps', 'tríceps'];

describe('de palabras a músculos', () => {
  test.each<[string, string[]]>([
    ['pecho', ['pecho']],
    ['Pecho y tríceps', ['pecho', 'tríceps']],
    ['espalda con bíceps', ['espalda', 'bíceps']],
    ['hombro, brazo y abdomen', ['hombros', 'bíceps', 'tríceps', 'core']],
    ['pierna', LEGS],
    ['pierna completa', LEGS],
    ['pierna enfocada en cuádriceps', ['cuádriceps']],
    ['pierna enfocada en peso muerto femoral', ['isquiotibiales', 'glúteos']],
    ['pierna (femoral)', ['isquiotibiales']],
    ['pierna, más glúteo', ['glúteos']],
    ['pierna pero sobre todo cuádriceps y glúteo', ['cuádriceps', 'glúteos']],
    // Juntas no enfoca: son las dos cosas.
    ['pierna y glúteo', LEGS],
    ['pierna y hombro', [...LEGS, 'hombros']],
    ['pierna de atrás', ['isquiotibiales', 'glúteos']],
    ['tren superior', UPPER],
    ['torso enfocado en espalda', ['espalda']],
    ['full body', [...UPPER, ...LEGS]],
    ['empuje: pecho, hombro y tríceps', ['pecho', 'hombros', 'tríceps']],
    ['día de jalón', ['espalda', 'bíceps']],
    ['jalón al pecho y remo', ['espalda']],
    ['espalda baja', ['lumbar']],
    ['antebrazo', ['antebrazo']],
    ['chamorro y pompas', ['pantorrillas', 'glúteos']],
    ['banca', ['pecho']],
    ['sentadilla pesada', ['cuádriceps']],
    ['curl femoral', ['isquiotibiales']],
    // Lo que no quiere se quita, y no se vuelve en lo que se enfoca el día.
    ['pecho sin hombro', ['pecho']],
    ['espalda pero no bíceps', ['espalda']],
    ['pecho, nada de pierna', ['pecho']],
    ['pierna sin glúteo', ['cuádriceps', 'isquiotibiales', 'pantorrillas']],
    ['torso sin hombro ni brazo', ['pecho', 'espalda']],
    ['torso menos hombro y pecho', ['espalda', 'bíceps', 'tríceps']],
    ['pierna enfocada en cuádriceps, sin femoral', ['cuádriceps']],
    ['no solo pecho, también hombro', ['pecho', 'hombros']],
    ['cardio', []],
    ['descanso', []],
  ])('«%s»', (words, groups) => expect(groupsIn(words)).toEqual(groups));

  test('el nombre que sale en pantalla se vuelve a entender igual', async () => {
    await fc.assert(
      fc.property(fc.uniqueArray(fc.constantFrom(...FOCUS_GROUPS), { minLength: 1, maxLength: 6 }), (groups) => {
        const back = groupsIn(focusName(groups));
        // «Pierna» incluye la pantorrilla aunque no se haya elegido.
        expect(back.filter((g) => g !== 'pantorrillas' && g !== 'core').sort()).toEqual(
          groups.filter((g) => g !== 'pantorrillas' && g !== 'core').sort(),
        );
      }),
    );
  });
});

describe('los renglones del modelo', () => {
  const said =
    'Entreno de lunes a sábado menos el jueves. Lunes espalda, martes pierna enfocada en cuádriceps y viernes pecho. Me encanta el hombro.';

  test('un renglón por día, con sus palabras', () => {
    expect(readDays('lunes|espalda\nmartes|pierna enfocada en cuádriceps\nviernes|pecho', said)).toEqual([
      { day: 0, groups: ['espalda'] },
      { day: 1, groups: ['cuádriceps'] },
      { day: 4, groups: ['pecho'] },
    ]);
  });

  test('lo que no dijo no cuenta: ni palabras ni días', () => {
    expect(readDays('lunes|bíceps\ndomingo|espalda\nmartes|descanso\nviernes', said)).toEqual([]);
    expect(readDays('nada', said)).toEqual([]);
    expect(readDays('', said)).toEqual([]);
  });

  test('varios días en un renglón, y un día en varios', () => {
    expect(readDays('Lunes y viernes|pecho\nlunes|espalda', said)).toEqual([
      { day: 0, groups: ['pecho', 'espalda'] },
      { day: 4, groups: ['pecho'] },
    ]);
  });

  test('solo se pregunta si dice un día y un músculo', () => {
    expect(saysDays(said)).toBe(true);
    expect(saysDays('Entreno lunes y viernes, una hora.')).toBe(false);
    expect(saysDays('Quiero más espalda, cuatro días.')).toBe(false);
  });
});

test.each<[string, number[]]>([
  ['de lunes a viernes', [0, 1, 2, 3, 4]],
  ['Entreno de viernes a miércoles, exceptuando el jueves', [0, 1, 2, 4, 5, 6]],
  ['de lunes a sábado menos el jueves', [0, 1, 2, 4, 5]],
  ['desde el martes hasta el domingo, sin el jueves ni el viernes', [1, 2, 5, 6]],
  ['de viernes a lunes', [0, 4, 5, 6]],
  ['lunes, miércoles y viernes', []],
  ['de lunes a que se pueda', []],
  ['Entreno lunes a viernes', [0, 1, 2, 3, 4]],
  ['voy del lunes al sábado', [0, 1, 2, 3, 4, 5]],
  ['de lunes a viernes entreno y el sábado descanso', [0, 1, 2, 3, 4]],
  ['salgo del trabajo y voy al gym de lunes a jueves', [0, 1, 2, 3]],
  // Ese rango es de otra cosa.
  ['trabajo de lunes a viernes y entreno sábado y domingo', []],
  ['de lunes a viernes trabajo, entreno el fin de semana', []],
  ['descanso de viernes a domingo', []],
])('rango de días: «%s»', (said, days) => expect(rangeOf(said)).toEqual(days));

describe('junto a lo demás que contó', () => {
  const field = (items: Understood[], name: string) => items.find((i) => i.field === name);
  /** Lo que diría el modelo de los días, seguro de sí mismo. */
  const training = (days: number[], count?: number) => {
    const chances: Record<string, Record<string, number>> = {};
    WEEKDAY_NAMES.forEach((_, i) => {
      chances[`weekdays-${i}`] = { si: days.includes(i) ? 0.95 : 0.03 };
    });
    const question = TRAINING_CASE.find((q) => q.field === 'daysPerWeek')!;
    if (count && question.kind === 'one') {
      chances.daysPerWeek = { [`o${question.options.findIndex((o) => o.value === count)}`]: 0.97 };
    }
    return chances;
  };
  const read = (days: number[], focus: { day: number; groups: never[] }[], count?: number) =>
    understand('entreno', training(days, count), {}, undefined, { focus });
  const focus = [
    { day: 0, groups: ['espalda'] },
    { day: 4, groups: ['isquiotibiales', 'glúteos'] },
  ] as never[];

  test('se enseña por día, y dice cuáles elige la app', () => {
    const items = read([0, 2, 3, 4], focus);
    expect(field(items, 'dayFocus')!.said).toBe(
      'Lunes: espalda\nViernes: femoral y glúteo\nMiércoles y jueves: los elijo yo',
    );
    expect(field(items, 'weekdays')!.said).toBe('Lunes, miércoles, jueves y viernes');
    expect(field(items, 'daysPerWeek')!.value).toBe(4);
    // Los tres van juntos, para leerse de corrido.
    const order = items.map((i) => i.field);
    expect(order.indexOf('dayFocus')).toBe(order.indexOf('weekdays') + 1);
  });

  test('un día con músculo es un día de entreno, aunque no se haya entendido suelto', () => {
    const chances = training([0]);
    chances['weekdays-4'] = { si: 0.5 };
    const items = understand('entreno', chances, {}, undefined, { focus });
    expect(field(items, 'weekdays')!.value).toEqual([0, 4]);
  });

  test('en «de lunes a viernes» no se pierde el de en medio', () => {
    const chances = training([0, 1, 3, 4]);
    chances['weekdays-2'] = { si: 0.5 };
    const seen = (range: number[]) =>
      field(understand('entreno', chances, {}, undefined, { range }), 'weekdays')!.value;
    expect(seen([0, 1, 2, 3, 4])).toEqual([0, 1, 2, 3, 4]);
    expect(seen([])).toEqual([0, 1, 3, 4]);
  });

  test('el día que descansa no se vuelve de entreno', () => {
    const items = read([0, 1], focus);
    expect(field(items, 'dayFocus')!.value).toEqual([{ day: 0, groups: ['espalda'] }]);
    expect(field(items, 'weekdays')!.value).toEqual([0, 1]);
  });

  test('dijo cuántos y repartió menos: los que faltan se preguntan', () => {
    const items = read([0, 4], focus, 5);
    expect(field(items, 'daysPerWeek')!.value).toBe(5);
    expect(field(items, 'weekdays')).toMatchObject({ value: [0, 4], always: true });
    expect(field(items, 'dayFocus')!.said).toBe('Lunes: espalda\nViernes: femoral y glúteo');
  });

  test('si los números se contradicen, manda lo que repartió día por día', () => {
    // Dijo dos y se entendieron tres: son los dos que repartió.
    const two = read([0, 2, 4], focus, 2);
    expect(field(two, 'daysPerWeek')!.value).toBe(2);
    expect(field(two, 'weekdays')!.value).toEqual([0, 4]);
    // Dijo tres y repartió cuatro: los nombró uno por uno.
    const four = [0, 1, 2, 6].map((day) => ({ day, groups: ['pecho'] })) as never[];
    const items = read([0, 1, 2, 6], four, 3);
    expect(field(items, 'daysPerWeek')).toMatchObject({ value: 4, said: '4 días' });
    expect(field(items, 'weekdays')!.value).toEqual([0, 1, 2, 6]);
  });

  test('sus días mandan sobre un reparto con nombre', () => {
    const chances = training([0, 2, 4]);
    const split = TRAINING_CASE.find((q) => q.field === 'split')!;
    if (split.kind === 'one') {
      chances.split = { [`o${split.options.findIndex((o) => o.value === 'full-body')}`]: 0.95 };
    }
    expect(field(understand('entreno', chances), 'split')!.value).toBe('full-body');
    expect(field(understand('entreno', chances, {}, undefined, { focus }), 'split')).toBeUndefined();
  });

  test('«las piernas» son tres músculos y caben en el tope', () => {
    const question = TRAINING_CASE.find((q) => q.field === 'priorities')!;
    const at = (value: string) =>
      question.kind === 'any' ? question.options.findIndex((o) => o.value === value) : -1;
    const chances = { [`priorities-${at('pierna')}`]: { si: 0.9 }, [`priorities-${at('glúteos')}`]: { si: 0.8 } };
    expect(field(understand('entreno', chances), 'priorities')!.value).toEqual([
      'cuádriceps',
      'isquiotibiales',
      'glúteos',
    ]);
  });

  test('de lo entendido sale una rutina válida', async () => {
    const day = fc.record({
      day: fc.integer({ min: 0, max: 6 }),
      groups: fc.uniqueArray(fc.constantFrom(...FOCUS_GROUPS), { minLength: 1, maxLength: 3 }),
    });
    await fc.assert(
      fc.property(
        fc.uniqueArray(day, { selector: (d) => d.day, maxLength: 7 }),
        fc.subarray([0, 1, 2, 3, 4, 5, 6]),
        fc.option(fc.integer({ min: 2, max: 6 }), { nil: undefined }),
        (days, weekdays, count) => {
          const items = understand('entreno', training(weekdays, count), {}, undefined, { focus: days });
          const draft = applyCase<Draft>({}, items);
          const answers = toAnswers(draft);
          expect(plannerAnswersSchema.safeParse(answers).error).toBeUndefined();
          // Lo que se le enseña es lo que se usa.
          if (field(items, 'weekdays')?.always === false) {
            expect(answers.dayFocus ?? []).toEqual(field(items, 'dayFocus')?.value ?? []);
          }
        },
      ),
      { numRuns: 300 },
    );
  });
});
