/**
 * Acceso a datos de los programas de fuerza. El cliente de datos es
 * inyectable. Un programa de coach (slug null) se lista y se muestra,
 * pero no se repite. Las sesiones ya entrenadas nunca se modifican.
 */
import { OWN, ownId } from '../coach/routine';
import type { DbClient } from '../db/client';
import { estimateOneRepMax } from '../prs/brzycki';
import { ApiError } from '../sessions/store';
import { toLocalDate } from '../stats/calendar';
import type { ProgramCreateInput } from '../validation/program';
import {
  findProgram,
  mergeExercises,
  PROGRAMS,
  toTrainingMax,
  type ProgramDayPlan,
  type ProgramDefinition,
} from './catalog';
import { loadsLegs } from '../cardio/cardio';
import { comingUp, nextUp } from './next';
import {
  finalMaxes,
  nextMaxes,
  testSets,
  type CycleResult,
  type MaxProposal,
  type Maxes,
  type TestSet,
} from './progression';
import {
  MAIN_LIFTS,
  type MainLift,
  type PrescribedExercise,
  type ProgramConfig,
} from './types';

export type ProgramStatus = 'active' | 'completed' | 'archived';
export type DayStatus = 'pending' | 'in_progress' | 'done';

export interface ProgramInfo {
  id: string;
  slug: string | null;
  name: string;
  weeks: number;
  status: ProgramStatus;
  startedOn: string | null;
  config: ProgramConfig | null;
}

export interface ProgramDayView {
  id: string;
  week: number;
  day: number;
  title: string;
  prescription: PrescribedExercise[];
  status: DayStatus;
  /** Sesión abierta o terminada de este día. */
  sessionId: string | null;
  /** Fecha local en que se hizo. */
  doneOn?: string | null;
}

export interface ActiveProgram extends ProgramInfo {
  totalDays: number;
  doneDays: number;
  nextDay: ProgramDayView | null;
  /** Fecha local en que toca `nextDay`; null si va por orden y no por día. */
  nextOn: string | null;
  /** Lo de los próximos siete días, si va por día: para elegir sin señal. */
  coming?: { day: ProgramDayView; on: string }[];
  /** Si hoy ya hizo algún día del programa, y si cargó pierna. */
  doneToday?: { on: string; legs: boolean };
}

export type CatalogEntry = Pick<
  ProgramDefinition,
  'slug' | 'name' | 'summary' | 'audience' | 'daysPerWeek' | 'weeks'
>;

type Row = Record<string, unknown>;

const PROGRAM_COLUMNS = 'id,user_id,slug,name,weeks,status,started_on,config,created_at';
const DAY_COLUMNS = 'id,program_id,week,day,title,prescription';
const BATCH = 150;
const E1RM_DAYS = 120;

export function batches<T>(items: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += BATCH) out.push(items.slice(i, i + BATCH));
  return out;
}

function toProgram(row: Row): ProgramInfo {
  const config = row.config as ProgramConfig | undefined;
  return {
    id: row.id as string,
    slug: (row.slug as string | null) ?? null,
    name: row.name as string,
    weeks: Number(row.weeks),
    status: row.status as ProgramStatus,
    startedOn: (row.started_on as string | null) ?? null,
    config: config?.trainingMax ? config : null,
  };
}

export async function listRows(client: DbClient, userId: string): Promise<ProgramInfo[]> {
  const { data, error } = await client
    .from('programs')
    .select(PROGRAM_COLUMNS)
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw new ApiError(500, 'server_error');
  return ((data ?? []) as Row[]).map(toProgram);
}

export async function loadProgram(
  client: DbClient,
  userId: string,
  id: string,
): Promise<ProgramInfo> {
  const { data, error } = await client
    .from('programs')
    .select(PROGRAM_COLUMNS)
    .eq('id', id)
    .eq('user_id', userId);
  if (error) throw new ApiError(500, 'server_error');
  const row = ((data ?? []) as Row[])[0];
  if (!row) throw new ApiError(404, 'program_not_found');
  return toProgram(row);
}

/** La prescripción viene de jsonb: lo que no tenga la forma se ignora. */
function toPrescription(value: unknown): PrescribedExercise[] {
  if (!Array.isArray(value)) return [];
  return (value as PrescribedExercise[]).filter(
    (e) => typeof e?.slug === 'string' && Array.isArray(e.sets),
  );
}

