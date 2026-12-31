/**
 * Plan de alimentación y sus revisiones semanales. Las metas y las
 * sugerencias se calculan aquí con los motores puros; nada se aplica
 * sin que la persona lo acepte. RLS: cada quien lo suyo.
 */
import type { DbClient } from '../db/client';
import { fetchAll } from '../foods/paging';
import { getTargets, type TargetsByDay } from '../foods/store';
import { NutritionError } from '../nutrition/errors';
import { menuKey } from '../nutrition/stable-id';
import { logMany } from '../nutrition/store';
import type { PlannerAnswers } from '../planner/types';
import { listRows } from '../programs/store';
import { addDays, toLocalDate } from '../stats/calendar';
import type { NutriCreateInput, NutriMarkInput, NutriMealLogInput } from '../validation/nutriplan';
import { listWeightPoints } from '../weight/store';
import { seenOf } from '../reviews';
import { applyNutriSuggestions } from './apply';
import { measureMaintenance } from './energy';
import { checkedFat } from './body';
import { buildNutriPlan, startError, startState } from './plan';
import { REQUIRED_TEXT } from './review';
import type {
  IntakeDay,
  LiftingExperience,
  Measured,
  NutriAnswers,
  NutriSuggestion,
  NutriWeekAnswers,
  NutriWeekData,
  PlanState,
  SleepHours,
} from './types';

type Row = Record<string, unknown>;

export interface NutriPlanView {
  id: string;
  startedOn: string;
  updatedAt: string;
  answers: NutriAnswers;
  state: PlanState;
  targets: TargetsByDay;
}

/** Lo que el cuestionario puede traer contestado. */
export interface NutriStart {
  weightKg: number | null;
  measured: Measured | null;
  /** De la rutina a la medida más reciente. */
  training: {
    trainingDays: NutriAnswers['trainingDays'];
    trainingMinutes: NutriAnswers['trainingMinutes'];
    experience: LiftingExperience;
    sleep: SleepHours | null;
  } | null;
  meetDate: string | null;
  /** Respuestas del último plan. */
  last: NutriAnswers | null;
  currentTargets: TargetsByDay | null;
}

interface PlanRow {
  id: string;
  status: 'active' | 'archived';
  startedOn: string;
  updatedAt: string;
  answers: NutriAnswers;
  state: PlanState;
}

const PLAN_COLUMNS = 'id,status,started_on,updated_at,answers,state';

const toPlan = (row: Row): PlanRow => ({
  id: String(row.id),
  status: row.status as PlanRow['status'],
  startedOn: String(row.started_on),
  updatedAt: String(row.updated_at),
  answers: row.answers as NutriAnswers,
  state: row.state as PlanState,
});

/** El más reciente; si hay uno activo, es ese. */
async function latestPlan(client: DbClient, userId: string): Promise<PlanRow | null> {
  const { data, error } = await client
    .from('nutrition_plans')
    .select(PLAN_COLUMNS)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1);
  if (error) throw new NutritionError(500, 'server_error');
  const row = ((data ?? []) as Row[])[0];
  return row ? toPlan(row) : null;
}

/** Las respuestas del plan en curso; null si no tiene. */
export async function activeAnswers(client: DbClient, userId: string): Promise<NutriAnswers | null> {
  const plan = await latestPlan(client, userId);
  return plan?.status === 'active' ? plan.answers : null;
}

async function loadPlan(client: DbClient, userId: string, planId: string): Promise<PlanRow> {
  const { data, error } = await client
    .from('nutrition_plans')
    .select(PLAN_COLUMNS)
    .eq('user_id', userId)
    .eq('id', planId);
  if (error) throw new NutritionError(500, 'server_error');
  const row = ((data ?? []) as Row[])[0];
  if (!row) throw new NutritionError(404, 'plan_not_found');
  return toPlan(row);
}

/** Lo registrado por día; un día sin registro no aparece. */
async function listIntake(
  client: DbClient,
  userId: string,
  from: string,
  to: string,
): Promise<IntakeDay[]> {
  const rows = await fetchAll<{ log_date: string; kcal: number; protein_g: number }>(
    () =>
      client
        .from('food_logs')
        .select('log_date,kcal,protein_g')
        .eq('user_id', userId)
        .is('deleted_at', null)
        .gte('log_date', from)
        .lte('log_date', to)
        .order('log_date')
        .order('id'),
    'food_log_list_failed',
  );
  const days = new Map<string, IntakeDay>();
  for (const row of rows) {
    const day = days.get(row.log_date) ?? { date: row.log_date, kcal: 0, proteinG: 0 };
    day.kcal += Number(row.kcal);
    day.proteinG += Number(row.protein_g);
    days.set(row.log_date, day);
  }
  return [...days.values()];
}

