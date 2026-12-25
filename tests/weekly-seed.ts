/**
 * Tres semanas de rutina y cinco de plan de comida en la base falsa: para las pruebas de la
 * revisión única y sus recorridos simulados.
 */
import { toAnswers } from '../lib/nutriplan/draft';
import { caloriesFor, targetsFor } from '../lib/nutriplan/plan';
import type { NutriAnswers } from '../lib/nutriplan/types';
import type { PlannerAnswers } from '../lib/planner/types';
import { addDays } from '../lib/stats/calendar';
import type { getWeek } from '../lib/weekly/store';
import { fakeDb, type Row } from './fake-db';

export const USER = '11111111-1111-4111-8111-111111111111';
export const PROGRAM = '33333333-3333-4333-8333-333333333333';
export const PLAN = '22222222-2222-4222-8222-222222222222';
export const TODAY = '2026-12-25';
export const NOW = new Date(`${TODAY}T18:00:00Z`);
export const ago = (days: number) => addDays(TODAY, -days);

const routine: PlannerAnswers = {
  goal: 'hypertrophy', experience: 'intermediate', daysPerWeek: 2, minutes: 60, equipment: 'gym', age: '18-39',
  recovery: 'good', currentVolume: null, priorities: [], soreAreas: [], excluded: [], unavailable: [],
  missingStations: [], favorites: [], weekdays: [], split: 'auto', method: 'auto', reps: 'mixed', tools: 'mixed',
  supersets: true, phase: 'deficit', otherSport: 'none', volumePreference: 'normal',
};
const planned = (kg: number) => [0, 1, 2, 3].map(() => ({ reps: 8, rir: 2, weightKg: kg, restSeconds: 120 }));
const LIFTS = [
  { id: 'e1', slug: 'squat', name: 'Sentadilla', kg: 100 },
  { id: 'e2', slug: 'bench-press', name: 'Press de banca', kg: 80 },
];

export interface Setup {
  /** Semanas de la rutina ya hechas, de dos días cada una; la última acabó ayer. */
  weeks?: number;
  /** Kilos de más en la última semana. */
  gain?: number;
  /** Días desde que empezó el plan de comida; null sin plan. */
  food?: number | null;
  eats?: Partial<NutriAnswers>;
  /** Semanas del plan de comida ya decididas. */
  decided?: number;
  weighs?: boolean;
  /** Kilos por semana que marca la báscula. */
  rate?: number;
  feedback?: Row[];
  videos?: Row[];
}

export function seed({
  weeks = 3, gain = 0, food = 35, eats = {}, decided = 4, weighs = true, rate = 0, feedback = [], videos = [],
}: Setup = {}) {
  const days: Row[] = [];
  const sessions: Row[] = [];
  const sets: Row[] = [];
  const plans: Row[] = [];
  for (let week = 1; week <= 8; week++) {
    for (let day = 1; day <= 2; day++) {
      const id = `d${week}-${day}`;
      days.push({
        id, program_id: PROGRAM, week, day, title: `Día ${day}`,
        prescription: LIFTS.map(({ slug, name, kg }) => ({ slug, name, sets: planned(kg) })),
      });
      if (week > weeks) continue;
      const date = ago((weeks - week) * 7 + (day === 1 ? 4 : 1));
      sessions.push({ id: `s${id}`, user_id: USER, program_day_id: id, status: 'completed', started_at: `${date}T18:00:00Z` });
      for (const { id: exercise, kg } of LIFTS) {
        const real = kg + (week === weeks ? gain : 0);
        plans.push({ session_id: `s${id}`, exercise_id: exercise, planned_sets: planned(kg) });
        for (let i = 0; i < 4; i++) {
          sets.push({
            id: `${id}-${exercise}-${i}`, user_id: USER, session_id: `s${id}`, exercise_id: exercise, set_index: i,
            weight_kg: real, reps: 8, rir: 2, is_warmup: false, set_type: 'normal', side: null,
          });
        }
      }
    }
  }
  const answers = {
    ...toAnswers({
      goal: 'lose', sex: 'male', ageText: '30', heightText: '175', weightText: '80', trainingDays: 4, experience: 'mid',
    }),
    ...eats,
  };
  const targets = targetsFor(answers, caloriesFor(answers, 2600).kcal);
  return {
    programs: weeks === 0 ? [] : [{
      id: PROGRAM, user_id: USER, slug: 'personal-hipertrofia', name: 'Mi rutina', weeks: 8, status: 'active',
      started_on: ago(weeks * 7), created_at: '2026-11-01', config: { trainingMax: {}, roundTo: 2.5, planner: routine },
    }],
    program_days: weeks === 0 ? [] : days,
    workout_sessions: sessions,
    sets,
    session_exercises: plans,
    exercises: LIFTS.map(({ kg: _kg, ...rest }) => rest),
    session_feedback: feedback,
    technique_sets: videos,
    nutrition_plans: food === null ? [] : [{
      id: PLAN, user_id: USER, status: 'active', started_on: ago(food), created_at: '2026-11-01', updated_at: 'v1', answers,
      state: { maintenance: 2600, source: 'formula', caloriesSince: ago(food), dietSince: ago(food), break: null },
    }],
    nutrition_reviews: Array.from({ length: food === null ? 0 : decided }, (_, i) => ({
      id: `n${i + 1}`, plan_id: PLAN, week: i + 1, answers: {}, suggestions: [], accepted: [],
      // Cada una, el día que le tocaba.
      created_at: `${addDays(ago(food!), 7 * (i + 1))}T18:00:00Z`, decided_at: `${addDays(ago(food!), 7 * (i + 1))}T18:00:00Z`,
    })),
    nutrition_targets: Object.entries(targets).map(([applies_to, t]) => ({
      user_id: USER, applies_to, kcal: t.kcal, protein_g: t.proteinG, carbs_g: t.carbsG, fat_g: t.fatG, adaptive: false,
    })),
    // Come lo previsto y no baja: su gasto es menor y el motor pide comer menos.
    food_logs: Array.from({ length: 28 }, (_, i) => ({
      id: `f${i}`, user_id: USER, log_date: ago(i + 1), kcal: targets.default.kcal, protein_g: targets.default.proteinG,
    })),
    body_weight_logs: weighs
      ? Array.from({ length: 28 }, (_, i) => ({ id: `w${i}`, user_id: USER, log_date: ago(i + 1), weight_kg: 80 - (rate * (i + 1)) / 7 }))
      : [],
  } satisfies Record<string, Row[]>;
}

