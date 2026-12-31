/** Qué se pregunta en la revisión única y a dónde va cada respuesta. */
import { describe, expect, test } from 'vitest';
import { hadTrouble, missing, questionsFor, toNutrition, toTraining } from '../lib/weekly/ask';
import type { WeekAnswers } from '../lib/weekly/types';

const all: WeekAnswers = {
  energy: 'poor',
  sleep: 'fair',
  motivation: 'low',
  strength: 'up',
  stillSore: ['pecho'],
  pain: [{ area: 'knee', level: 4 }],
  timeOk: false,
  adherence: 'half',
  hunger: 'high',
  obstacle: 'weekends',
  waterShift: true,
  signs: ['dizzy'],
};

describe('las preguntas', () => {
  test('juntas son once: lo que ya dicen sus series no se pregunta', () => {
    expect(questionsFor({ training: true, nutrition: { weighs: true }, strength: 'same', sleep: null })).toEqual([
      'energy', 'sleep', 'motivation', 'sore', 'pain', 'time', 'adherence', 'hunger', 'obstacle', 'scale', 'signs',
    ]);
  });

  test('cada quien ve solo su mitad', () => {
    expect(questionsFor({ training: true, nutrition: null, strength: null, sleep: null })).toEqual([
      'energy', 'sleep', 'motivation', 'sore', 'pain', 'time',
    ]);
    expect(questionsFor({ training: false, nutrition: { weighs: false }, strength: null, sleep: null })).toEqual([
      'energy', 'strength', 'adherence', 'hunger', 'obstacle', 'signs',
    ]);
  });

  test('lo que estorbó se pregunta solo si algo costó', () => {
    expect(hadTrouble({ adherence: 'most', hunger: 'ok' })).toBe(false);
    expect(hadTrouble({ adherence: 'little' })).toBe(true);
    expect(hadTrouble({ adherence: 'most', hunger: 'high' })).toBe(true);
    expect(hadTrouble({})).toBe(false);
  });

  test('faltan las que no contestó, también si algo le dolió: callarlo no es decir que no', () => {
    const ask = questionsFor({ training: true, nutrition: { weighs: true }, strength: null, sleep: null });
    expect(missing(ask, {})).toEqual([
      'energy', 'sleep', 'motivation', 'strength', 'sore', 'pain', 'time', 'adherence', 'hunger', 'scale', 'signs',
    ]);
    expect(missing(ask, { ...all, obstacle: undefined })).toEqual(['obstacle']);
    expect(missing(ask, { ...all, adherence: 'most', hunger: 'ok', obstacle: undefined })).toEqual([]);
    // «No» y «nada» también son respuestas.
    expect(missing(ask, { ...all, timeOk: false, waterShift: false, signs: [], pain: [], stillSore: [] })).toEqual([]);
  });
});

describe('a dónde van', () => {
  test('la energía sirve a los dos motores', () => {
    expect(toTraining(all)).toEqual({
      recovery: 'poor',
      sleep: 'fair',
      motivation: 'low',
      stillSore: ['pecho'],
      pain: [{ area: 'knee', level: 4 }],
      timeOk: false,
    });
    expect(toNutrition(all, null)).toEqual({
      adherence: 'half',
      hunger: 'high',
      energy: 'poor',
      strength: 'up',
      obstacle: 'weekends',
      waterShift: true,
      signs: ['dizzy'],
    });
  });

  test('sus series mandan sobre lo que recuerda, y un estorbo que ya no viene al caso se olvida', () => {
    expect(toNutrition(all, 'down').strength).toBe('down');
    const fine = { ...all, adherence: 'most' as const, hunger: 'ok' as const };
    expect(toNutrition(fine, null).obstacle).toBe('none');
  });
});