/** Gasto deducido de los últimos 28 días completos; null si no alcanza. */
async function loadMeasured(
  client: DbClient,
  userId: string,
  today: string,
): Promise<Measured | null> {
  const [from, to] = [addDays(today, -28), addDays(today, -1)];
  const [intake, weights, targets] = await Promise.all([
    listIntake(client, userId, from, to),
    listWeightPoints(client, userId, { from, to }),
    getTargets(client, userId),
  ]);
  return measureMaintenance({ intake, weights, from, to, targetKcal: targets.default.kcal });
}

/** Un dato opcional que falle no tumba lo demás. */
const optional = <T>(value: Promise<T>): Promise<T | null> => value.catch(() => null);

/** Media de los últimos 7 días o, si no hay, el último de los últimos 60. */
async function recentWeight(
  client: DbClient,
  userId: string,
  today: string,
): Promise<number | null> {
  const points = await listWeightPoints(client, userId, {
    from: addDays(today, -59),
    to: today,
  });
  const week = points.filter((p) => p.logDate >= addDays(today, -6));
  if (week.length === 0) return points.at(-1)?.weightKg ?? null;
  return Math.round((week.reduce((sum, p) => sum + p.weightKg, 0) / week.length) * 10) / 10;
}

const EXPERIENCE: Record<PlannerAnswers['experience'], LiftingExperience> = {
  new: 'new',
  early: 'new',
  intermediate: 'mid',
  advanced: 'advanced',
};

async function lastRoutine(client: DbClient, userId: string): Promise<PlannerAnswers | null> {
  const programs = await listRows(client, userId);
  return programs.find((p) => p.config?.planner)?.config?.planner ?? null;
}

async function reviewRows(client: DbClient, planId: string) {
  const { data, error } = await client
    .from('nutrition_reviews')
    .select('id,week,answers,suggestions,accepted,created_at,decided_at')
    .eq('plan_id', planId)
    .order('week');
  if (error) throw new NutritionError(500, 'server_error');
  return ((data ?? []) as Row[]).map((row) => {
    const answers = row.answers as NutriWeekAnswers;
    const suggestions = (row.suggestions as NutriSuggestion[]) ?? [];
    const decided = row.decided_at != null;
    return {
      id: String(row.id),
      week: Number(row.week),
      answers,
      suggestions,
      accepted: (row.accepted as string[]) ?? [],
      decided,
      /** Sin sugerencias, algo falló a medias: se vuelve a preguntar. */
      answered: decided || suggestions.length > 0,
      /** Fecha local en que se decidió o, sin decidir, en que se contestó. */
      on: decided
        ? toLocalDate(String(row.decided_at))
        : (answers.on ?? toLocalDate(String(row.created_at))),
    };
  });
}

/** Lo que se guarda no dice cuál fue la señal: ni el texto ni que era obligatorio. */
const forRecord = (suggestions: NutriSuggestion[], signs: NutriWeekAnswers['signs']) =>
  suggestions.map((s): NutriSuggestion => {
    if (s.kind === 'consult' && signs.length) {
      const text = 'Marcaste algo que conviene consultar. La app no diagnostica.';
      return { ...s, reason: { ...s.reason, text } };
    }
    if (s.kind !== 'maintain') return s;
    const { required: _required, ...rest } = s;
    return { ...rest, reason: { ...s.reason, text: s.reason.text.replace(REQUIRED_TEXT, '') } };
  });

interface Accepted {
  review: string;
  plan: PlanRow;
  data: NutriWeekData;
  suggestions: NutriSuggestion[];
  /** Todo lo aceptado y, de eso, lo que falta aplicar. */
  accepted: string[];
  fresh: string[];
  /** false: la revisión sigue abierta para decidir lo demás. */
  final: boolean;
}

/** Aplica lo aceptado, todo o nada. Si otra petición la decidió antes, vale lo que quedó. */
async function applyAccepted(client: DbClient, a: Accepted): Promise<void> {
  const next = applyNutriSuggestions(a.data, a.suggestions, a.fresh);
  const { error } = await client.rpc('apply_nutrition_review', {
    p_review: a.review,
    p_was: a.plan.updatedAt,
    p_accepted: a.accepted,
    p_answers: next.answers,
    p_state: next.state,
    // Sin cambios aceptados no se reescriben: pudieron editarse mientras tanto.
    p_targets: a.fresh.length > 0 ? next.targets : null,
    p_final: a.final,
  });
  if (error?.code === 'PT409') throw new NutritionError(409, 'plan_changed');
  if (error) throw new NutritionError(500, 'server_error');
}

async function viewOf(
  client: DbClient,
  userId: string,
  plan: PlanRow,
): Promise<NutriPlanView> {
  const { id, startedOn, updatedAt, answers, state } = plan;
  return { id, startedOn, updatedAt, answers, state, targets: await getTargets(client, userId) };
}

