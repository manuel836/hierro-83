/**
 * Rutinas personalizadas y sus revisiones semanales. El plan y las
 * sugerencias se calculan aquí con los motores puros; nada se aplica
 * sin que la persona lo acepte.
 */
import type { DbClient } from '../db/client';
import type { MainLift, PlannedSet, PrescribedExercise } from '../programs/types';
import {
  batches,
  getMaxes,
  listDays,
  listRows,
  loadProgram,
  type ProgramDayView,
  type ProgramInfo,
} from '../programs/store';
import { ApiError } from '../sessions/store';
import { addDays, toLocalDate } from '../stats/calendar';
import type { PlannerCreateInput, ProgramSwapInput } from '../validation/planner';
import { seenOf } from '../reviews';
import { applySuggestions } from './apply';
import { buildPlan } from './plan';
import { alternativesFor, findExercise, liftOf } from './pool';
import { reviewWeek, type NextExercise } from './review';
import { buildTrends, type TrendSet } from './trends';
import type {
  Goal,
  PlannerAnswers,
  SessionFeedback,
  SoreArea,
  Station,
  Suggestion,
  WeeklyAnswers,
} from './types';

export const PERSONAL_SLUGS: Record<Goal, string> = {
  hypertrophy: 'personal-hipertrofia',
  powerlifting: 'personal-powerlifting',
};

type Row = Record<string, unknown>;

export interface ReviewState {
  /**
   * none: aún no toca; questions: falta responder; suggestions: falta
   * decidir; done: ya se decidió la última semana cerrada.
   */
  status: 'none' | 'questions' | 'suggestions' | 'done';
  week: number | null;
  suggestions: Suggestion[];
  accepted: string[];
  /** Huella de las sugerencias: decidir la devuelve. */
  seen: string;
  /** Molestias que ya contó al terminar sus entrenos de esa semana. */
  reported: { area: SoreArea; level: number }[];
}

export interface GymProfile {
  unavailable: string[];
  missingStations: Station[];
}

export interface PlannerStart {
  gym: GymProfile;
  /** Respuestas de su rutina personalizada más reciente. */
  last: PlannerAnswers | null;
  maxes: Awaited<ReturnType<typeof getMaxes>>;
}

async function loadGym(client: DbClient, userId: string): Promise<GymProfile> {
  const { data, error } = await client
    .from('profiles')
    .select('gym_profile')
    .eq('id', userId);
  if (error) throw new ApiError(500, 'server_error');
  const saved = ((data ?? []) as Row[])[0]?.gym_profile as Partial<GymProfile> | undefined;
  return {
    unavailable: saved?.unavailable ?? [],
    missingStations: saved?.missingStations ?? [],
  };
}

/** Otro cambio llegó antes: se avisa para releer, en vez de pisarlo. */
function rpcError(error: { code?: string; message?: string }): ApiError {
  if (error.code === 'PT409') return new ApiError(409, 'program_changed');
  if (error.code === '23505') return new ApiError(409, 'active_program_exists');
  return new ApiError(500, 'server_error');
}

/** Lo que el cuestionario ya puede traer contestado. */
export async function getPlannerStart(
  client: DbClient,
  userId: string,
): Promise<PlannerStart> {
  const [gym, programs, maxes] = await Promise.all([
    loadGym(client, userId),
    listRows(client, userId),
    getMaxes(client, userId),
  ]);
  return {
    gym,
    last: programs.find((p) => p.config?.planner)?.config?.planner ?? null,
    maxes,
  };
}

/**
 * Cambia un ejercicio por otro en los días que faltan. Los pesos
 * previstos se borran: eran del anterior.
 */
