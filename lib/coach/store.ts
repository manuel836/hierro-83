/**
 * Acceso a datos de coaching — Hierro 83 (T10, S18, F07).
 *
 * El cliente Supabase es inyectable (patrón T0/T1/T9): las
 * rutas pasan getSupabaseClient(); los tests pasan un cliente
 * falso. La visibilidad la impone RLS en la base de datos
 * (función SQL `is_active_coach` sobre `coach_clients` con
 * status = 'active'); el store nunca amplía lo que RLS
 * permite y además comprueba la relación activa antes de
 * leer o escribir, para devolver 403 con código tipado en
 * vez de un vacío indistinguible.
 *
 * Reglas duras (en base de datos, no en pantalla):
 * - Un coach solo ve a un cliente con relación activa.
 *   Sin relación activa → 403 `forbidden`, sin distinguir
 *   entre "cliente inexistente" y "sin acceso".
 * - La lista del coach solo incluye relaciones activas
 *   (archived/former quedan fuera).
 * - Asignar programa u objetivo solo lo puede hacer el
 *   coach activo. El objetivo se actualiza si ya existe
 *   uno para ese applies_to (sin duplicar fila); un
 *   applies_to distinto es una fila distinta.
 * - En v1 el coach y el atleta son la misma persona
 *   (Manuel), pero el schema prohíbe coach_id = client_id
 *   (`coach_is_not_client`); la separación coach/cliente
 *   se implementa desde el día 1 con clientes distintos y
 *   el caso auto-coach queda para decisión de schema en T14.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { ApiError } from '../sessions/store';
import type {
  ProgramAssignInput,
  TargetAssignInput,
} from '../validation/coach';

/** Mínimo que el store necesita del cliente Supabase. */
export type CoachStoreClient = Pick<SupabaseClient, 'from' | 'auth'>;

type Row = Record<string, unknown>;

export interface CoachClientSummary {
  id: string;
  clientId: string;
  name: string | null;
  email: string | null;
  since: string | null;
}

export interface ClientOverviewSession {
  id: string;
  status: string | null;
  startedAt: string | null;
  setsCount: number;
}

export interface ClientOverviewWeightLog {
  logDate: string;
  weightKg: number;
}

