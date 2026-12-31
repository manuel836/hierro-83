/** Qué se pregunta, qué falta y a dónde va cada respuesta. Puro. */
import type { NutriWeekAnswers } from '../nutriplan/types';
import type { Recovery, WeeklyAnswers } from '../planner/types';
import type { QuestionId, WeekAnswers } from './types';

export interface AskContext {
  training: boolean;
  /** null sin plan de comida o si todavía no toca. */
  nutrition: { weighs: boolean } | null;
  /** Lo que ya se sabe de su fuerza; null si hay que preguntarla. */
  strength: NutriWeekAnswers['strength'] | null;
  /** Lo que dicen las noches que anotó; null si hay que preguntarlo. */
  sleep: Recovery | null;
}

/** Solo lo que hace falta: lo que la app ya sabe no se pregunta. */
export function questionsFor({ training, nutrition, strength, sleep }: AskContext): QuestionId[] {
  return [
    'energy',
    ...(training && sleep === null ? (['sleep'] as const) : []),
    ...(training ? (['motivation'] as const) : []),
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

const FIELD: Record<QuestionId, keyof WeekAnswers> = {
  energy: 'energy',
  sleep: 'sleep',
  motivation: 'motivation',
  strength: 'strength',
  sore: 'stillSore',
  pain: 'pain',
  time: 'timeOk',
  adherence: 'adherence',
  hunger: 'hunger',
  obstacle: 'obstacle',
  scale: 'waterShift',
  signs: 'signs',
};

/** Las que faltan. Que nada le dolió también se dice: una lista vacía es «no». */
export const missing = (ask: QuestionId[], answers: Partial<WeekAnswers>): QuestionId[] =>
  ask.filter(
    (id) => answers[FIELD[id]] === undefined && (id !== 'obstacle' || hadTrouble(answers)),
  );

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
