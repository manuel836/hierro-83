/**
 * ¿Entiende un caso contado con palabras de aquí? Con los modelos de verdad.
 *   npm run eval:ai -- case -t comida
 *   npm run eval:ai -- case -t entreno
 *   npm run eval:ai -- case -t reparto
 */
import { expect, it } from 'vitest';
import {
  caseNumbers,
  caseQuestions,
  listPrompt,
  readLists,
  understand,
} from '../lib/ai/case';
import { DAYS_PROMPT, rangeOf, readDays, saysDays } from '../lib/ai/days';
import { chat, decide, extractNumbers, HOW } from '../lib/ai/models';
import type { CaseKind } from '../lib/ai/understood';
import { focusName } from '../lib/planner/focus';

/** Campo → valor esperado (undefined: que no salga); en las listas, lo que al menos debe traer. */
type Want = Record<string, unknown>;

const EATING: [string, Want][] = [
  ['Quiero bajar de 90 a 83 kilos para competir en julio. Tengo 27 años y mido 1.74. Entreno 6 días a la semana y trabajo de pie todo el día. No como pescado.', { goal: 'lose', weightText: '90', goalWeightText: '83', ageText: '27', heightText: '174', trainingDays: 6, job: 'standing', excluded: ['tilapia-cocida', 'atun-agua-lata', 'salmon-silvestre-cocido'] }],
  ['Soy mujer, 34 años, quiero ganar músculo. Voy al gym 4 días, una hora, saliendo del trabajo como a las 7 de la noche. Soy vegetariana e intolerante a la lactosa.', { excluded: undefined, goal: 'gain', sex: 'female', ageText: '34', trainingDays: 4, trainingMinutes: 60, trainTime: 'night', diet: 'vegetarian', allergens: ['lactose'] }],
  ['la neta como en la calle casi diario porque no tengo tiempo de cocinar, y me echo dos cocas al día', { eatingOut: 'often', cooking: 'none', sugaryDrinks: 'many', obstacles: ['time'] }],
  ['Trabajo en oficina, duermo como 5 horas y tomo tres cafés para aguantar. En las noches me da muchísima hambre. Tomo creatina desde hace un año.', { job: 'sitting', sleep: 'less-6', caffeine: 'many', hungry: 'night', supplements: ['creatine'] }],
  ['Ando corto de dinero, pero sí cocino en mi casa. Me encanta el aguacate y odio el brócoli.', { budget: 'tight', cooking: 'cook', favorites: ['aguacate-hass'], excluded: ['brocoli-cocido'] }],
  ['Mi esposa quiere bajar de peso pero yo quiero subir. Entreno en la tarde. No quiero estar contando calorías.', { sex: undefined, goal: 'gain', trainTime: 'evening', tracking: 'portions' }],
  ['Vengo de tres meses a dieta y ya me estanqué. Como cinco veces al día contando colaciones. No tomo alcohol ni refresco.', { dietedWeeks: 12, meals: 5, alcohol: 'none', sugaryDrinks: 'none' }],
  ['soy alérgico al cacahuate y al camarón, no soporto el hígado y me fascinan los mangos', { excluded: ['cacahuate-tostado-sin-sal', 'camaron-cocido'], favorites: ['mango'] }],
  ['Hola, no sé ni por dónde empezar, ayúdame por favor', {}],
];

const TRAINING: [string, Want][] = [
  ['Hago powerlifting, llevo 6 años. Sentadilla 180, banca 120 y peso muerto 220 en sumo. Quiero subir la banca. Entreno 6 días, hora y media.', { goal: 'powerlifting', experience: 'advanced', squat: '180', 'bench-press': '120', deadlift: '220', deadliftStyle: 'sumo', focus: 'bench-press', daysPerWeek: 6, minutes: 90 }],
  ['Quiero que me crezcan la espalda y los hombros. Tengo un año en el gym y voy lunes, miércoles y viernes, 45 minutos máximo.', { favorites: undefined, goal: 'hypertrophy', experience: 'early', priorities: ['espalda', 'hombros'], weekdays: [0, 2, 4], daysPerWeek: 3, minutes: 45 }],
  ['Entreno en mi casa con mancuernas, apenas empiezo. Tengo 45 años y me molesta la rodilla.', { excluded: undefined, equipment: 'dumbbells', experience: 'new', age: '40-59', soreAreas: ['knee'] }],
  ['En mi gimnasio no hay prensa ni polea. Me chocan las sentadillas búlgaras y prefiero las máquinas. Estoy bajando de peso.', { excluded: ['bulgarian-split-squat'], favorites: undefined, equipment: 'gym', missingStations: ['leg-press', 'cable'], tools: 'machines', phase: 'deficit' }],
  ['Antes entrenaba 6 días pero ahorita solo puedo 3, por el trabajo que está pesadísimo. Duermo 6 horas y media. Corro los domingos.', { daysPerWeek: 3, stress: 'high', sleep: '6-7', otherSport: 'light' }],
  ['Odio los desplantes y las lagartijas, me encanta el peso muerto y las dominadas', { excluded: ['push-up', 'reverse-lunge'], favorites: ['deadlift', 'pull-up'] }],
  ['quiero ponerme mamado', { goal: 'hypertrophy' }],
];

