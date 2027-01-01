/**
 * Rutinas personalizadas y sus revisiones semanales. El plan y las
 * sugerencias se calculan aquí con los motores puros; nada se aplica
 * sin que la persona lo acepte.
 */
import { OWN, ownId } from '../coach/routine';
import type { DbClient } from '../db/client';
import { orderFrom } from '../programs/next';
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
import type { ReviewStatus } from '../weekly/types';
import { seenOf } from '../reviews';
import { applySuggestions } from './apply';
import { buildPlan } from './plan';
import { alternativesFor, findExercise, liftOf } from './pool';
import { isTaper, reviewWeek, type NextExercise } from './review';
import { buildTrends, type TrendSet } from './trends';
import type {
  ExerciseTrend,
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
      .select('id,slug,name,user_id')
      .in('id', [input.fromExerciseId, input.toExerciseId]),
  ]);
  if (found.error || exercises.error) throw new ApiError(500, 'server_error');
  const programId = ((found.data ?? []) as Row[])[0]?.program_id;
  if (!programId) throw new ApiError(404, 'day_not_found');
  const byId = new Map(((exercises.data ?? []) as Row[]).map((e) => [e.id, e]));
  const from = byId.get(input.fromExerciseId);
  const to = byId.get(input.toExerciseId);
  if (!from || !to) throw new ApiError(404, 'exercise_not_found');
  // El programa guarda slugs; a un ejercicio propio se le nombra por su id.
  const slugOf = (e: Row) => (e.slug ? String(e.slug) : e.user_id ? `${OWN}${e.id}` : null);
  const [fromSlug, toSlug] = [slugOf(from), slugOf(to)];
  if (!fromSlug || !toSlug) throw new ApiError(409, 'exercise_not_in_library');

  const program = await loadProgram(client, userId, String(programId));
  if (program.status !== 'active') throw new ApiError(409, 'program_not_active');
  const days = (await listDays(client, userId, program.id)).filter(
    (d) => d.status === 'pending' && d.prescription.some((e) => e.slug === fromSlug),
  );
  const changed = applySuggestions(
    days.map((d) => ({ week: d.week, day: d.day, exercises: d.prescription })),
    [
      {
        id: 'swap',
        kind: 'swap',
        slug: fromSlug,
        toSlug,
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
    p_slug: fromSlug,
    // Uno propio no es equipo del gimnasio: no va a gym_profile.
    p_list: input.reason === 'unavailable' && ownId(fromSlug) === null ? 'unavailable' : 'excluded',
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
  // Con su semana repartida, empieza en el primer día que le toque: el lunes no espera a nadie.
  const order = answers.dayFocus?.length ? orderFrom(answers.weekdays, startedOn) : null;
  const inWeek = [...answers.weekdays].sort((a, b) => a - b);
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
      ...(order && { weekdays: order }),
      planner: answers,
    },
    p_days: plan.days.map((day) => ({
      week: day.week,
      day: order ? order.indexOf(inWeek[day.day - 1]) + 1 : day.day,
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

/** La rutina a la medida en curso, con lo que hace falta para revisarla; null sin una. */
export async function openReview(
  client: DbClient,
  userId: string,
  program: ProgramInfo | null,
  now: Date = new Date(),
) {
  const plan = program?.config?.planner;
  if (!program?.config || !plan || program.status !== 'active') return null;
  const days = await listDays(client, userId, program.id);
  const [done, reviews] = await Promise.all([
    listDone(client, userId, days),
    listReviews(client, program.id),
  ]);
  const today = toLocalDate(now);
  const week = weekToReview(days, done, today);
  const saved = week === null ? undefined : reviews.find((r) => r.week === week);
  const last = Math.max(0, ...days.map((d) => d.week));
  /** Le quedan semanas por revisar: la última no se revisa. */
  const more = days.some((d) => d.week > (week ?? 0) && d.week < last);
  const status: ReviewStatus =
    week === null ? 'none' : !saved ? 'questions' : saved.decided ? 'done' : 'suggestions';
  return { program, config: program.config, plan, days, done, reviews, week, saved, status, more, today };
}

export type OpenReview = NonNullable<Awaited<ReturnType<typeof openReview>>>;

/** Molestias que ya contó al terminar los entrenos de esa semana: la peor de cada zona. */
export async function reportedPain(
  client: DbClient,
  open: OpenReview,
): Promise<WeeklyAnswers['pain']> {
  const { data, error } = await client
    .from('session_feedback')
    .select('feedback')
    .in('session_id', open.done.filter((s) => s.week === open.week).map((s) => s.id));
  if (error) throw new ApiError(500, 'server_error');
  const worst = new Map<SoreArea, number>();
  for (const row of (data ?? []) as { feedback: SessionFeedback }[]) {
    const pain = row.feedback.pain;
    if (pain && pain.level > 0) {
      worst.set(pain.area, Math.max(worst.get(pain.area) ?? 0, pain.level));
    }
  }
  return [...worst].map(([area, level]) => ({ area, level }));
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

export async function readTrends(client: DbClient, userId: string, open: OpenReview) {
  return buildTrends(await listTrendSets(client, userId, open.done));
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

/** Días hechos y previstos de una semana del programa. */
export const daysOf = ({ days }: OpenReview, week: number) => ({
  done: days.filter((d) => d.week === week && d.status === 'done').length,
  planned: days.filter((d) => d.week === week).length,
});

/** El programa ya trae ligera esa semana. */
const isReduced = (days: ProgramDayView[], week: number) =>
  setCount(days, week) < Math.max(0, ...days.map((d) => setCount(days, d.week))) * 0.75;

/** Lo que trae la semana que sigue a la última que cerró. Si la acabó o dejó de entrenar, nada. */
export function comingWeek({ program, plan, days, done, reviews, saved, week: closed, today }: OpenReview) {
  const week = closed ?? 0;
  const going =
    days.some((d) => d.week > week && d.status !== 'done') &&
    done.some((s) => s.date > addDays(today, -7));
  return {
    light: going && (isReduced(days, week + 1) || deloadWeeks(reviews).includes(week + 1)),
    /** Aceptó sumar series en ella. */
    more:
      going &&
      (saved?.suggestions ?? []).some(
        (s) => s.kind === 'sets' && s.delta > 0 && saved!.accepted.includes(s.id),
      ),
    // La fecha de su competencia cuenta aunque esta semana descanse.
    taper: isTaper({
      goal: plan.goal,
      plan,
      today,
      data: { week: going ? week : -Infinity, weeksTotal: program.weeks },
    }),
  };
}

export interface TrainingInput {
  answers: WeeklyAnswers;
  trends: ExerciseTrend[];
  /** Levantamientos cuya barra subió más lento en los videos de la semana. */
  slower: MainLift[];
}

/** Lo que propone el motor para la semana que se revisa. */
export function proposeReview(
  open: OpenReview,
  { answers, trends, slower }: TrainingInput,
): Suggestion[] {
  const { program, config, plan, days, reviews, today } = open;
  const week = open.week!;
  const lastDeload = Math.max(0, ...deloadWeeks(reviews).filter((w) => w <= week));
  const { done: doneDays, planned: plannedDays } = daysOf(open, week);
  return reviewWeek({
    goal: plan.goal,
    answers,
    plan,
    data: {
      week,
      weeksTotal: program.weeks,
      doneDays,
      plannedDays,
      weeksSinceDeload: week - lastDeload,
      trends,
      previous: reviews.find((r) => r.week === week - 1)?.answers ?? null,
    },
    nextWeek: nextExercises(days, week + 1, plan),
    trainingMax: config.trainingMax,
    roundTo: config.roundTo,
    nextWeekReduced: isReduced(days, week + 1),
    today,
    lastAdjusted: lastAdjusted(reviews),
    slower,
    ...(week > 1 && { previousDays: daysOf(open, week - 1) }),
  });
}

/** Guarda respuestas y sugerencias. Responder otra vez antes de decidir las sustituye. */
export async function saveReview(
  client: DbClient,
  userId: string,
  { program, saved, week }: OpenReview,
  row: { answers: WeeklyAnswers; suggestions: Suggestion[] },
): Promise<void> {
  const { data: rows, error } = saved
    ? await client
        .from('program_reviews')
        .update(row)
        .eq('id', saved.id)
        .is('decided_at', null)
        .select('id')
    : await client
        .from('program_reviews')
        .insert({ user_id: userId, program_id: program.id, week, ...row })
        .select('id');
  if (error && error.code !== '23505') throw new ApiError(500, 'server_error');
  // Otra pantalla contestó al mismo tiempo, o ya la decidió.
  if (error || !rows?.length) throw new ApiError(409, 'review_changed');
}

/** Aplica lo aceptado, todo o nada. Ya decidida, no hace nada: reintentar es seguro. */
export async function decideReview(
  client: DbClient,
  { config, plan, days, saved, week }: OpenReview,
  input: { accepted: string[]; seen: string },
): Promise<void> {
  if (!saved || week === null) throw new ApiError(409, 'review_changed');
  if (saved.decided) return;
  // Se contestó otra vez en otra pantalla: lo que se acepta ya no es lo que se vio.
  if (input.seen !== seenOf(saved.suggestions)) throw new ApiError(409, 'review_changed');

  const accepted = saved.suggestions.filter((s) => input.accepted.includes(s.id));
  const trainingMax: Partial<Record<MainLift, number>> = { ...config.trainingMax };
  for (const s of accepted) if (s.kind === 'max') trainingMax[s.lift] = s.toKg;

  const future = days.filter((d) => d.week > week && d.status === 'pending');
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
  // false: otra petición decidió antes, y vale lo que quedó.
  const { error } = await client.rpc('apply_program_review', {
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
}