/** Días del programa, en orden, con el estado según sus sesiones. */
export async function listDays(
  client: DbClient,
  userId: string,
  programId: string,
): Promise<ProgramDayView[]> {
  const { data, error } = await client
    .from('program_days')
    .select(DAY_COLUMNS)
    .eq('program_id', programId)
    .order('week');
  if (error) throw new ApiError(500, 'server_error');
  const rows = (data ?? []) as Row[];
  const sessions: Row[] = [];
  for (const batch of batches(rows.map((row) => row.id as string))) {
    const { data: found, error: sessionsError } = await client
      .from('workout_sessions')
      .select('id,program_day_id,status,started_at')
      .eq('user_id', userId)
      .in('program_day_id', batch);
    if (sessionsError) throw new ApiError(500, 'server_error');
    sessions.push(...((found ?? []) as Row[]));
  }
  return rows
    .map((row): ProgramDayView => {
      const own = sessions.filter((s) => s.program_day_id === row.id);
      const done = own.find((s) => s.status === 'completed');
      const open = own.find((s) => s.status === 'active' || s.status === 'paused');
      return {
        id: row.id as string,
        week: Number(row.week),
        day: Number(row.day),
        title: (row.title as string) ?? '',
        prescription: toPrescription(row.prescription),
        status: done ? 'done' : open ? 'in_progress' : 'pending',
        sessionId: ((done ?? open)?.id as string | undefined) ?? null,
        doneOn: done?.started_at ? toLocalDate(String(done.started_at)) : null,
      };
    })
    .sort((a, b) => a.week - b.week || a.day - b.day);
}

function catalogEntries(): CatalogEntry[] {
  return PROGRAMS.map(({ slug, name, summary, audience, daysPerWeek, weeks }) => ({
    slug,
    name,
    summary,
    audience,
    daysPerWeek,
    weeks,
  }));
}

/** El propio va primero; el que asigna un coach no lo tapa. */
export function activeOf(programs: ProgramInfo[]): ProgramInfo | null {
  const running = programs.filter((p) => p.status === 'active');
  return running.find((p) => p.slug) ?? running[0] ?? null;
}

export async function listPrograms(
  client: DbClient,
  userId: string,
  now: Date = new Date(),
): Promise<{
  active: ActiveProgram | null;
  catalog: CatalogEntry[];
  past: ProgramInfo[];
}> {
  const rows = await listRows(client, userId);
  const current = activeOf(rows);
  let active: ActiveProgram | null = null;
  if (current) {
    const days = await listDays(client, userId, current.id);
    const today = toLocalDate(now);
    const next = nextUp(days, current.config?.weekdays, today);
    const coming = comingUp(days, current.config?.weekdays, today);
    const made = days.filter((d) => d.doneOn === today);
    active = {
      ...current,
      totalDays: days.length,
      doneDays: days.filter((d) => d.status === 'done').length,
      nextDay: next?.day ?? null,
      nextOn: next?.on ?? null,
      ...(coming.length > 0 && { coming }),
      ...(made.length > 0 && { doneToday: { on: today, legs: made.some((d) => loadsLegs(d.prescription)) } }),
    };
  }
  return {
    active,
    catalog: catalogEntries(),
    past: rows.filter((p) => p !== current),
  };
}

export async function getProgram(
  client: DbClient,
  userId: string,
  id: string,
  now: Date = new Date(),
): Promise<{ program: ProgramInfo; days: ProgramDayView[]; nextDayId: string | null }> {
  const program = await loadProgram(client, userId, id);
  const days = await listDays(client, userId, id);
  const next = nextUp(days, program.config?.weekdays, toLocalDate(now));
  return { program, days, nextDayId: next?.day.id ?? null };
}

/** Ids por slug: los de la biblioteca compartida y, con `propio:<id>`, los de la persona. */
export async function libraryIds(
  client: DbClient,
  slugs: string[],
): Promise<Map<string, string>> {
  const own = slugs.flatMap((slug) => ownId(slug) ?? []);
  const [shared, mine] = await Promise.all([
    client
      .from('exercises')
      .select('id,slug,user_id')
      .in('slug', slugs.filter((slug) => ownId(slug) === null)),
    own.length ? client.from('exercises').select('id,slug,user_id').in('id', own) : { data: [], error: null },
  ]);
  if (shared.error || mine.error) throw new ApiError(500, 'server_error');
  return new Map([
    ...((shared.data ?? []) as Row[])
      .filter((row) => row.user_id === null)
      .map((row): [string, string] => [row.slug as string, row.id as string]),
    // Qué propios se pueden leer lo decide la base: solo los suyos.
    ...((mine.data ?? []) as Row[])
      .filter((row) => row.user_id !== null)
      .map((row): [string, string] => [`${OWN}${row.id}`, row.id as string]),
  ]);
}