export interface ClientOverviewTarget {
  appliesTo: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface ClientOverviewFoodLog {
  id: string;
  logDate: string;
  meal: string | null;
  kcal: number | null;
}

export interface ClientOverview {
  client: { id: string; name: string | null; email: string | null };
  sessions: ClientOverviewSession[];
  weightLogs: ClientOverviewWeightLog[];
  nutritionTargets: ClientOverviewTarget[];
  recentFoodLogs: ClientOverviewFoodLog[];
}

export interface AssignedProgram {
  id: string;
  user_id: string;
  coach_id: string;
  name: string;
  weeks: number;
  status: string;
}

export interface AssignedTarget {
  id: string;
  user_id: string;
  applies_to: string;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

/** ¿Existe una relación coach↔cliente activa? (espejo de `is_active_coach`). */
export async function isActiveCoach(
  client: CoachStoreClient,
  coachId: string,
  clientId: string,
): Promise<boolean> {
  const { data, error } = await client
    .from('coach_clients')
    .select('id')
    .eq('coach_id', coachId)
    .eq('client_id', clientId)
    .eq('status', 'active');
  if (error) throw new ApiError(500, 'server_error');
  return (data ?? []).length > 0;
}

async function requireActiveCoach(
  client: CoachStoreClient,
  coachId: string,
  clientId: string,
): Promise<void> {
  if (!(await isActiveCoach(client, coachId, clientId))) {
    throw new ApiError(403, 'forbidden');
  }
}

/** Clientes con relación activa para este coach. */
export async function listClients(
  client: CoachStoreClient,
  coachId: string,
): Promise<CoachClientSummary[]> {
  const { data: links, error } = await client
    .from('coach_clients')
    .select('id, client_id, created_at')
    .eq('coach_id', coachId)
    .eq('status', 'active');
  if (error) throw new ApiError(500, 'server_error');
  const rows = (links ?? []) as Row[];
  if (rows.length === 0) return [];
  const clientIds = rows.map((r) => r.client_id as string);
  const { data: profiles, error: profileError } = await client
    .from('profiles')
    .select('id, name, email')
    .in('id', clientIds);
  if (profileError) throw new ApiError(500, 'server_error');
  const byId = new Map(
    ((profiles ?? []) as Row[]).map((p) => [p.id as string, p]),
  );
  return rows.map((r) => {
    const profile = byId.get(r.client_id as string);
    return {
      id: r.id as string,
      clientId: r.client_id as string,
      name: (profile?.name as string | null) ?? null,
      email: (profile?.email as string | null) ?? null,
      since: (r.created_at as string | null) ?? null,
    };
  });
}

/**
 * Overview del cliente para el coach: sesiones (T3), peso
 * (T7) y nutrición (T6). Solo con relación activa; si no,
 * 403. Si el perfil no existe, 404.
 */
export async function getClientOverview(
  client: CoachStoreClient,
  coachId: string,
  clientId: string,
): Promise<ClientOverview> {
  await requireActiveCoach(client, coachId, clientId);

  const { data: profile, error: profileError } = await client
    .from('profiles')
    .select('id, name, email')
    .eq('id', clientId)
    .single();
  if (profileError || !profile) throw new ApiError(404, 'not_found');
  const profileRow = profile as Row;

  const { data: sessions, error: sessionsError } = await client
    .from('workout_sessions')
    .select('id, status, started_at')
    .eq('user_id', clientId)
    .order('started_at', { ascending: false })
    .limit(10);
  if (sessionsError) throw new ApiError(500, 'server_error');
  const sessionRows = (sessions ?? []) as Row[];

  const sessionIds = sessionRows.map((s) => s.id as string);
  let setsBySession = new Map<string, number>();
  if (sessionIds.length > 0) {
    const { data: sets, error: setsError } = await client
      .from('sets')
      .select('session_id')
      .in('session_id', sessionIds);
    if (setsError) throw new ApiError(500, 'server_error');
    for (const set of (sets ?? []) as Row[]) {
      const key = set.session_id as string;
      setsBySession.set(key, (setsBySession.get(key) ?? 0) + 1);
    }
  }

  const { data: weightLogs, error: weightError } = await client
    .from('body_weight_logs')
    .select('log_date, weight_kg')
    .eq('user_id', clientId)
    .order('log_date', { ascending: false })
    .limit(30);
  if (weightError) throw new ApiError(500, 'server_error');

  const { data: targets, error: targetsError } = await client
    .from('nutrition_targets')
    .select('applies_to, kcal, protein_g, carbs_g, fat_g')
    .eq('user_id', clientId);
  if (targetsError) throw new ApiError(500, 'server_error');

  const { data: foodLogs, error: foodError } = await client
    .from('food_logs')
    .select('id, log_date, meal, kcal')
    .eq('user_id', clientId)
    .order('log_date', { ascending: false })
    .limit(20);
  if (foodError) throw new ApiError(500, 'server_error');

  return {
    client: {
      id: profileRow.id as string,
      name: (profileRow.name as string | null) ?? null,
      email: (profileRow.email as string | null) ?? null,
    },
    sessions: sessionRows.map((s) => ({
      id: s.id as string,
      status: (s.status as string | null) ?? null,
      startedAt: (s.started_at as string | null) ?? null,
      setsCount: setsBySession.get(s.id as string) ?? 0,
    })),
    weightLogs: ((weightLogs ?? []) as Row[]).map((w) => ({
      logDate: w.log_date as string,
      weightKg: w.weight_kg as number,
    })),
    nutritionTargets: ((targets ?? []) as Row[]).map((t) => ({
      appliesTo: t.applies_to as string,
      kcal: t.kcal as number,
      proteinG: t.protein_g as number,
      carbsG: t.carbs_g as number,
      fatG: t.fat_g as number,
    })),
    recentFoodLogs: ((foodLogs ?? []) as Row[]).map((f) => ({
      id: f.id as string,
      logDate: f.log_date as string,
      meal: (f.meal as string | null) ?? null,
      kcal: (f.kcal as number | null) ?? null,
    })),
  };
}

/** El coach activo asigna un programa al cliente. */
export async function assignProgram(
  client: CoachStoreClient,
  coachId: string,
  clientId: string,
  input: ProgramAssignInput,
): Promise<AssignedProgram> {
  await requireActiveCoach(client, coachId, clientId);
  const { data, error } = await client
    .from('programs')
    .insert({
      user_id: clientId,
      coach_id: coachId,
      name: input.name,
      weeks: input.weeks,
      status: 'active',
    })
    .select()
    .single();
  if (error || !data) throw new ApiError(500, 'server_error');
  return data as unknown as AssignedProgram;
}

/**
 * El coach activo asigna (o actualiza) el objetivo de
 * nutrición del cliente para un applies_to. Sin duplicar:
 * si ya existe uno para ese applies_to, se actualiza.
 */
export async function assignNutritionTarget(
  client: CoachStoreClient,
  coachId: string,
  clientId: string,
  input: TargetAssignInput,
): Promise<AssignedTarget> {
  await requireActiveCoach(client, coachId, clientId);
  const { data: existing } = await client
    .from('nutrition_targets')
    .select('id')
    .eq('user_id', clientId)
    .eq('applies_to', input.applies_to)
    .single();
  const patch = {
    kcal: input.kcal,
    protein_g: input.protein_g,
    carbs_g: input.carbs_g,
    fat_g: input.fat_g,
  };
  if (existing) {
    const { data, error } = await client
      .from('nutrition_targets')
      .update(patch)
      .eq('id', (existing as Row).id as string)
      .select()
      .single();
    if (error || !data) throw new ApiError(500, 'server_error');
    return data as unknown as AssignedTarget;
  }
  const { data, error } = await client
    .from('nutrition_targets')
    .insert({ user_id: clientId, ...patch, applies_to: input.applies_to })
    .select()
    .single();
  if (error || !data) throw new ApiError(500, 'server_error');
  return data as unknown as AssignedTarget;
}
