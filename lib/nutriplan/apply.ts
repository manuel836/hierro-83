/** Aplica solo las sugerencias aceptadas. Puro, no muta. */
import type { TargetsByDay } from '../foods/store';
import { addDays } from '../stats/calendar';
import { atWeight } from './body';
import { shiftTargets, targetsFor } from './plan';
import { currentWeight } from './review';
import type { NutriAnswers, NutriSuggestion, NutriWeekData, PlanState } from './types';

export interface AppliedReview {
  answers: NutriAnswers;
  state: PlanState;
  targets: TargetsByDay;
}

export function applyNutriSuggestions(
  data: NutriWeekData,
  suggestions: NutriSuggestion[],
  acceptedIds: string[],
): AppliedReview {
  const answers = structuredClone(data.answers);
  const state = structuredClone(data.state);
  let targets = structuredClone(data.targets);
  const accepted = suggestions.filter((s) => acceptedIds.includes(s.id));
  if (accepted.length) Object.assign(answers, atWeight(answers, currentWeight(data)));

  const move = (toKcal: number) => {
    targets = shiftTargets(targets, toKcal - targets.default.kcal, answers.method);
    state.caloriesSince = data.today;
  };

  for (const s of accepted) {
    switch (s.kind) {
      case 'calories':
        move(s.toKcal);
        state.maintenance = s.maintenance;
        if (!s.recalculated) state.source = 'measured';
        break;
      case 'pace':
        answers.pace = s.pace;
        move(s.toKcal);
        break;
      case 'break':
        state.break = { until: addDays(data.today, s.weeks * 7), resume: structuredClone(targets) };
        move(s.toKcal);
        break;
      case 'resume':
        if (!state.break) break;
        targets = structuredClone(state.break.resume);
        state.break = null;
        state.caloriesSince = data.today;
        // La cuenta de semanas a dieta empieza de nuevo.
        state.dietSince = data.today;
        answers.dietedWeeks = 0;
        break;
      case 'maintain':
        answers.goal = 'maintain';
        answers.goalWeightKg = null;
        // Si estaba en descanso, ya no hay dieta a la que volver.
        state.break = null;
        targets = targetsFor(answers, s.toKcal);
        state.caloriesSince = data.today;
        break;
      case 'tracking':
        answers.tracking = s.tracking;
        break;
      case 'meals':
        answers.meals = s.meals;
        answers.hungry = s.hungry;
        break;
    }
  }
  return { answers, state, targets };
}