/** Mejor 1RM estimado de los últimos 120 días, o null sin datos. */
export async function getMaxes(
  client: DbClient,
  userId: string,
  now: Date = new Date(),
): Promise<Record<MainLift, number | null>> {
  const out: Record<MainLift, number | null> = {
    squat: null,
    'bench-press': null,
    deadlift: null,
    ohp: null,
  };
  const since = new Date(now.getTime() - E1RM_DAYS * 86_400_000).toISOString();
  const { data, error } = await client
    .from('workout_sessions')
    .select('id')
    .eq('user_id', userId)
    .eq('status', 'completed')
    .gte('started_at', since);
  if (error) throw new ApiError(500, 'server_error');
  const sessions = new Set(((data ?? []) as Row[]).map((row) => row.id as string));
  if (sessions.size === 0) return out;
  // El sumo es un peso muerto de competencia: cuenta la mejor marca.
  const sources: [MainLift, string][] = [
    ...MAIN_LIFTS.map((lift): [MainLift, string] => [lift, lift]),
    ['deadlift', 'sumo-deadlift'],
  ];
  const ids = await libraryIds(client, sources.map(([, slug]) => slug));
  for (const [lift, slug] of sources) {
    const exerciseId = ids.get(slug);
    if (!exerciseId) continue;
    const { data: sets, error: setsError } = await client
      .from('sets')
      .select('session_id,weight_kg,reps,deleted_at')
      .eq('user_id', userId)
      .eq('exercise_id', exerciseId)
      .eq('is_warmup', false)
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(1000);
    if (setsError) throw new ApiError(500, 'server_error');
    for (const set of (sets ?? []) as Row[]) {
      if (set.deleted_at || !sessions.has(set.session_id as string)) continue;
      const estimate = estimateOneRepMax(Number(set.weight_kg), Number(set.reps));
      if (estimate === null) continue;
      const kg = Math.round(estimate * 10) / 10;
      if (kg > (out[lift] ?? 0)) out[lift] = kg;
    }
  }
  return out;
}

async function assertNoActive(client: DbClient, userId: string, except?: string) {
  const rows = await listRows(client, userId);
  const active = rows.find(
    (p) => p.status === 'active' && p.slug && p.id !== except,
  );
  if (active) {
    throw new ApiError(409, 'active_program_exists', undefined, {
      programId: active.id,
    });
  }
}

function assertMaxes(definition: ProgramDefinition, maxes: Maxes) {
  const missing = definition.lifts.filter((lift) => !maxes[lift]);
  if (missing.length > 0) {
    throw new ApiError(400, 'missing_max', undefined, { lifts: missing });
  }
}

export interface NewProgram {
  slug: string;
  name: string;
  weeks: number;
  config: ProgramConfig;
  startedOn: string;
  days: ProgramDayPlan[];
}

/** Crea el programa y todos sus días; si algo falla no deja nada. */
export async function insertProgram(
  client: DbClient,
  userId: string,
  input: NewProgram,
): Promise<ProgramInfo> {
  const { data, error } = await client
    .from('programs')
    .insert({
      user_id: userId,
      coach_id: null,
      name: input.name,
      slug: input.slug,
      weeks: input.weeks,
      status: 'active',
      started_on: input.startedOn,
      config: input.config,
    })
    .select(PROGRAM_COLUMNS)
    .single();
  if (error || !data) throw new ApiError(500, 'server_error');
  const program = toProgram(data as Row);
  const rows = input.days.map((plan) => ({
    program_id: program.id,
    week: plan.week,
    day: plan.day,
    title: plan.title,
    prescription: plan.exercises,
  }));
  try {
    for (const batch of batches(rows)) {
      const { error: daysError } = await client.from('program_days').insert(batch);
      if (daysError) throw new Error('program_days_failed');
    }
  } catch {
    await client.from('programs').delete().eq('id', program.id).eq('user_id', userId);
    throw new ApiError(500, 'server_error');
  }
  return program;
}

const fromDefinition = (
  definition: ProgramDefinition,
  config: ProgramConfig,
  startedOn: string,
): NewProgram => ({
  slug: definition.slug,
  name: definition.name,
  weeks: definition.weeks,
  config,
  startedOn,
  days: definition.build(config),
});

