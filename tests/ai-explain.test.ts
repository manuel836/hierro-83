/** El plan en corto: qué se manda y qué se deja enseñar. */
import { describe, expect, test } from 'vitest';
import { explainPrompt, planBrief, readExplained, type PlanBrief } from '../lib/ai/explain';
import { buildNutriPlan, startState } from '../lib/nutriplan/plan';
import type { NutriPlanView } from '../lib/nutriplan/store';
import type { NutriAnswers } from '../lib/nutriplan/types';
import { profile, TODAY } from './nutriplan-menus';

function brief(over: Partial<NutriAnswers> = {}, change: (view: NutriPlanView) => void = () => {}) {
  const answers = profile(over);
  const built = buildNutriPlan(answers, { today: TODAY });
  const view = { answers, state: startState(built, TODAY), targets: built.targets } as unknown as NutriPlanView;
  change(view);
  return planBrief(view, TODAY);
}
const all = (...args: Parameters<typeof brief>) => brief(...args).lines.join('\n');
const say = (meta: string, porque = 'Porque sí.', fijate = 'En la proteína.') => `meta | ${meta}\nporque | ${porque}\nfijate | ${fijate}`;

describe('lo que se manda', () => {
  test('su meta, lo que gasta y sus cantidades', () => {
    expect(all({ goal: 'lose', tracking: 'macros' })).toMatch(/Come [\d,]+ kcal al día[^]*Gasta unas [\d,]+ kcal[^]*Proteína: \d+ g al día[^]*Carbohidrato: \d+ g/);
  });

  test('hacia dónde va su peso', () => {
    expect(all({ goal: 'lose' })).toMatch(/Puede esperar bajar cerca de/);
    expect(brief({ goal: 'lose' }).heading).toBe('down');
    expect(all({ goal: 'gain' })).toMatch(/Puede esperar subir cerca de/);
    expect(all({ goal: 'maintain' })).not.toMatch(/kg/);
  });

  test('en descanso de la dieta no habla de recorte ni de mínimos', () => {
    const text = all({ goal: 'lose' }, (view) => {
      view.state = { ...view.state, break: { until: '2027-01-20', resume: view.targets } } as NutriPlanView['state'];
      view.targets = { ...view.targets, default: { ...view.targets.default, kcal: view.state.maintenance } };
    });
    expect(text).toMatch(/descanso de la dieta/);
    expect(text).not.toMatch(/margen|kg|mínimo|bajar cerca/);
  });

  test.each<Partial<NutriAnswers>>([
    { method: 'dash', age: 68, goal: 'maintain', allergens: ['milk'], lowSodium: true },
    { diet: 'vegan', allergens: ['soy'] },
    { goal: 'lose', weightKg: 60, heightCm: 175 },
    { cardio: 'high' } as Partial<NutriAnswers>,
  ])('nada de salud, edad, cuerpo ni alergias (%#)', (over) => {
    expect(all(over)).not.toMatch(/riñón|presión|DASH|\bsal\b|alergia|diabetes|por kilo|talla|cardio|años|segur|soya/i);
  });

  test('por porciones van sus porciones y ni una caloría', () => {
    const portions = brief({ tracking: 'portions' });
    expect(portions.lines.join('\n')).toMatch(/palmas de proteína/);
    expect(portions.lines.join('\n')).not.toMatch(/kcal|\d g\b/);
    expect(portions.spends).toBeNull();
    expect(explainPrompt(true)).toMatch(/no menciones calorías ni gramos/);
  });
});

describe('lo que se enseña', () => {
  const plan: PlanBrief = {
    lines: ['Come 2,270 kcal al día.', 'Gasta unas 2,960 kcal al día.', 'Puede esperar bajar cerca de 0.45 kg por semana.', 'Proteína: 180 g.', 'En 4 comidas.'],
    spends: 2960,
    heading: 'down',
  };
  const first = (text: string, noNumbers = false) => readExplained(say(`Vas sin prisa. ${text}`), plan, noNumbers)![0].text;

  test('tres partes con los títulos de la app, con acentos o sin ellos', () => {
    expect(readExplained('Meta | Comes 2,270 kcal.\n**porque** | Porque sí.\nfíjate | En la proteína.', plan, false)).toEqual([
      { title: 'Qué busca tu plan', text: 'Comes 2,270 kcal.' },
      { title: 'Por qué esas cantidades', text: 'Porque sí.' },
      { title: 'En qué fijarte', text: 'En la proteína.' },
    ]);
  });

  test.each([
    'Comes 2270 calorías al día.',
    'Gastas 2,960 kcal.',
    'Bajas 0.45 kg por semana.',
    'Reparte tus 180 gramos en 4 veces.',
    'Pierdes 0.45 kilos cada semana.',
  ])('es del plan: %s', (text) => {
    expect(first(text)).toBe(`Vas sin prisa. ${text}`);
  });

  test.each([
    ['otra cifra', 'Comes 2,000 kcal.'],
    ['lo que gasta como si fuera su meta', 'Tu meta es comer 2,960 kcal.'],
    ['otra unidad', 'Comes 180 kcal de proteína.'],
    ['un ritmo que no es', 'Bajarás 45 kg por semana.'],
    ['otro plazo', 'Bajas 0.45 kg al mes.'],
    ['al revés', 'Puedes subir cerca de 0.45 kg por semana.'],
    ['con letra', 'Bajarás diez kilos en un mes.'],
    ['salud', 'Cuida tu corazón.'],
    ['hipertensión', 'Sirve si tienes hipertensión.'],
    ['alergias', 'Sin tus alergias.'],
  ])('no pasa %s', (_, text) => {
    expect(first(text)).toBe('Vas sin prisa.');
  });

  test('por porciones no pasan calorías ni gramos', () => {
    expect(first('Comes 2,270 kcal.', true)).toBe('Vas sin prisa.');
  });

  test.each(['', 'meta | Hola.', say('En 99 días llegas.')])('incompleto no se enseña: %s', (raw) => {
    expect(readExplained(raw, plan, false)).toBeNull();
  });

  test('si se cortó a media frase, tampoco', () => {
    expect(readExplained(say('Hola.', 'Porque sí.', 'Y recuerda que nunca debes'), plan, false, true)).toBeNull();
  });
});
