/** Contar su caso: de lo que decide el modelo a respuestas del cuestionario. */
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import {
  caseNumbers,
  caseQuestions,
  listPrompt,
  readLists,
  understand,
} from '../lib/ai/case';
import { EATING_CASE, TRAINING_CASE, type CaseQuestion } from '../lib/ai/case-questions';
import { answeredSteps, applyCase, type CaseKind, type Understood } from '../lib/ai/understood';
import * as Nutri from '../lib/nutriplan/draft';
import { POOL as FOODS } from '../lib/nutriplan/pool';
import * as Plan from '../lib/planner/draft';
import { POOL as EXERCISES } from '../lib/planner/pool';
import { nutriAnswersSchema } from '../lib/validation/nutriplan';
import { plannerAnswersSchema } from '../lib/validation/planner';

const CASES: Record<CaseKind, CaseQuestion[]> = { comida: EATING_CASE, entreno: TRAINING_CASE };
const KINDS: CaseKind[] = ['comida', 'entreno'];

/** Lo que diría el modelo si estuviera seguro de esas respuestas. */
function sure(kind: CaseKind, answers: Record<string, unknown>) {
  const chances: Record<string, Record<string, number>> = {};
  for (const question of CASES[kind]) {
    const wanted = answers[question.field];
    if (wanted === undefined) continue;
    if (question.kind === 'one') {
      const at = question.options.findIndex((option) => option.value === wanted);
      chances[question.field] = { [`o${at}`]: 0.97, nada: 0.03 };
    } else if (question.kind === 'any') {
      question.options.forEach((option, i) => {
        const on = (wanted as unknown[]).includes(option.value);
        chances[`${question.field}-${i}`] = { si: on ? 0.95 : 0.02 };
      });
    }
  }
  return chances;
}
const value = (items: Understood[], field: string) => items.find((i) => i.field === field)?.value;

describe('preguntas', () => {
  test.each(KINDS)('%s: cada paso existe en su cuestionario', (kind) => {
    const all = (goal: string) =>
      kind === 'comida'
        ? Nutri.stepsFor({ goal: goal as 'lose', trainingDays: 4, caffeine: 'some', method: 'flexible' })
        : Plan.stepsFor({ goal: goal as 'powerlifting', focus: 'squat', equipment: 'gym' });
    const steps = new Set(
      (kind === 'comida' ? ['lose', 'maintain'] : ['powerlifting', 'hypertrophy']).flatMap((goal) =>
        all(goal).map((s) => String(s.id)),
      ),
    );
    for (const question of CASES[kind]) expect(steps, question.field).toContain(question.step);
  });

  test('salud, conteo de calorías y seguridad no se le preguntan al modelo', () => {
    const steps = [...EATING_CASE, ...TRAINING_CASE].map((q) => q.step);
    for (const step of ['safety', 'counting', 'body-fat']) expect(steps).not.toContain(step);
  });

  test('alergias y molestias se marcan, pero la pregunta se hace', () => {
    for (const field of ['allergens', 'soreAreas']) {
      const question = [...EATING_CASE, ...TRAINING_CASE].find((q) => q.field === field);
      expect(question).toMatchObject({ always: true });
    }
  });

  test.each(KINDS)('%s: toda pregunta se puede contestar «no lo dice»', (kind) => {
    for (const question of Object.values(caseQuestions(kind, 'soy hombre'))) {
      if (question.type === 'choice') expect(question.criteria).toHaveProperty('nada');
    }
    expect(Object.keys(caseNumbers(kind)).length).toBeGreaterThan(0);
  });
});

describe('lo que se da por entendido', () => {
  test('solo lo que tiene probabilidad alta', () => {
    const items = understand('comida', {
      goal: { o0: 0.98, nada: 0.02 },
      budget: { o0: 0.55, nada: 0.45 },
      sex: { o0: 0.82, nada: 0.18 },
      'obstacles-0': { si: 0.9 },
      'obstacles-1': { si: 0.4 },
    });
    expect(items.map((i) => i.field)).toEqual(['goal', 'obstacles']);
    expect(items[0]).toMatchObject({ label: 'Objetivo', said: 'Bajar grasa', value: 'lose', always: false });
    expect(items[1].value).toEqual(['hunger']);
  });

  test('sin nada claro no inventa', () => {
    for (const kind of KINDS) expect(understand(kind, {})).toEqual([]);
  });

  test('un número fuera de lo posible no pasa; los demás se confirman', () => {
    const items = understand('comida', {}, { ageText: 27, heightText: 17, weightText: 82.5, goalWeightText: null });
    expect(items.map((i) => [i.field, i.value, i.said, i.always])).toEqual([
      ['ageText', '27', '27 años', true],
      ['weightText', '82.5', '82.5 kg', true],
    ]);
  });

  test('las listas con tope se quedan con lo más seguro', () => {
    const chances = Object.fromEntries([0.8, 0.95, 0.75, 0.9].map((si, i) => [`priorities-${i}`, { si }]));
    expect(value(understand('entreno', chances), 'priorities')).toEqual(['espalda', 'bíceps', 'pecho']);
  });

  test('la edad de la rutina se vuelve rango y ya no se pregunta', () => {
    for (const [age, range] of [[17, 'under-18'], [18, '18-39'], [40, '40-59'], [60, '60-plus']] as const) {
      expect(understand('entreno', {}, { age })[0]).toMatchObject({ value: range, always: false });
    }
  });
});