export async function createProgram(
  client: DbClient,
  userId: string,
  input: ProgramCreateInput,
): Promise<ProgramInfo> {
  const definition = findProgram(input.slug);
  if (!definition) throw new ApiError(404, 'program_not_found');
  assertMaxes(definition, input.maxes);
  await assertNoActive(client, userId);
  return insertProgram(
    client,
    userId,
    fromDefinition(
      definition,
      {
        trainingMax: toTrainingMax(definition, input.maxes),
        roundTo: input.roundTo,
        cycle: 1,
      },
      input.startedOn,
    ),
  );
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.round(value)));

/** Todas las filas con las mismas claves (insert múltiple de PostgREST). */
export function toSessionExercises(
  sessionId: string,
  prescription: PrescribedExercise[],
  ids: Map<string, string>,
) {
  return mergeExercises(prescription)
    .filter((e) => e.sets.length > 0)
    .map((e, position) => {
      const rir = e.sets.find((s) => s.rir != null)?.rir;
      return {
        session_id: sessionId,
        exercise_id: ids.get(e.slug)!,
        position,
        target_sets: clamp(e.sets.length, 1, 20),
        target_rep_min: clamp(Math.min(...e.sets.map((s) => s.reps)), 1, 100),
        target_rep_max: clamp(
          Math.max(...e.sets.map((s) => s.repsMax ?? s.reps)),
          1,
          100,
        ),
        target_rir: rir == null ? null : clamp(rir, 0, 10),
        target_rest_s: clamp(e.restS ?? 0, 0, 900),
        planned_sets: e.sets,
        notes: (e.notes ?? '').slice(0, 500),
      };
    });
}

/** Empieza la sesión de un día del programa. */
export async function startProgramDay(
  client: DbClient,
  userId: string,
  programId: string,
  dayId: string,
  clientId: string,
): Promise<{ sessionId: string }> {
  const program = await loadProgram(client, userId, programId);
  if (program.status !== 'active') throw new ApiError(409, 'program_not_active');
  const { data: dayRows, error: dayError } = await client
    .from('program_days')
    .select(DAY_COLUMNS)
    .eq('id', dayId)
    .eq('program_id', programId);
  if (dayError) throw new ApiError(500, 'server_error');
  const day = ((dayRows ?? []) as Row[])[0];
  if (!day) throw new ApiError(404, 'day_not_found');

  const { data: done, error: doneError } = await client
    .from('workout_sessions')
    .select('id')
    .eq('user_id', userId)
    .eq('program_day_id', dayId)
    .in('status', ['completed']);
  if (doneError) throw new ApiError(500, 'server_error');
  if ((done ?? []).length > 0) throw new ApiError(409, 'day_done');

  const { data: open, error: openError } = await client
    .from('workout_sessions')
    .select('id')
    .eq('user_id', userId)
    .in('status', ['active', 'paused']);
  if (openError) throw new ApiError(500, 'server_error');
  const running = ((open ?? []) as Row[])[0];
  if (running) {
    throw new ApiError(409, 'active_session_exists', undefined, {
      sessionId: running.id,
    });
  }

  const prescription = toPrescription(day.prescription).filter((e) => e.sets.length > 0);
  if (prescription.length === 0) throw new ApiError(409, 'empty_day');
  const ids = await libraryIds(client, [...new Set(prescription.map((e) => e.slug))]);
  if (prescription.some((e) => !ids.has(e.slug))) {
    throw new ApiError(409, 'exercise_missing');
  }

  const { data, error } = await client
    .from('workout_sessions')
    .insert({
      // El teléfono pone el número: así existe antes de llegar aquí.
      id: clientId,
      client_id: clientId,
      user_id: userId,
      program_day_id: dayId,
      template_id: null,
      status: 'active',
      started_at: new Date().toISOString(),
      notes: '',
      survey_pre: {},
      survey_post: {},
    })
    .select('id')
    .single();
  if (error || !data) throw new ApiError(500, 'server_error');
  const sessionId = (data as Row).id as string;
  const { error: planError } = await client
    .from('session_exercises')
    .insert(toSessionExercises(sessionId, prescription, ids));
  if (planError) {
    await client
      .from('workout_sessions')
      .delete()
      .eq('id', sessionId)
      .eq('user_id', userId);
    throw new ApiError(500, 'server_error');
  }
  return { sessionId };
}