type Macros = { kcal: number; proteinG: number; carbsG: number; fatG: number };

/** `rpc` hace lo que `apply_program_review` y `apply_nutrition_review` (migraciones 0007 y 0008). */
export function db(tables: Record<string, Row[]>, broken: { apply_nutrition_review?: string } = {}) {
  const fake = fakeDb(tables, USER);
  const from = fake.client.from.bind(fake.client);
  // Lo que se guarda, se guarda hoy.
  fake.client.from = ((table: string) => {
    const query = from(table) as unknown as { insert: (row: Row) => unknown };
    const { insert } = query;
    return Object.assign(query, { insert: (row: Row) => insert({ created_at: NOW.toISOString(), ...row }) });
  }) as unknown as typeof fake.client.from;
  const failing = { ...broken };
  const calls: [name: string, args: Row][] = [];
  const find = (table: string, id: unknown) => fake.tables[table].find((r) => r.id === id)!;

  function applyProgram(row: Row, args: Row) {
    for (const { id, prescription } of args.p_days as Row[]) find('program_days', id).prescription = prescription;
    const program = find('programs', row.program_id);
    const config = program.config as { planner: object };
    program.config = { ...config, ...(args.p_config as object), planner: { ...config.planner, ...(args.p_planner as object) } };
  }
  /** false: el plan cambió desde que se leyó. */
  function applyFood(row: Row, args: Row): boolean {
    const plan = find('nutrition_plans', row.plan_id);
    if (plan.updated_at !== args.p_was) return false;
    Object.assign(plan, { answers: args.p_answers, state: args.p_state, updated_at: `v${calls.length + 1}` });
    for (const [day, target] of Object.entries((args.p_targets ?? {}) as Record<string, Macros>)) {
      const { kcal, proteinG: protein_g, carbsG: carbs_g, fatG: fat_g } = target;
      Object.assign(fake.tables.nutrition_targets.find((r) => r.applies_to === day)!, { kcal, protein_g, carbs_g, fat_g });
    }
    return true;
  }

  const rpc = async (name: string, args: Row) => {
    calls.push([name, args]);
    const code = failing[name as keyof typeof failing];
    if (code) return { data: null, error: { code } };
    const food = name === 'apply_nutrition_review';
    const row = find(food ? 'nutrition_reviews' : 'program_reviews', args.p_review);
    if (row.decided_at) return { data: false, error: null };
    if (food && !applyFood(row, args)) return { data: null, error: { code: 'PT409' } };
    if (!food) applyProgram(row, args);
    row.accepted = args.p_accepted;
    if (args.p_final !== false) row.decided_at = NOW.toISOString();
    return { data: true, error: null };
  };
  const client = Object.assign(fake.client, { rpc }) as unknown as Parameters<typeof getWeek>[0];
  return { client, calls, tables: fake.tables, failing };
}
