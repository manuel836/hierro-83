/** Respuestas de un plan de alimentación cualquiera, para las pruebas de la IA. */
import { toAnswers } from '../lib/nutriplan/draft';

export const PROFILE_ANSWERS = toAnswers({
  goal: 'lose',
  ageText: '30',
  heightText: '174',
  weightText: '90',
  budget: 'tight',
  trainingDays: 6,
});