export async function swapInProgram(
  client: DbClient,
  userId: string,
  input: ProgramSwapInput,
): Promise<{ changedDays: number }> {
  const [found, exercises] = await Promise.all([
    client.from('program_days').select('id,program_id').eq('id', input.programDayId),
    client
      .from('exercises')
      .select('id,slug,name')
      .in('id', [input.fromExerciseId, input.toExerciseId]),
  ]);
  if (found.error || exercises.error) throw new ApiError(500, 'server_error');
  const programId = ((found.data ?? []) as Row[])[0]?.program_id;
  if (!programId) throw new ApiError(404, 'day_not_found');
  const byId = new Map(((exercises.data ?? []) as Row[]).map((e) => [e.id, e]));
  const from = byId.get(input.fromExerciseId);
  const to = byId.get(input.toExerciseId);
  if (!from || !to) throw new ApiError(404, 'exercise_not_found');
  // El programa guarda slugs: un ejercicio propio no tiene.
  if (!from.slug || !to.slug) throw new ApiError(409, 'exercise_not_in_library');

  const program = await loadProgram(client, userId, String(programId));
  if (program.status !== 'active') throw new ApiError(409, 'program_not_active');
  const days = (await listDays(client, userId, program.id)).filter(
    (d) => d.status === 'pending' && d.prescription.some((e) => e.slug === from.slug),
  );
  const changed = applySuggestions(
    days.map((d) => ({ week: d.week, day: d.day, exercises: d.prescription })),
    [
      {
        id: 'swap',
        kind: 'swap',
        slug: String(from.slug),
        toSlug: String(to.slug),
        toName: String(to.name),
        title: '',
        reason: { title: '', text: '', evidence: [] },
      },
    ],
    { trainingMaxBefore: {}, trainingMaxAfter: {}, roundTo: 2.5 },
  );
  const { error } = await client.rpc('swap_program_exercise', {
    p_program: program.id,
    p_user: userId,
    p_days: days.map((day, i) => ({
      id: day.id,
      was: day.prescription,
      prescription: changed[i].exercises,
    })),
    p_slug: String(from.slug),
    p_list: input.reason === 'unavailable' ? 'unavailable' : 'excluded',
  });
  if (error) throw rpcError(error);
  return { changedDays: days.length };
}

export async function createPersonalProgram(
  client: DbClient,
  userId: string,
  input: PlannerCreateInput,
): Promise<ProgramInfo> {
  const { answers, roundTo, startedOn, replace } = input;
  let plan;
  try {
    plan = buildPlan(answers, { startDate: startedOn, roundTo });
  } catch (error) {
    const code = error instanceof Error ? error.message : '';
    if (code === 'no_barbell' || code === 'meet_too_soon') throw new ApiError(400, code);
    throw error;
  }
  const rows = await listRows(client, userId);
  // Reintento de una petición que sí se guardó.
  const saved = rows.find((p) => p.id === input.id);
  if (saved) return saved;
  const active = rows.find((p) => p.status === 'active' && p.slug);
  if (active && !replace) {
    throw new ApiError(409, 'active_program_exists', undefined, { programId: active.id });
  }
  const before = active ? await listDays(client, userId, active.id) : [];
  const finished = before.length > 0 && before.every((d) => d.status === 'done');
  const { error } = await client.rpc('create_program', {
    p_id: input.id,
    p_user: userId,
    p_name: plan.summary.name,
    p_slug: PERSONAL_SLUGS[answers.goal],
    p_weeks: plan.summary.weeks,
    p_started_on: startedOn,
    p_config: {
      trainingMax: answers.powerlifting?.maxes ?? {},
      roundTo,
      cycle: 1,
      planner: answers,
    },
    p_days: plan.days.map((day) => ({
      week: day.week,
      day: day.day,
      title: day.title,
      prescription: day.exercises,
    })),
    p_gym: {
      unavailable: answers.unavailable,
      missingStations: answers.missingStations,
    },
    p_replace: active?.id ?? null,
    p_replace_status: finished ? 'completed' : 'archived',
  });
  if (error) throw rpcError(error);
  return loadProgram(client, userId, input.id);
}

interface ReviewRow {
  id: string;
  week: number;
  answers: WeeklyAnswers;
  suggestions: Suggestion[];
  accepted: string[];
  decided: boolean;
}