export async function getNutriPlan(
  client: DbClient,
  userId: string,
  now: Date = new Date(),
): Promise<{ plan: NutriPlanView | null; start: NutriStart }> {
  const today = toLocalDate(now);
  const latest = await latestPlan(client, userId);
  const [weightKg, measured, routine, currentTargets] = await Promise.all([
    optional(recentWeight(client, userId, today)),
    optional(loadMeasured(client, userId, today)),
    optional(lastRoutine(client, userId)),
    optional(getTargets(client, userId)),
  ]);
  const meetDate = routine?.powerlifting?.meetDate ?? null;
  return {
    plan: latest?.status === 'active' ? await viewOf(client, userId, latest) : null,
    start: {
      weightKg,
      measured,
      training: routine && {
        trainingDays: routine.daysPerWeek,
        trainingMinutes: routine.minutes,
        experience: EXPERIENCE[routine.experience],
        // La rutina solo guarda la recuperación: «buena» implica dormir 7 h o más.
        sleep: routine.recovery === 'good' ? '7-plus' : null,
      },
      meetDate: meetDate && meetDate >= today ? meetDate : null,
      last: latest?.answers ?? null,
      currentTargets,
    },
  };
}

/** Las metas se recalculan aquí: nunca se confía en las del cliente. */
export async function createNutriPlan(
  client: DbClient,
  userId: string,
  input: NutriCreateInput,
  now: Date = new Date(),
): Promise<NutriPlanView> {
  const { id, startedOn, replace } = input;
  const answers = checkedFat(input.answers);
  const today = toLocalDate(now);
  // Un día de margen: el teléfono puede estar en otra zona horaria.
  if (startedOn < addDays(today, -1) || startedOn > addDays(today, 1)) {
    throw new NutritionError(422, 'invalid_start_date');
  }
  const blocked = startError(answers);
  if (blocked) throw new NutritionError(422, blocked);
  const measured = await optional(loadMeasured(client, userId, today));
  const plan = buildNutriPlan(answers, { today: startedOn, measured });
  const { error } = await client.rpc('create_nutrition_plan', {
    p_id: id,
    p_user: userId,
    p_started_on: startedOn,
    p_answers: answers,
    p_state: startState(plan, startedOn),
    p_targets: plan.targets,
    p_replace: replace,
  });
  if (error) {
    // 23505: otra petición creó un plan al mismo tiempo.
    if (error.code === 'PT409' || error.code === '23505') {
      throw new NutritionError(409, 'active_plan_exists');
    }
    throw new NutritionError(500, 'server_error');
  }
  return viewOf(client, userId, await loadPlan(client, userId, id));
}

/** Deja el plan: se guarda como archivado y las metas se quedan como están. */
export async function stopNutriPlan(
  client: DbClient,
  userId: string,
  planId: string,
): Promise<void> {
  const { data, error } = await client
    .from('nutrition_plans')
    .update({ status: 'archived', updated_at: new Date().toISOString() })
    .eq('id', planId)
    .eq('user_id', userId)
    .select('id');
  if (error) throw new NutritionError(500, 'server_error');
  if (!data?.length) throw new NutritionError(404, 'plan_not_found');
}

export async function markNutriFood(
  client: DbClient,
  userId: string,
  input: NutriMarkInput,
): Promise<NutriPlanView> {
  const { data, error } = await client.rpc('mark_nutrition_food', {
    p_plan: input.planId,
    p_slug: input.slug,
    p_list: input.list,
    p_on: input.on,
  });
  if (error) throw new NutritionError(500, 'server_error');
  if (data === false) throw new NutritionError(404, 'plan_not_found');
  const plan = await loadPlan(client, userId, input.planId);
  return viewOf(client, userId, plan);
}

/** Registra en el diario una comida del menú, con la biblioteca compartida. */
export async function logMenuMeal(
  client: DbClient,
  userId: string,
  input: NutriMealLogInput,
): Promise<number> {
  const { data, error } = await client
    .from('foods')
    .select('id,slug,serving_g')
    .is('user_id', null)
    .in('slug', [...new Set(input.items.map((i) => i.slug))]);
  if (error) throw new NutritionError(500, 'server_error');
  const foods = new Map(((data ?? []) as Row[]).map((f) => [f.slug, f]));
  const items = input.items.map((item, index) => {
    const food = foods.get(item.slug);
    if (!food) throw new NutritionError(409, 'food_missing');
    const servings = Math.round((item.grams / Number(food.serving_g)) * 100) / 100;
    return {
      key: menuKey(index, item.slug),
      foodId: String(food.id),
      meal: input.meal,
      // La base no admite 0 porciones.
      servings: Math.max(0.01, servings),
    };
  });
  return logMany(client, userId, input.date, items, input.requestId);
}

