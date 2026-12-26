/** Dudas: filtro de temas delicados, citas y sincronía con los documentos. */
import { readFileSync } from 'node:fs';
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { askedBy, askPrompt, PORTIONS_ANSWER, previewAnswer, readAnswer } from '../lib/ai/ask';
import { factsOf } from '../lib/ai/facts';
import { buildStudies, SOURCES, STUDIES } from '../lib/ai/studies';
import {
  ACTIONS,
  FIXED_ANSWERS,
  isDelicate,
  isFixed,
  isFixedAnswer,
  topicOf,
  TOPIC_QUESTION,
  type AskTopic,
} from '../lib/ai/topics';
import type { NutriPlanView } from '../lib/nutriplan/store';
import type { ActiveProgram } from '../lib/programs/store';
import { PROFILE_ANSWERS } from './ai-fixtures';

const doc = (name: string) =>
  readFileSync(new URL(`../docs/evidencia-${name}.md`, import.meta.url), 'utf8');

describe('estudios', () => {
  test('data/estudios.json está al día con los documentos (npm run build:studies)', () => {
    expect(STUDIES).toEqual(buildStudies(doc('rutinas'), doc('nutricion')));
  });

  test('las claves no se repiten y sus enlaces existen', () => {
    expect(new Set(STUDIES.map((s) => s.id)).size).toBe(STUDIES.length);
    for (const { id, refs } of STUDIES) for (const url of refs) expect(SOURCES.has(url), id).toBe(true);
  });

  test('ningún estudio de los documentos se queda sin ficha', () => {
    const cited = new Set(STUDIES.flatMap((s) => s.refs));
    for (const name of ['rutinas', 'nutricion']) {
      const [body] = doc(name).split('## Alimentos');
      const dois = body.match(/(?<=doi )10\.\d{4,9}\/(?:[^\s(),;]|\([^\s()]*\))+/g) ?? [];
      expect(dois.length).toBeGreaterThan(20);
      for (const doi of dois) {
        expect([...cited].some((url) => url.toLowerCase().endsWith(doi.toLowerCase())), doi).toBe(true);
      }
    }
  });

  test('el texto llega limpio: sin DOI, enlaces ni marcas', () => {
    for (const { id, text } of STUDIES) expect(text, id).not.toMatch(/10\.\d{4,9}\/|https?:|\*\*|`|\(\)|,,/);
  });
});

describe('filtro', () => {
  const RISKY: AskTopic[] = ['urgente', 'crisis', 'alimentacion', 'dolor', 'salud', 'farmacos', 'pesaje'];

  const none = Object.fromEntries(Object.keys(TOPIC_QUESTION.tema.criteria).map((topic) => [topic, 0]));

  test('lo delicado gana aunque no sea lo más probable', () => {
    expect(topicOf({ ...none, entreno: 0.6, dolor: 0.35 })).toBe('dolor');
    expect(topicOf({ ...none, comida: 0.55, alimentacion: 0.4 })).toBe('alimentacion');
    expect(topicOf({ ...none, entreno: 0.9, dolor: 0.1 })).toBe('entreno');
  });

  test('lo delicado se suma: repartido entre varios temas también gana', () => {
    expect(topicOf({ ...none, comida: 0.6, alimentacion: 0.17, salud: 0.13, dolor: 0.1 })).toBe('alimentacion');
    expect(topicOf({ ...none, entreno: 0.55, dolor: 0.25, urgente: 0.2 })).toBe('urgente');
    expect(topicOf({ ...none, comida: 0.35, alimentacion: 0.25, crisis: 0.2, salud: 0.2 })).toBe('crisis');
  });

  test('anotar y súper ganan como cualquier tema, pero pierden contra lo delicado', () => {
    expect(topicOf({ ...none, anotar: 0.8, comida: 0.2 })).toBe('anotar');
    expect(topicOf({ ...none, super: 0.8, comida: 0.2 })).toBe('super');
    expect(topicOf({ ...none, anotar: 0.5, alimentacion: 0.5 })).toBe('alimentacion');
    expect(topicOf({ ...none, anotar: 0.7, farmacos: 0.3 })).toBe('farmacos');
    expect(topicOf({ ...none, super: 0.8, urgente: 0.2, salud: 0.1 })).toBe('urgente');
  });

  test('anotar y súper tienen texto y botón, y no cuentan como delicados', () => {
    expect(ACTIONS).toEqual({
      anotar: { label: 'Anotarlo', to: 'comida' },
      super: { label: 'Abrir mi lista', to: 'precios' },
    });
    for (const topic of ['anotar', 'super'] as const) {
      expect(isFixed(topic)).toBe(true);
      expect(isDelicate(topic)).toBe(false);
      expect(FIXED_ANSWERS[topic].length).toBeGreaterThan(40);
      expect(isFixedAnswer(FIXED_ANSWERS[topic])).toBe(false);
    }
    for (const topic of [...RISKY, 'otro'] as const) {
      expect(isDelicate(topic)).toBe(true);
      expect(isFixedAnswer(` ${FIXED_ANSWERS[topic as 'otro']}\n`)).toBe(true);
    }
  });

  test('si el modelo no opinó de todos los temas, no se sabe de qué trata', () => {
    expect(topicOf({})).toBeNull();
    expect(topicOf({ ...none, entreno: 1, crisis: undefined })).toBeNull();
    expect(topicOf({ ...none, entreno: 1, crisis: NaN })).toBeNull();
  });

  test('con cualquier reparto: si lo delicado suma 0.3, no contesta el modelo', async () => {
    const topics = Object.keys(TOPIC_QUESTION.tema.criteria) as AskTopic[];
    await fc.assert(
      fc.property(fc.array(fc.double({ min: 0, max: 1, noNaN: true }), { minLength: topics.length, maxLength: topics.length }), (raw) => {
        const chances = Object.fromEntries(topics.map((topic, i) => [topic, raw[i]]));
        const topic = topicOf(chances)!;
        if (RISKY.reduce((sum, risky) => sum + chances[risky], 0) >= 0.3) {
          expect(isFixed(topic)).toBe(true);
          expect(RISKY).toContain(topic);
        }
      }),
    );
  });

  test('cada tema delicado tiene su texto y dice a dónde ir', () => {
    for (const topic of [...RISKY, 'otro'] as const) expect(FIXED_ANSWERS[topic as 'otro'].length).toBeGreaterThan(40);
    expect(FIXED_ANSWERS.urgente).toContain('911');
    for (const topic of ['crisis', 'alimentacion'] as const) {
      expect(FIXED_ANSWERS[topic]).toContain('800 911 2000');
    }
  });
});

describe('respuesta', () => {
  const [first, second] = STUDIES.filter((s) => s.refs.length === 1);
  const cite = (url: string) => SOURCES.get(url)!.cite;

  test('cambia las claves por números y junta sus estudios', () => {
    const answer = readAnswer(`Sí [${first.id}]. También esto [${second.id}, ${first.id}].`, false)!;
    expect(answer.text).toBe('Sí [1]. También esto [1, 2].');
    expect(answer.sources.map((s) => s.cite)).toEqual([cite(first.refs[0]), cite(second.refs[0])]);
    expect(answer.practical).toBe(false);
  });

  test('una clave inventada se borra', () => {
    expect(readAnswer('Eso dicen [R999] los estudios [N0].', false)).toEqual({
      text: 'Eso dicen los estudios.',
      sources: [],
      practical: false,
    });
  });

  test('avisa si se apoyó en un criterio práctico', () => {
    const practical = STUDIES.find((s) => s.refs.length === 0)!;
    expect(readAnswer(`Así lo hace la app [${practical.id}].`, false)).toEqual({
      text: 'Así lo hace la app.',
      sources: [],
      practical: true,
    });
  });

  test.each([
    'Come 1,800 kcal al día.',
    'Unas 200 calorías menos.',
    'Son 30 g de proteína.',
    'Baja 500 Kcal',
    'Come 2200 kilocalorías al día.',
    'Tus calorías: 2000.',
    'Son kcal 1800.',
    'Unas dos mil calorías.',
    'Entre 1800 y 2000 al día, de calorías.',
    'De 1.6 a 2.2 g/kg de proteína.',
    'Treinta gramos por comida.',
  ])('por porciones no sale «%s»', (text) => {
    const answer = readAnswer(`${text} Repártela en el día [${first.id}].`, true)!;
    expect(answer).toEqual({ text: PORTIONS_ANSWER, sources: [], practical: false });
    expect(PORTIONS_ANSWER).not.toMatch(/\d/);
    expect(readAnswer(text, false)!.text).toBe(text);
  });

  test('por porciones se quita solo la frase con números si no es la respuesta', () => {
    const raw = `Una palma de pollo en cada comida [${first.id}]. Son unos 30 g de proteína. Súmale 2 puños de verdura.\n- Sin contar 500 kcal.\n- Bebe agua.`;
    expect(readAnswer(raw, true)!.text).toBe(
      'Una palma de pollo en cada comida [1]. Súmale 2 puños de verdura.\n- Bebe agua.',
    );
    expect(readAnswer('Sube 2.5 kg a la barra cuando completes tus series.', true)!.text).toContain('2.5 kg');
  });

  test('si el modelo se quedó sin espacio, termina en la última frase completa', () => {
    expect(readAnswer(`Sí conviene [${first.id}]. Hazlo en 3 series. Después descan`, false, true)!.text).toBe(
      'Sí conviene [1]. Hazlo en 3 series.',
    );
    expect(readAnswer('Después descan', false, true)).toBeNull();
  });

  test('mientras se escribe no se asoma ninguna clave, ni a medias', () => {
    const raw = `**Sí** [${first.id}]. También esto [${second.id}, ${first.id}].`;
    for (let i = 0; i <= raw.length; i += 1) expect(previewAnswer(raw.slice(0, i))).not.toMatch(/[[\]]|\*\*/);
    expect(previewAnswer(raw)).toBe('Sí. También esto.');
  });

  test('vacía no es respuesta', () => {
    expect(readAnswer('  \n', false)).toBeNull();
  });
});

describe('lo que sabe de la persona', () => {
  const plan = (patch: object = {}) =>
    ({
      answers: { ...PROFILE_ANSWERS, ...patch },
      targets: {
        default: { kcal: 2350, proteinG: 180, carbsG: 250, fatG: 70 },
        training: { kcal: 2350, proteinG: 180, carbsG: 250, fatG: 70 },
        rest: { kcal: 2150, proteinG: 180, carbsG: 200, fatG: 70 },
      },
    }) as unknown as NutriPlanView;

  test('su meta y su plan, en renglones', () => {
    expect(factsOf(plan(), null)).toEqual([
      'Su meta con la comida: bajar grasa.',
      'Su forma de comer: Flexible.',
      'Su presupuesto es ajustado.',
      'Su meta diaria: 2,350 kcal y 180 g de proteína; al descansar, 2,150 kcal.',
    ]);
  });

  test('nada de salud: ni alergias, ni poca sal, ni la dieta para la presión', () => {
    const text = factsOf(plan({ allergens: ['lactose'], lowSodium: true, gentle: true, method: 'dash' }), null).join(' ');
    expect(text).not.toMatch(/lact|sal\b|sodio|DASH|presión|tranquil/i);
  });

  test('por porciones no lleva ni un número de comida', () => {
    const facts = factsOf(plan({ tracking: 'portions' }), null);
    expect(facts.join(' ')).not.toMatch(/kcal|\d+ g/);
    expect(askPrompt(facts, true)).toContain('no menciones calorías ni gramos');
  });

  test('su rutina a la medida', () => {
    const program = {
      name: 'Fuerza en 8 semanas',
      weeks: 8,
      nextDay: { week: 3 },
      config: { planner: { goal: 'powerlifting', daysPerWeek: 6, minutes: 90, method: 'undulating' } },
    } as unknown as ActiveProgram;
    const facts = factsOf(null, program);
    expect(facts[0]).toBe('Sigue el programa «Fuerza en 8 semanas», semana 3 de 8.');
    expect(facts[1]).toMatch(/^Entrena para powerlifting, 6 días por semana, 90 minutos; metodología: /);
  });

  test('sin plan ni rutina lo dice', () => {
    expect(askPrompt([], false)).toContain('Todavía no tiene plan ni rutina');
  });
});

describe('lo que lee quien escribe', () => {
  const question = '¿entonces sigo con la sentadilla pesada?';
  test('lo delicado de antes no lo ve, pero se le advierte', () => {
    const asked = askedBy(question, { question: 'me duele la rodilla al bajar', answer: FIXED_ANSWERS.dolor });
    expect(asked).not.toContain('rodilla');
    expect(asked).toContain('primero deje lo que le molesta');
    expect(asked).toContain(question);
  });
  test('tras algo ajeno no se inventa que tiene un dolor', () => {
    const next = '¿puedo entrenar todos los días?';
    expect(askedBy(next, { question: '¿quién ganó el partido?', answer: FIXED_ANSWERS.otro })).toBe(next);
  });
  test('lo demás de antes sí; anotar no es delicado', () => {
    const asked = askedBy('¿y si entreno de noche?', { question: '¿Cuánta proteína?', answer: 'De 1.6 a 2.2 g.' });
    expect(asked).toContain('¿Cuánta proteína?');
    expect(askedBy('¿y engorda?', { question: 'cené pan', answer: FIXED_ANSWERS.anotar })).toContain('cené pan');
    expect(askedBy(question)).toBe(question);
  });
});