async function listReviews(client: DbClient, programId: string): Promise<ReviewRow[]> {
  const { data, error } = await client
    .from('program_reviews')
    .select('id,week,answers,suggestions,accepted,decided_at')
    .eq('program_id', programId)
    .order('week');
  if (error) throw new ApiError(500, 'server_error');
  return ((data ?? []) as Row[]).map((row) => ({
    id: String(row.id),
    week: Number(row.week),
    answers: row.answers as WeeklyAnswers,
    suggestions: (row.suggestions as Suggestion[]) ?? [],
    accepted: (row.accepted as string[]) ?? [],
    decided: row.decided_at != null,
  }));
}

interface DoneSession {
  id: string;
  dayId: string;
  week: number;
  date: string;
}

async function listDone(
  client: DbClient,
  userId: string,
  days: ProgramDayView[],
): Promise<DoneSession[]> {
  const week = new Map(days.map((d) => [d.id, d.week]));
  const out: DoneSession[] = [];
  for (const batch of batches(days.filter((d) => d.status === 'done').map((d) => d.id))) {
    const { data, error } = await client
      .from('workout_sessions')
      .select('id,program_day_id,started_at,status')
      .eq('user_id', userId)
      .eq('status', 'completed')
      .in('program_day_id', batch);
    if (error) throw new ApiError(500, 'server_error');
    for (const row of (data ?? []) as Row[]) {
      out.push({
        id: String(row.id),
        dayId: String(row.program_day_id),
        week: week.get(String(row.program_day_id)) ?? 0,
        date: toLocalDate(String(row.started_at)),
      });
    }
  }
  return out;
}

/**
 * Última semana que ya se puede revisar: con todos sus días hechos, o
 * empezada hace 7 días o más. La última del programa no se revisa: ahí
 * se crea el bloque siguiente.
 */
export function weekToReview(
  days: { week: number; status: ProgramDayView['status'] }[],
  done: { week: number; date: string }[],
  today: string,
): number | null {
  const last = Math.max(0, ...days.map((d) => d.week));
  let found: number | null = null;
  for (let week = 1; week < last; week++) {
    const started = done.filter((s) => s.week === week).map((s) => s.date).sort()[0];
    if (!started) continue;
    const own = days.filter((d) => d.week === week);
    const closed = own.every((d) => d.status === 'done');
    if (closed || started <= addDays(today, -7)) found = week;
  }
  return found;
}

async function load(client: DbClient, userId: string, programId: string, now: Date) {
  const program = await loadProgram(client, userId, programId);
  const plan = program.config?.planner;
  if (!program.config || !plan) return null;
  const days = await listDays(client, userId, programId);
  const [done, reviews] = await Promise.all([
    listDone(client, userId, days),
    listReviews(client, programId),
  ]);
  const week =
    program.status === 'active' ? weekToReview(days, done, toLocalDate(now)) : null;
  return { program, config: program.config, plan, days, done, reviews, week };
}

type Loaded = NonNullable<Awaited<ReturnType<typeof load>>>;

const NOTHING: ReviewState = {
  status: 'none',
  week: null,
  suggestions: [],
  accepted: [],
  seen: '',
  reported: [],
};

function stateOf({ week, reviews }: Loaded): ReviewState {
  const saved = reviews.find((r) => r.week === week);
  if (week === null) return NOTHING;
  return {
    status: !saved ? 'questions' : saved.decided ? 'done' : 'suggestions',
    week,
    suggestions: saved?.suggestions ?? [],
    accepted: saved?.accepted ?? [],
    seen: seenOf(saved?.suggestions ?? []),
    reported: [],
  };
}