/** El plan de comida activo y sus revisiones; null sin uno. */
export async function openNutriReview(client: DbClient, userId: string) {
  const plan = await latestPlan(client, userId);
  if (plan?.status !== 'active') return null;
  return { plan, reviews: await reviewRows(client, plan.id) };
}

export type OpenNutriReview = NonNullable<Awaited<ReturnType<typeof openNutriReview>>>;

/** Lo que hace falta para revisar esa semana. */
export async function nutriWeekData(
  client: DbClient,
  userId: string,
  { plan, reviews }: OpenNutriReview,
  week: number,
  today: string,
): Promise<NutriWeekData> {
  const from = addDays(today, -35);
  const [targets, intake, weights] = await Promise.all([
    getTargets(client, userId),
    // Hoy no: está a medias.
    listIntake(client, userId, from, addDays(today, -1)),
    listWeightPoints(client, userId, { from, to: today }),
  ]);
  const before = reviews.filter((r) => r.week < week).at(-1);
  return {
    week,
    today,
    startedOn: plan.startedOn,
    answers: plan.answers,
    state: plan.state,
    targets,
    intake,
    weights,
    // «Dos semanas seguidas» pide que la anterior sea reciente.
    previous: before && before.on >= addDays(today, -14) ? before.answers : null,
    lastOn: before?.on ?? null,
  };
}

/**
 * Guarda respuestas y sugerencias; responder otra vez antes de decidir las sustituye.
 * Lo que es por salud no espera al botón: se aplica aquí y se devuelve en `accepted`. Las
 * sugerencias se escriben después: si no se pudo aplicar, no queda como algo que se elige.
 */
export async function saveNutriReview(
  client: DbClient,
  userId: string,
  { plan, reviews }: OpenNutriReview,
  data: NutriWeekData,
  { answers, suggestions }: { answers: NutriWeekAnswers; suggestions: NutriSuggestion[] },
): Promise<{ accepted: string[]; seen: string }> {
  const { week } = data;
  const saved = reviews.find((r) => r.week === week);
  // Las señales de salud se usan para calcular y no se guardan.
  const record = forRecord(suggestions, answers.signs);
  const urgent = suggestions.filter((s) => 'required' in s && s.required).map((s) => s.id);
  const row = {
    answers: { ...answers, signs: [] },
    suggestions: urgent.length > 0 ? [] : record,
    accepted: [],
  };
  const { data: rows, error } = saved
    ? await client
        .from('nutrition_reviews')
        .update(row)
        .eq('id', saved.id)
        .is('decided_at', null)
        .select('id')
    : await client
        .from('nutrition_reviews')
        .insert({ user_id: userId, plan_id: plan.id, week, ...row })
        .select('id');
  if (error && error.code !== '23505') throw new NutritionError(500, 'server_error');
  const review = (rows as Row[] | null)?.[0]?.id;
  // Otra pantalla contestó al mismo tiempo, o ya la decidió.
  if (error || !review) throw new NutritionError(409, 'review_changed');

  if (urgent.length > 0) {
    await applyAccepted(client, {
      review: String(review),
      plan,
      data,
      suggestions,
      accepted: urgent,
      fresh: urgent,
      final: false,
    });
    const { data: written, error: failed } = await client
      .from('nutrition_reviews')
      .update({ ...row, suggestions: record, accepted: urgent })
      .eq('id', String(review))
      .is('decided_at', null)
      .select('id');
    if (failed) throw new NutritionError(500, 'server_error');
    if (!written?.length) throw new NutritionError(409, 'review_changed');
  }
  return { accepted: urgent, seen: seenOf(record) };
}

/** Aplica lo aceptado, todo o nada. Ya decidida, no hace nada: reintentar es seguro. */
export async function decideNutriReview(
  client: DbClient,
  { plan, reviews }: OpenNutriReview,
  data: NutriWeekData,
  input: { accepted: string[]; seen: string },
): Promise<void> {
  const saved = reviews.find((r) => r.week === data.week);
  if (!saved) throw new NutritionError(409, 'review_changed');
  if (saved.decided) return;
  // Se contestó otra vez en otra pantalla: lo que se acepta ya no es lo que se vio.
  if (input.seen !== seenOf(saved.suggestions)) throw new NutritionError(409, 'review_changed');

  // Lo que se aplicó al contestar se queda, y no se vuelve a aplicar.
  const accepted = saved.suggestions
    .filter((s) => saved.accepted.includes(s.id) || input.accepted.includes(s.id))
    .map((s) => s.id);
  await applyAccepted(client, {
    review: saved.id,
    plan,
    data,
    suggestions: saved.suggestions,
    accepted,
    fresh: accepted.filter((id) => !saved.accepted.includes(id)),
    final: true,
  });
}