export async function setStatus(
  client: DbClient,
  userId: string,
  id: string,
  status: ProgramStatus,
) {
  const { error } = await client
    .from('programs')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', userId);
  if (error) throw new ApiError(500, 'server_error');
}

export async function finishProgram(
  client: DbClient,
  userId: string,
  id: string,
  status: 'completed' | 'archived',
): Promise<ProgramInfo> {
  const program = await loadProgram(client, userId, id);
  if (program.status !== 'active') throw new ApiError(409, 'program_not_active');
  await setStatus(client, userId, id, status);
  return { ...program, status };
}

/** Un programa que se puede repetir: propio del catálogo y terminado. */
async function loadRepeatable(client: DbClient, userId: string, id: string) {
  const program = await loadProgram(client, userId, id);
  const definition = findProgram(program.slug);
  if (!definition || !program.config) throw new ApiError(409, 'not_repeatable');
  const days = await listDays(client, userId, id);
  const allDone = days.length > 0 && days.every((d) => d.status === 'done');
  if (program.status === 'active' && !allDone) {
    throw new ApiError(409, 'program_not_finished');
  }
  return { program, config: program.config, definition, days };
}

/** ¿Alguna serie efectiva alcanzó el peso y las reps previstas? */
async function judge(
  client: DbClient,
  userId: string,
  days: ProgramDayView[],
  tests: TestSet[],
  ids: Map<string, string>,
): Promise<Partial<Record<MainLift, CycleResult[]>>> {
  const out: Partial<Record<MainLift, CycleResult[]>> = {};
  for (const test of tests) {
    const day = days.find((d) => d.id === test.dayId);
    const exerciseId = ids.get(test.lift);
    let result: CycleResult = null;
    if (day?.status === 'done' && day.sessionId && exerciseId) {
      const { data, error } = await client
        .from('sets')
        .select('weight_kg,reps,deleted_at')
        .eq('user_id', userId)
        .eq('session_id', day.sessionId)
        .eq('exercise_id', exerciseId)
        .eq('is_warmup', false);
      if (error) throw new ApiError(500, 'server_error');
      const sets = ((data ?? []) as Row[]).filter((s) => !s.deleted_at);
      if (sets.length > 0) {
        result = sets.some(
          (s) =>
            Number(s.weight_kg) >= test.weightKg - 0.01 &&
            Number(s.reps) >= test.reps,
        );
      }
    }
    (out[test.lift] ??= []).push(result);
  }
  return out;
}

/** Máximos propuestos para repetir. No escribe nada. */
export async function proposeNextCycle(
  client: DbClient,
  userId: string,
  id: string,
): Promise<{ cycle: number; proposals: MaxProposal[] }> {
  const { program, config, definition, days } = await loadRepeatable(client, userId, id);
  const ids = await libraryIds(client, [...MAIN_LIFTS]);
  const results = await judge(
    client,
    userId,
    days,
    testSets(days, definition.cycleWeeks),
    ids,
  );
  // El programa anterior del mismo tipo cuenta para «dos ciclos seguidos».
  const previous = (await listRows(client, userId)).find(
    (p) => p.slug === program.slug && p.config?.cycle === config.cycle - 1,
  );
  if (previous) {
    const before = await listDays(client, userId, previous.id);
    const older = await judge(
      client,
      userId,
      before,
      testSets(before, definition.cycleWeeks),
      ids,
    );
    for (const lift of definition.lifts) {
      results[lift] = [...(older[lift] ?? []), ...(results[lift] ?? [])];
    }
  }
  return {
    cycle: config.cycle + 1,
    proposals: nextMaxes(finalMaxes(definition, config), results),
  };
}

/** Crea el siguiente ciclo con los máximos que el usuario aceptó. */
export async function createNextCycle(
  client: DbClient,
  userId: string,
  id: string,
  maxes: Maxes,
  startedOn: string,
): Promise<ProgramInfo> {
  const { program, config, definition } = await loadRepeatable(client, userId, id);
  assertMaxes(definition, maxes);
  await assertNoActive(client, userId, id);
  const wasActive = program.status === 'active';
  if (wasActive) await setStatus(client, userId, id, 'completed');
  try {
    return await insertProgram(
      client,
      userId,
      fromDefinition(
        definition,
        { trainingMax: maxes, roundTo: config.roundTo, cycle: config.cycle + 1 },
        startedOn,
      ),
    );
  } catch (e) {
    if (wasActive) await setStatus(client, userId, id, 'active');
    throw e;
  }
}