export async function getReview(
  client: DbClient,
  userId: string,
  programId: string,
  now: Date = new Date(),
): Promise<ReviewState> {
  const loaded = await load(client, userId, programId, now);
  if (!loaded) return NOTHING;
  const state = stateOf(loaded);
  if (state.status !== 'questions') return state;
  const ids = loaded.done.filter((s) => s.week === state.week).map((s) => s.id);
  const { data, error } = await client
    .from('session_feedback')
    .select('feedback')
    .in('session_id', ids);
  if (error) throw new ApiError(500, 'server_error');
  const worst = new Map<SoreArea, number>();
  for (const row of (data ?? []) as { feedback: SessionFeedback }[]) {
    const pain = row.feedback.pain;
    if (pain && pain.level > 0) {
      worst.set(pain.area, Math.max(worst.get(pain.area) ?? 0, pain.level));
    }
  }
  return { ...state, reported: [...worst].map(([area, level]) => ({ area, level })) };
}

/** Series de los entrenos del programa, con lo que estaba previsto. */
async function listTrendSets(
  client: DbClient,
  userId: string,
  done: DoneSession[],
): Promise<{ sets: TrendSet[]; exercises: { slug: string; name: string }[] }> {
  const date = new Map(done.map((s) => [s.id, s.date]));
  const week = new Map(done.map((s) => [s.id, s.week]));
  /** Series de trabajo ya vistas: la enésima se compara con la enésima prevista. */
  const seen = new Map<string, number>();
  const sets: Row[] = [];
  const planned = new Map<string, PlannedSet[]>();
  for (const batch of batches(done.map((s) => s.id))) {
    // Por sesión caben unas 40 series: 20 sesiones no llegan al tope de 1000.
    for (let i = 0; i < batch.length; i += 20) {
      const ids = batch.slice(i, i + 20);
      const [found, plans] = await Promise.all([
        client
          .from('sets')
          .select('session_id,exercise_id,set_index,weight_kg,reps,rir,is_warmup,set_type,side')
          .eq('user_id', userId)
          .is('deleted_at', null)
          .in('session_id', ids)
          .order('set_index'),
        client
          .from('session_exercises')
          .select('session_id,exercise_id,planned_sets')
          .in('session_id', ids),
      ]);
      if (found.error || plans.error) throw new ApiError(500, 'server_error');
      sets.push(...((found.data ?? []) as Row[]));
      for (const row of (plans.data ?? []) as Row[]) {
        planned.set(
          `${row.session_id}:${row.exercise_id}`,
          (row.planned_sets as PlannedSet[]) ?? [],
        );
      }
    }
  }
  const exercises = new Map<string, { slug: string; name: string }>();
  for (const batch of batches([...new Set(sets.map((s) => String(s.exercise_id)))])) {
    const { data, error } = await client
      .from('exercises')
      .select('id,slug,name')
      .in('id', batch);
    if (error) throw new ApiError(500, 'server_error');
    for (const row of (data ?? []) as Row[]) {
      if (row.slug) {
        exercises.set(String(row.id), { slug: String(row.slug), name: String(row.name) });
      }
    }
  }
  return {
    exercises: [...exercises.values()],
    sets: sets.flatMap((row): TrendSet[] => {
      const exercise = exercises.get(String(row.exercise_id));
      if (!exercise) return [];
      const plan = planned.get(`${row.session_id}:${row.exercise_id}`) ?? [];
      // Un dropset no gasta una serie prevista; cada lado lleva su cuenta.
      const working = row.is_warmup !== true && row.set_type !== 'drop';
      const sided = row.side === 'left' || row.side === 'right';
      const key = `${row.session_id}:${row.exercise_id}:${sided ? row.side : ''}`;
      const nth = seen.get(key) ?? 0;
      if (working) seen.set(key, nth + 1);
      // Una serie de más no se compara con nada.
      const target: PlannedSet | undefined = plan[nth];
      return [
        {
          slug: exercise.slug,
          sessionId: String(row.session_id),
          date: date.get(String(row.session_id)) ?? '',
          weightKg: Number(row.weight_kg),
          reps: Number(row.reps),
          rir: row.rir == null ? null : Number(row.rir),
          isWarmup: row.is_warmup === true,
          setType: String(row.set_type ?? 'normal'),
          plannedRir: target?.rir ?? null,
          plannedWeightKg: target?.weightKg ?? null,
          plannedReps: target?.reps ?? null,
          plannedSets: plan.length * (sided ? 2 : 1),
          deload: plan.some((s) => s.deload === true),
          week: week.get(String(row.session_id)) ?? 0,
        },
      ];
    }),
  };
}

