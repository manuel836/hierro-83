/**
 * La revisión de la semana: entreno y comida en un solo cuestionario. Cada motor
 * sigue en su lugar (lib/planner/review.ts y lib/nutriplan/review.ts).
 */
import type { CardioDrift, CardioWeek } from '../cardio/cardio';
import type { NutriSuggestion, NutriWeekAnswers } from '../nutriplan/types';
import type { Recovery, Suggestion, WeeklyAnswers } from '../planner/types';
import type { Lift } from '../technique/types';

export type Area = 'training' | 'nutrition';

/** none: aún no toca; questions: falta responder; suggestions: falta decidir; done: ya se decidió. */
export type ReviewStatus = 'none' | 'questions' | 'suggestions' | 'done';

export type QuestionId =
  | 'energy'
  | 'sleep'
  | 'motivation'
  | 'strength'
  | 'sore'
  | 'pain'
  | 'time'
  | 'adherence'
  | 'hunger'
  | 'obstacle'
  | 'scale'
  | 'signs';

/** Lo que contesta la persona; falta lo que no se le preguntó. */
export interface WeekAnswers {
  /** Energía y recuperación: para los dos motores es lo mismo. */
  energy: Recovery;
  sleep?: Recovery;
  motivation?: WeeklyAnswers['motivation'];
  strength?: NutriWeekAnswers['strength'];
  stillSore?: WeeklyAnswers['stillSore'];
  pain?: WeeklyAnswers['pain'];
  timeOk?: boolean;
  adherence?: NutriWeekAnswers['adherence'];
  hunger?: NutriWeekAnswers['hunger'];
  obstacle?: NutriWeekAnswers['obstacle'];
  waterShift?: boolean;
  signs?: NutriWeekAnswers['signs'];
}

/** Lo que ya dicen sus datos. */
export interface WeekFacts {
  /** `up` y `down`: ejercicios cuyo máximo estimado subió o bajó. */
  training: { done: number; planned: number; up: number; down: number } | null;
  /** Días anotados de los últimos 7, sin hoy; `full`, los completos, y sus promedios. */
  food: { days: number; full: number; kcal: number; proteinG: number } | null;
  /** Dos semanas de pesajes; `changeKg`, de una a otra. */
  weight: { weighIns: number; changeKg: number | null } | null;
  /** Series analizadas en la semana y cómo subió la barra contra lo normal. */
  videos: { sets: number; slower: Lift[]; faster: Lift[] } | null;
  /** Promedio de las noches anotadas en 7 días; null con menos de 4. */
  sleep: { nights: number; hours: number; how: Recovery } | null;
  /** Promedio de los días con agua anotada; null con menos de 4. `goalMl` null: sin meta. */
  water: { days: number; ml: number; goalMl: number | null } | null;
  /** Lo de los últimos 7 días; null sin cardio anotado. */
  cardio: CardioWeek | null;
}

/** Un dato ya escrito, y de qué es. */
export interface FactLine {
  id: keyof WeekFacts;
  text: string;
}

/** Una propuesta y de qué parte es. */
export type WeekSuggestion =
  | { area: 'training'; suggestion: Suggestion }
  | { area: 'nutrition'; suggestion: NutriSuggestion };

/** Para el aviso: en qué va y de qué partes. */
export interface WeekBrief {
  status: ReviewStatus;
  areas: Area[];
}

/** Una de las dos partes: de qué plan, qué semana y lo ya aplicado. */
export interface Half {
  /** La rutina o el plan de comida. */
  id: string;
  week: number;
  accepted: string[];
  /** Huella de las sugerencias: decidir exige devolverla. */
  seen: string;
}

export interface WeekReview extends WeekBrief {
  training: Half | null;
  nutrition: Half | null;
  /** La respuesta de cardio de su plan de comida que propone actualizar. */
  cardio: (CardioDrift & { planId: string }) | null;
  /** Solo con `questions`. */
  ask: QuestionId[];
  /** Molestias que ya contó al terminar sus entrenos. */
  reported: WeeklyAnswers['pain'];
  facts: FactLine[];
  suggestions: WeekSuggestion[];
  /** Pregunta por la regla. */
  periods: boolean;
  /** Come por porciones: ninguna pantalla enseña calorías. */
  silent: boolean;
  /** Cuándo toca la que sigue: al cerrar la semana de entreno o en una fecha. */
  next: { routine: boolean; date: string | null };
}