describe('lo que se contradice se pregunta', () => {
  test('tres días con nombre dicen cuántos días son', () => {
    const items = understand('entreno', sure('entreno', { weekdays: [0, 2, 4] }));
    expect(value(items, 'daysPerWeek')).toBe(3);
    expect(answeredSteps(items).sort()).toEqual(['days', 'weekdays']);
  });

  test('si los días no cuadran con la cantidad, no se marcan', () => {
    const items = understand('entreno', sure('entreno', { weekdays: [0, 2], daysPerWeek: 4 }));
    expect(value(items, 'weekdays')).toBeUndefined();
    expect(value(items, 'daysPerWeek')).toBe(4);
  });

  test('una división que no cabe en sus días se pregunta', () => {
    const split = (daysPerWeek: number) =>
      value(understand('entreno', sure('entreno', { split: 'push-pull-legs', daysPerWeek })), 'split');
    expect(split(6)).toBe('push-pull-legs');
    expect(split(4)).toBeUndefined();
  });

  test('powerlifting sin barra: se pregunta dónde entrena', () => {
    const place = (goal: string) =>
      value(understand('entreno', sure('entreno', { goal, equipment: 'dumbbells' })), 'equipment');
    expect(place('hypertrophy')).toBe('dumbbells');
    expect(place('powerlifting')).toBeUndefined();
  });

  test('quien no entrena no tiene hora de entreno', () => {
    const items = understand('comida', sure('comida', { trainingDays: 0, trainTime: 'night' }));
    expect(items.map((i) => i.field)).toEqual(['trainingDays']);
  });
});

describe('alimentos y ejercicios', () => {
  const at = (slug: string) => FOODS.findIndex((f) => f.slug === slug) + 1;

  const ex = (name: string) => EXERCISES.findIndex((e) => e.name === name) + 1;

  test('pasa los números a su nombre', () => {
    const reply = `no|brócoli|${at('brocoli-cocido')}, 9999\nsí|aguacates|${at('aguacate-hass')}`;
    const lists = readLists('comida', reply, 'Odio el BROCOLI y me encanta el aguacate');
    expect(lists).toEqual({ excluded: ['brocoli-cocido'], favorites: ['aguacate-hass'] });
    const items = understand('comida', {}, {}, lists);
    expect(items.map((i) => [i.label, i.said, i.step, i.always])).toEqual([
      ['No comes', 'Brócoli', 'foods', true],
      ['Te gusta', 'Aguacate', 'foods', true],
    ]);
  });

  test('si sale en las dos, gana que no lo come', () => {
    const n = at('brocoli-cocido');
    expect(readLists('comida', `si|brócoli|${n}\nno|brócoli|${n}`, 'el brócoli ni me gusta ni lo como')).toEqual({
      excluded: ['brocoli-cocido'],
      favorites: [],
    });
  });

  test('sin las palabras de la persona no se marca nada', () => {
    const reply = `no|pescado|${at('tilapia-cocida')}\nno||${at('huevo-pochado')}`;
    expect(readLists('comida', reply, 'Quiero bajar de peso')).toEqual({ excluded: [], favorites: [] });
    expect(readLists('comida', reply, 'No como pescado').excluded).toEqual(['tilapia-cocida']);
  });

  test.each([
    ['entreno', 'Tengo 45 años y me molesta la rodilla', 'no|la rodilla|'],
    ['entreno', 'Quiero que me crezca la espalda y los hombros', 'sí|espalda y hombros|'],
    ['entreno', 'Prefiero las máquinas y no hay polea', 'sí|las máquinas|'],
    ['comida', 'Soy vegetariana', 'no|vegetariana|'],
    ['comida', 'Soy intolerante a la lactosa', 'no|intolerante a la lactosa|'],
  ] as const)('%s: «%s» no es un gusto', (kind, said, row) => {
    expect(readLists(kind, `${row}1, 2, 3`, said)).toEqual({ excluded: [], favorites: [] });
  });

  test('con sus nombres de aquí', () => {
    const prompt = listPrompt('entreno');
    expect(prompt).toContain(`${ex('Push-up')} Push-up (lagartija)`);
    expect(prompt).toContain(`${ex('Zancada inversa')} Zancada inversa (desplante)`);
    expect(readLists('entreno', `no|lagartijas|${ex('Push-up')}`, 'Odio las lagartijas').excluded).toEqual([
      EXERCISES[ex('Push-up') - 1].slug,
    ]);
  });

  test('el sexo solo se pregunta si lo menciona', () => {
    expect(caseQuestions('comida', 'Mi esposa quiere bajar de peso')).not.toHaveProperty('sex');
    expect(caseQuestions('comida', 'Soy Mujer, 34 años')).toHaveProperty('sex');
    expect(caseQuestions('comida', 'Tengo 34 años')).toHaveProperty('goal');
  });

  test('cómo llevar la cuenta se confirma: antes se pregunta si contar le angustia', () => {
    expect(EATING_CASE.find((q) => q.field === 'tracking')).toMatchObject({ always: true });
  });

  test('«nada» o cualquier otra cosa deja las listas vacías', () => {
    for (const text of ['nada', '', 'No sabría decir 3 cosas', 'no|sentadillas', '|||', 'quizá|sentadillas|1']) {
      expect(readLists('entreno', text, 'sentadillas')).toEqual({ excluded: [], favorites: [] });
    }
  });

  test('la lista lleva todo lo que se puede marcar', () => {
    expect(listPrompt('comida')).toContain(`${FOODS.length} ${FOODS.at(-1)!.name}`);
    expect(listPrompt('entreno')).toContain(`${EXERCISES.length} ${EXERCISES.at(-1)!.name}`);
  });
});

