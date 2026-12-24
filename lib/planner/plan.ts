/** Punto de entrada del generador: determinista, sin red ni React. */
import type { ProgramDayPlan } from '../programs/catalog';
import { buildHypertrophy } from './hypertrophy';
import { buildPowerlifting } from './powerlifting';
import type { PlannerAnswers, PlanSummary } from './types';

export { EVIDENCE, tierOf } from './evidence';
export { METHODS, SPLITS } from './methods';
export { alternativesFor, liftOf, STATIONS } from './pool';

export function buildPlan(
  answers: PlannerAnswers,
  options: { startDate: string; roundTo: number },
): { days: ProgramDayPlan[]; summary: PlanSummary } {
  return answers.goal === 'powerlifting'
    ? buildPowerlifting(answers, options)
    : buildHypertrophy(answers);
}