/** Qué entrena cada día, de lunes a domingo; vacío: no lo dijo. */
const SHARED: [string, string[]][] = [
  ['llevo tres años me gusta entrenar de martes a domingo menos el jueves también me gusta mucho el hombro pero hago martes espalda miércoles pecho viernes pierna enfocada en glúteo y domingo pierna enfocada en sentadilla', ['', 'espalda', 'pecho', '', 'glúteo', '', 'cuádriceps']],
  ['Lunes y jueves pecho con tríceps, martes y viernes espalda y bíceps, y el miércoles pierna. Una hora cada día.', ['pecho y tríceps', 'espalda y bíceps', 'pierna', 'pecho y tríceps', 'espalda y bíceps', '', '']],
  ['pecho el lunes, espalda el martes, el jueves pierna y los viernes hombro y brazo. Fines de semana descanso', ['pecho', 'espalda', '', 'pierna', 'hombros y brazos', '', '']],
  ['Antes hacía lunes pecho y martes espalda, pero ahora solo puedo tres días: lunes, miércoles y viernes. Quiero más pierna.', ['', '', '', '', '', '', '']],
  ['Lunes torso sin hombro, miércoles pierna pero sin glúteo, y el viernes hombro y brazo. Trabajo de lunes a viernes.', ['pecho, espalda y brazos', '', 'cuádriceps, femoral y pantorrilla', '', 'hombros y brazos', '', '']],
  ['El sábado es mi día de pierna y no lo cambio. Entre semana puedo martes y jueves, ahí ponme lo que quieras.', ['', '', '', '', '', 'pierna', '']],
  ['Quiero que me crezca la espalda. Los domingos corro 10 km y entre semana voy lunes, miércoles y viernes.', ['', '', '', '', '', '', '']],
];

const LIVE = { timeoutMs: 40_000, ...HOW.copy };

async function measure(kind: CaseKind, cases: [string, Want][]) {
  let right = 0;
  let total = 0;
  let extra = 0;
  const report = await Promise.all(
    cases.map(async ([text, want]) => {
      const [chances, numbers, lists] = await Promise.all([
        decide(text, caseQuestions(kind, text), { ...LIVE, ...HOW.case }),
        extractNumbers(text, caseNumbers(kind), LIVE),
        chat({ system: listPrompt(kind), user: text, maxTokens: 300 }, LIVE),
      ]);
      const got = understand(kind, chances, numbers, readLists(kind, lists.text, text), {
        range: rangeOf(text),
      });
      const fits = (field: string, value: unknown) => {
        const seen = got.find((item) => item.field === field)?.value;
        return Array.isArray(value)
          ? value.every((v) => (seen as unknown[] | undefined)?.includes(v))
          : seen === value;
      };
      const missing = Object.entries(want).filter(([field, value]) => !fits(field, value));
      const more = got.filter((item) => !(item.field in want));
      total += Object.keys(want).length;
      right += Object.keys(want).length - missing.length;
      extra += more.length;
      return missing.length || more.length
        ? `■ ${text.slice(0, 90)}\n   faltó: ${missing.map(([f, v]) => `${f}=${JSON.stringify(v)} (salió ${JSON.stringify(got.find((i) => i.field === f)?.value)})`).join(', ') || '—'}\n   de más: ${more.map((i) => `${i.label}: ${i.said}`).join(' · ') || '—'}`
        : '';
    }),
  );
  console.log(`${report.filter(Boolean).join('\n')}\n${kind}: ${right}/${total} bien, ${extra} de más`);
  expect(right / total).toBeGreaterThanOrEqual(0.85);
}

it('comida', () => measure('comida', EATING));
it('entreno', () => measure('entreno', TRAINING));
it('reparto', async () => {
  const wrong = await Promise.all(
    SHARED.map(async ([text, want]) => {
      expect(saysDays(text)).toBe(true);
      const reply = await chat({ system: DAYS_PROMPT, user: text, maxTokens: 200 }, LIVE);
      const got = want.map((_, day) => {
        const found = readDays(reply.text, text).find((f) => f.day === day);
        return found ? focusName(found.groups) : '';
      });
      return got.join('|') === want.join('|') ? '' : `■ ${text.slice(0, 80)}\n   ${got.join(' | ')}\n   ${reply.text}`;
    }),
  );
  console.log(`${wrong.filter(Boolean).join('\n')}\nreparto: ${wrong.filter((w) => !w).length}/${SHARED.length} bien`);
  expect(wrong.filter(Boolean)).toEqual([]);
});
