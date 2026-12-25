/** Qué se pregunta, qué falta y a dónde va cada respuesta. Puro. */
import type { NutriWeekAnswers } from '../nutriplan/types';
import type { WeeklyAnswers } from '../planner/types';
import type { QuestionId, WeekAnswers } from './types';

export interface AskContext {
  training: boolean;
  /** null sin plan de comida o si todavía no toca. */
  nutrition: { weighs: boolean } | null;
  /** Lo que ya se sabe de su fuerza; null si hay que preguntarla. */
  strength: NutriWeekAnswers['strength'] | null;
}

/** Solo lo que hace falta: lo que la app ya sabe no se pregunta. */
export function questionsFor({ training, nutrition, strength }: AskContext): QuestionId[] {
  return [
    'energy',
    ...(training ? (['sleep', 'motivation'] as const) : []),
    ...(nutrition && strength === null ? (['strength'] as const) : []),
    ...(training ? (['sore', 'pain', 'time'] as const) : []),
    ...(nutrition ? (['adherence', 'hunger', 'obstacle'] as const) : []),
    ...(nutrition?.weighs ? (['scale'] as const) : []),
    ...(nutrition ? (['signs'] as const) : []),
  ];
}

/** «¿Qué te estorbó?» solo si algo costó. */
export const hadTrouble = ({ adherence, hunger }: Partial<WeekAnswers>): boolean =>
  (adherence !== undefined && adherence !== 'most') || hunger === 'high';

const FIELD: Partial<Record<QuestionId, keyof WeekAnswers>> = {
  energy: 'energy',
  sleep: 'sleep',
  motivation: 'motivation',
  strength: 'strength',
  time: 'timeOk',
  adherence: 'adherence',
  hunger: 'hunger',
  obstacle: 'obstacle',
  scale: 'waterShift',
  signs: 'signs',
};

/** Las que faltan. Músculos adoloridos y molestias pueden quedar vacías: no hubo. */
export const missing = (ask: QuestionId[], answers: Partial<WeekAnswers>): QuestionId[] =>
  ask.filter((id) => {
    const field = FIELD[id];
    if (!field || (id === 'obstacle' && !hadTrouble(answers))) return false;
    return answers[field] === undefined;
  });

export const toTraining = (a: WeekAnswers): WeeklyAnswers => ({
  recovery: a.energy,
  sleep: a.sleep ?? 'fair',
  motivation: a.motivation ?? 'medium',
  stillSore: a.stillSore ?? [],
  pain: a.pain ?? [],
  timeOk: a.timeOk ?? true,
});

/** `strength`: lo que dicen sus series manda; sin ellas, lo que contestó. */
export const toNutrition = (a: WeekAnswers, strength: NutriWeekAnswers['strength'] | null): NutriWeekAnswers => ({
  adherence: a.adherence ?? 'half',
  hunger: a.hunger ?? 'ok',
  energy: a.energy,
  strength: strength ?? a.strength ?? 'same',
  obstacle: (hadTrouble(a) && a.obstacle) || 'none',
  waterShift: a.waterShift ?? false,
  signs: a.signs ?? [],
});