const setCount = (days: ProgramDayView[], week: number) =>
  days
    .filter((d) => d.week === week)
    .reduce((sum, d) => sum + d.prescription.reduce((n, e) => n + e.sets.length, 0), 0);

function nextExercises(
  days: ProgramDayView[],
  week: number,
  plan: PlannerAnswers,
): NextExercise[] {
  const bySlug = new Map<string, PrescribedExercise>();
  for (const day of days.filter((d) => d.week === week)) {
    for (const exercise of day.prescription) bySlug.set(exercise.slug, exercise);
  }
  return [...bySlug.values()].map((exercise) => {
    const known = findExercise(exercise.slug);
    const lift = liftOf(exercise.slug);
    return {
      slug: exercise.slug,
      name: exercise.name,
      ...(lift && { lift }),
      directGroups: known?.direct ?? [],
      loads: known?.loads ?? [],
      alternatives: alternativesFor(exercise.slug, plan).filter((a) => !bySlug.has(a.slug)),
    };
  });
}

/** Última semana en que aceptó un ajuste de carga, por ejercicio o levantamiento. */
function lastAdjusted(reviews: ReviewRow[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const review of reviews) {
    for (const s of review.suggestions) {
      if (!review.accepted.includes(s.id)) continue;
      if (s.kind === 'load') out[s.slug] = review.week;
      if (s.kind === 'max') out[s.lift] = review.week;
    }
  }
  return out;
}

function deloadWeeks(reviews: ReviewRow[]): number[] {
  return reviews
    .filter((r) => r.accepted.includes('deload'))
    .map((r) => r.week + 1);
}

export async function submitReview(
  client: DbClient,
  userId: string,
  programId: string,
  input: { week: number; answers: WeeklyAnswers },
  now: Date = new Date(),
): Promise<ReviewState> {
  const loaded = await load(client, userId, programId, now);
  if (!loaded || loaded.week !== input.week) throw new ApiError(409, 'review_not_due');
  const { program, config, plan, days, done, reviews, week } = loaded;
  const saved = reviews.find((r) => r.week === week);
  if (saved?.decided) return stateOf(loaded);

  const { sets, exercises } = await listTrendSets(client, userId, done);
  const count = (w: number) => ({
    done: days.filter((d) => d.week === w && d.status === 'done').length,
    planned: days.filter((d) => d.week === w).length,
  });
  const current = count(input.week);
  const previous = reviews.find((r) => r.week === input.week - 1);
  const lastDeload = Math.max(0, ...deloadWeeks(reviews).filter((w) => w <= input.week));
  const busiest = Math.max(...days.map((d) => setCount(days, d.week)));
  const suggestions = reviewWeek({
    goal: plan.goal,
    answers: input.answers,
    plan,
    data: {
      week: input.week,
      weeksTotal: program.weeks,
      doneDays: current.done,
      plannedDays: current.planned,
      weeksSinceDeload: input.week - lastDeload,
      trends: buildTrends({ exercises, sets }),
      previous: previous?.answers ?? null,
    },
    nextWeek: nextExercises(days, input.week + 1, plan),
    trainingMax: config.trainingMax,
    roundTo: config.roundTo,
    nextWeekReduced: setCount(days, input.week + 1) < busiest * 0.75,
    today: toLocalDate(now),
    lastAdjusted: lastAdjusted(reviews),
    ...(input.week > 1 && { previousDays: count(input.week - 1) }),
  });

  // Responder otra vez antes de decidir sustituye las sugerencias.
  const row = { answers: input.answers, suggestions };
  const { data: rows, error } = saved
    ? await client
        .from('program_reviews')
        .update(row)
        .eq('id', saved.id)
        .is('decided_at', null)
        .select('id')
    : await client
        .from('program_reviews')
        .insert({ user_id: userId, program_id: programId, week: input.week, ...row })
        .select('id');
  if (error && error.code !== '23505') throw new ApiError(500, 'server_error');
  // Otra pantalla contestó al mismo tiempo, o ya la decidió.
  if (error || !rows?.length) throw new ApiError(409, 'review_changed');
  return {
    status: 'suggestions',
    week: input.week,
    suggestions,
    accepted: [],
    seen: seenOf(suggestions),
    reported: [],
  };
}