describe('pasarlo al cuestionario', () => {
  test('suma alergias y gustos a lo que ya había; lo demás lo cambia', () => {
    const draft = { goal: 'gain', allergens: ['egg'], favorites: ['brocoli-cocido', 'manzana'], obstacles: ['money'] };
    const item = (field: string, v: unknown): Understood => ({ field, step: field, label: '', said: '', value: v, always: false });
    expect(
      applyCase(draft, [
        item('goal', 'lose'),
        item('allergens', ['lactose']),
        item('excluded', ['brocoli-cocido']),
        item('obstacles', ['time']),
      ]),
    ).toEqual({
      goal: 'lose',
      allergens: ['egg', 'lactose'],
      excluded: ['brocoli-cocido'],
      favorites: ['manzana'],
      obstacles: ['time'],
    });
  });

  test('las marcas van juntas y no borran las que ya estaban', () => {
    const items = understand('entreno', {}, { squat: 180, deadlift: 220 });
    expect(applyCase({ maxes: { 'bench-press': '120' } }, items)).toEqual({
      maxes: { squat: '180', 'bench-press': '120', deadlift: '220' },
    });
    expect(answeredSteps(items)).toEqual([]);
  });

  // Cualquier respuesta que el modelo pueda dar arma un cuestionario que el servidor acepta.
  const anyAnswers = (kind: CaseKind) =>
    fc.record(
      Object.fromEntries(
        CASES[kind].flatMap((q) =>
          q.kind === 'number'
            ? []
            : [
                [
                  q.field,
                  q.kind === 'one'
                    ? fc.constantFrom(...q.options.map((o) => o.value))
                    : fc.subarray(q.options.map((o) => o.value), { minLength: 1 }),
                ],
              ],
        ),
      ),
      { requiredKeys: [] },
    );

  test('comida: lo entendido siempre es válido', async () => {
    await fc.assert(
      fc.property(anyAnswers('comida'), (answers) => {
        const items = understand('comida', sure('comida', answers), { ageText: 30, heightText: 170, weightText: 80 });
        const draft = applyCase<Nutri.Draft>({}, items);
        const parsed = nutriAnswersSchema.safeParse(Nutri.toAnswers(draft));
        expect(parsed.error?.issues ?? []).toEqual([]);
      }),
      { numRuns: 300 },
    );
  });

  test('entreno: lo entendido siempre es válido', async () => {
    await fc.assert(
      fc.property(anyAnswers('entreno'), (answers) => {
        const items = understand('entreno', sure('entreno', answers), { squat: 100, 'bench-press': 80, deadlift: 120, age: 30 });
        const draft = applyCase<Plan.Draft>({}, items);
        const parsed = plannerAnswersSchema.safeParse(Plan.toAnswers(draft));
        expect(parsed.error?.issues ?? []).toEqual([]);
      }),
      { numRuns: 300 },
    );
  });
});
