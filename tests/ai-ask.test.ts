/** Dudas: filtro de temas delicados, citas y sincronía con los documentos. */
import { readFileSync } from 'node:fs';
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { askPrompt, previewAnswer, readAnswer } from '../lib/ai/ask';
import { factsOf } from '../lib/ai/facts';
import { buildStudies, SOURCES, STUDIES } from '../lib/ai/studies';
import { FIXED_ANSWERS, isFixed, topicOf, TOPIC_QUESTION, type AskTopic } from '../lib/ai/topics';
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

  test('lo delicado gana aunque no sea lo más probable', () => {
    expect(topicOf({ entreno: 0.6, dolor: 0.35 })).toBe('dolor');
    expect(topicOf({ comida: 0.55, alimentacion: 0.4 })).toBe('alimentacion');
    expect(topicOf({ entreno: 0.9, dolor: 0.1 })).toBe('entreno');
  });

  test('con cualquier reparto: si algo delicado llega a 0.3, no contesta el modelo', () => {
    const topics = Object.keys(TOPIC_QUESTION.tema.criteria) as AskTopic[];
    fc.assert(
      fc.property(fc.array(fc.double({ min: 0, max: 1, noNaN: true }), { minLength: topics.length, maxLength: topics.length }), (raw) => {
        const chances = Object.fromEntries(topics.map((topic, i) => [topic, raw[i]]));
        const topic = topicOf(chances);
        if (RISKY.some((risky) => chances[risky] >= 0.3)) {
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

  test('por porciones, una respuesta con calorías o gramos no sale', () => {
    for (const text of ['Come 1,800 kcal al día.', 'Unas 200 calorías menos.', 'Son 30 g de proteína.', 'Baja 500 Kcal']) {
      expect(readAnswer(text, true), text).toBeNull();
      expect(readAnswer(text, false)).not.toBeNull();
    }
    expect(readAnswer('Una palma de pollo y 2 puños de verdura, 3 veces al día.', true)).not.toBeNull();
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