export async function decideReview(
  client: DbClient,
  userId: string,
  programId: string,
  input: { week: number; accepted: string[]; seen?: string },
  now: Date = new Date(),
): Promise<ReviewState> {
  const loaded = await load(client, userId, programId, now);
  const saved = loaded?.reviews.find((r) => r.week === input.week);
  if (!loaded || !saved) throw new ApiError(404, 'review_not_found');
  // Una pestaña vieja no aplica en la semana 3 lo que era para la 2.
  if (loaded.week !== input.week) throw new ApiError(409, 'review_not_due');
  if (saved.decided) return stateOf(loaded);
  // Se contestó otra vez en otra pantalla: lo que se acepta ya no es lo que se vio.
  if (input.seen !== undefined && input.seen !== seenOf(saved.suggestions)) {
    throw new ApiError(409, 'review_changed');
  }

  const { config, plan, days } = loaded;
  const accepted = saved.suggestions.filter((s) => input.accepted.includes(s.id));
  const trainingMax: Partial<Record<MainLift, number>> = { ...config.trainingMax };
  for (const s of accepted) if (s.kind === 'max') trainingMax[s.lift] = s.toKg;

  const future = days.filter((d) => d.week > input.week && d.status === 'pending');
  const slugs = new Set(future.flatMap((d) => d.prescription.map((e) => e.slug)));
  const changed = applySuggestions(
    future.map((d) => ({ week: d.week, day: d.day, exercises: d.prescription })),
    accepted,
    {
      trainingMaxBefore: config.trainingMax,
      trainingMaxAfter: trainingMax,
      roundTo: config.roundTo,
      directGroups: Object.fromEntries(
        [...slugs].map((slug) => [slug, findExercise(slug)?.direct ?? []]),
      ),
      busiestSets: Math.max(0, ...days.map((d) => setCount(days, d.week))),
    },
  );
  const byDay = new Map(changed.map((d) => [`${d.week}:${d.day}`, d.exercises]));
  const planner: Partial<PlannerAnswers> = {
    // Lo que se cambió por molestia no vuelve en el siguiente bloque.
    excluded: [
      ...new Set([
        ...plan.excluded,
        ...accepted.flatMap((s) => (s.kind === 'swap' ? [s.slug] : [])),
      ]),
    ],
    ...(plan.powerlifting && {
      powerlifting: {
        ...plan.powerlifting,
        maxes: { ...plan.powerlifting.maxes, ...trainingMax },
      },
    }),
  };
  const { data: applied, error } = await client.rpc('apply_program_review', {
    p_review: saved.id,
    p_accepted: accepted.map((s) => s.id),
    p_days: future.map((d) => ({
      id: d.id,
      was: d.prescription,
      prescription: byDay.get(`${d.week}:${d.day}`) ?? d.prescription,
    })),
    p_config: { trainingMax },
    p_planner: planner,
  });
  if (error) throw rpcError(error);
  // Otra petición decidió antes: se muestra lo que quedó, no lo de esta.
  if (applied === false) return getReview(client, userId, programId, now);
  return {
    status: 'done',
    week: input.week,
    suggestions: saved.suggestions,
    accepted: accepted.map((s) => s.id),
    seen: seenOf(saved.suggestions),
    reported: [],
  };
}
