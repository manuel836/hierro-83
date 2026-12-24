/**
 * Sync offline-first — Hierro 83 (T8, el riesgo nº 1).
 *
 * - Local primero: guardar offline escribe en Dexie y encola
 *   en syncQueue (saveSetOffline / saveFoodLogOffline /
 *   saveWeightLogOffline). Nada se borra local sin confirmar.
 * - Push idempotente por client_id (sets, food_logs) o por
 *   (usuario, día) en peso: body_weight_logs no tiene columna
 *   client_id en schema.sql, así que su clave natural es
 *   (user_id, log_date) con el índice único
 *   `weight_one_per_user_day` (mismo criterio que T7).
 * - Última escritura gana por updated_at, salvo valor vacío:
 *   un cambio vacío nunca sobrescribe un valor del servidor,
 *   aunque traiga un updated_at posterior → conflicto.
 * - Un cambio más viejo que el del servidor es conflicto
 *   'stale', no se aplica. Un reintento idéntico se devuelve
 *   como applied con deduped: true, sin duplicar.
 * - Pull: cambios del servidor posteriores a `since`; al
 *   aplicarlos en local, un pendiente local gana (se salta).
 * - El cliente de datos es inyectable (patrón T1–T7): las
 *   rutas pasan getServerClient(); los tests pasan un
 *   cliente falso. La visibilidad la impone RLS.
 */
import type { DbClient } from '../db/client';
import {
  db,
  localSets,
  localSyncQueue,
  type LocalSet,
  type SyncQueueEntry,
} from '../db/dexie';

/** Mínimo que el sync necesita del cliente de datos. */
export type SyncRemoteClient = DbClient;

export type SyncEntity = 'sets' | 'foodLogs' | 'weightLogs';
export type SyncOperation = 'create' | 'update' | 'delete';

export interface SyncChange {
  entity: SyncEntity;
  clientId: string;
  operation: SyncOperation;
  /** Payload con los campos del registro (camelCase, como en local). */
  payload: Record<string, unknown>;
  /** ISO UTC del cambio local. */
  updatedAt: string;
}

export interface AppliedEntry {
  entity: SyncEntity;
  clientId: string;
  deduped?: boolean;
}

export type ConflictReason =
  | 'empty_value'
  | 'stale'
  | 'invalid'
  | 'not_found'
  | 'server_error';

export interface ConflictEntry {
  entity: SyncEntity;
  clientId: string;
  reason: ConflictReason;
}

export interface PushResult {
  applied: AppliedEntry[];
  conflicts: ConflictEntry[];
}

export interface PullResult {
  applied: SyncChange[];
  skipped: SyncChange[];
}

/** La cola de Dexie admite sessions/checkIns (T0), pero el push
 * de T8 solo cubre sets, foodLogs y weightLogs. */
function isSyncEntity(
  entity: SyncQueueEntry['entity'],
): entity is SyncEntity {
  return entity === 'sets' || entity === 'foodLogs' || entity === 'weightLogs';
}

/** ¿Tiene el navegador conexión? En node (tests) se asume que sí. */
export function isOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine;
}

function notifyQueueChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('hierro83:sync-queue-changed'));
  }
}

/** ¿Es un valor vacío? Un vacío nunca sobrescribe al servidor. */
export function isEmptyChange(change: SyncChange): boolean {
  const p = change.payload;
  if (change.entity === 'sets') {
    const weight = Number(p.weightKg ?? 0);
    const reps = Number(p.reps ?? 0);
    const noLoad = p.bodyweight === true && weight === 0;
    return !(weight > 0 || noLoad) || !(reps > 0);
  }
  if (change.entity === 'foodLogs') {
    return !(Number(p.servings ?? 0) > 0);
  }
  // weightLogs
  return !(Number(p.weightKg ?? 0) > 0);
}

function toNumber(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function sameSetPayload(
  a: Record<string, unknown>,
  b: Record<string, unknown>,
): boolean {
  return (
    a.sessionId === b.sessionId &&
    a.exerciseId === b.exerciseId &&
    Number(a.setIndex ?? 0) === Number(b.setIndex ?? 0) &&
    a.side === b.side &&
    toNumber(a.weightKg) === toNumber(b.weightKg) &&
    toNumber(a.reps) === toNumber(b.reps) &&
    (a.rir ?? null) === (b.rir ?? null) &&
    Boolean(a.isWarmup) === Boolean(b.isWarmup) &&
    (a.notes ?? '') === (b.notes ?? '')
  );
}

function sameFoodPayload(
  a: Record<string, unknown>,
  b: Record<string, unknown>,
): boolean {
  return (
    a.foodId === b.foodId &&
    a.logDate === b.logDate &&
    a.meal === b.meal &&
    toNumber(a.servings) === toNumber(b.servings) &&
    toNumber(a.kcal) === toNumber(b.kcal) &&
    toNumber(a.proteinG) === toNumber(b.proteinG) &&
    toNumber(a.carbsG) === toNumber(b.carbsG) &&
    toNumber(a.fatG) === toNumber(b.fatG)
  );
}

function sameWeightPayload(
  a: Record<string, unknown>,
  b: Record<string, unknown>,
): boolean {
  return (
    a.logDate === b.logDate &&
    toNumber(a.weightKg) === toNumber(b.weightKg) &&
    (a.source ?? 'manual') === (b.source ?? 'manual')
  );
}

function samePayload(change: SyncChange, existing: Row): boolean {
  if (change.entity === 'sets') {
    return sameSetPayload(change.payload, {
      sessionId: existing.session_id,
      exerciseId: existing.exercise_id,
      setIndex: existing.set_index,
      side: existing.side,
      weightKg: existing.weight_kg,
      reps: existing.reps,
      rir: existing.rir,
      isWarmup: existing.is_warmup,
      notes: existing.notes,
    });
  }
  if (change.entity === 'foodLogs') {
    return sameFoodPayload(change.payload, {
      foodId: existing.food_id,
      logDate: existing.log_date,
      meal: existing.meal,
      servings: existing.servings,
      kcal: existing.kcal,
      proteinG: existing.protein_g,
      carbsG: existing.carbs_g,
      fatG: existing.fat_g,
    });
  }
  return sameWeightPayload(change.payload, {
    logDate: existing.log_date,
    weightKg: existing.weight_kg,
    source: existing.source,
  });
}

type Row = Record<string, unknown>;

const SET_COLUMNS =
  'id,client_id,session_id,user_id,exercise_id,set_index,side,weight_kg,reps,rir,is_warmup,set_type,notes,is_pr,created_at,updated_at';
const FOOD_LOG_COLUMNS =
  'id,client_id,user_id,food_id,log_date,meal,servings,kcal,protein_g,carbs_g,fat_g,created_at,updated_at';
const WEIGHT_COLUMNS =
  'id,user_id,log_date,weight_kg,source,created_at,updated_at';

function setServerRow(
  userId: string,
  change: SyncChange,
): Record<string, unknown> {
  const p = change.payload;
  return {
    client_id: change.clientId,
    session_id: p.sessionId ?? null,
    user_id: userId,
    exercise_id: p.exerciseId ?? null,
    set_index: Number(p.setIndex ?? 0),
    side: p.side ?? 'both',
    weight_kg: toNumber(p.weightKg),
    reps: Number(p.reps ?? 0),
    rir: (p.rir as number | null) ?? null,
    is_warmup: Boolean(p.isWarmup),
    set_type: p.setType ?? 'normal',
    notes: (p.notes as string) ?? '',
    is_pr: false,
    created_at: change.updatedAt,
    updated_at: change.updatedAt,
  };
}

function setServerPatch(change: SyncChange): Record<string, unknown> {
  const p = change.payload;
  return {
    session_id: p.sessionId ?? null,
    exercise_id: p.exerciseId ?? null,
    set_index: Number(p.setIndex ?? 0),
    side: p.side ?? 'both',
    weight_kg: toNumber(p.weightKg),
    reps: Number(p.reps ?? 0),
    rir: (p.rir as number | null) ?? null,
    is_warmup: Boolean(p.isWarmup),
    set_type: p.setType ?? 'normal',
    notes: (p.notes as string) ?? '',
    updated_at: change.updatedAt,
  };
}

function foodServerRow(
  userId: string,
  change: SyncChange,
): Record<string, unknown> {
  const p = change.payload;
  return {
    client_id: change.clientId,
    user_id: userId,
    food_id: p.foodId ?? null,
    log_date: p.logDate ?? null,
    meal: p.meal ?? 'otro',
    servings: toNumber(p.servings),
    kcal: toNumber(p.kcal),
    protein_g: toNumber(p.proteinG),
    carbs_g: toNumber(p.carbsG),
    fat_g: toNumber(p.fatG),
    created_at: change.updatedAt,
    updated_at: change.updatedAt,
  };
}

function foodServerPatch(change: SyncChange): Record<string, unknown> {
  const p = change.payload;
  return {
    food_id: p.foodId ?? null,
    log_date: p.logDate ?? null,
    meal: p.meal ?? 'otro',
    servings: toNumber(p.servings),
    kcal: toNumber(p.kcal),
    protein_g: toNumber(p.proteinG),
    carbs_g: toNumber(p.carbsG),
    fat_g: toNumber(p.fatG),
    updated_at: change.updatedAt,
  };
}

function weightServerRow(
  userId: string,
  change: SyncChange,
): Record<string, unknown> {
  const p = change.payload;
  return {
    user_id: userId,
    log_date: p.logDate ?? null,
    weight_kg: toNumber(p.weightKg),
    source: (p.source as string) ?? 'manual',
    created_at: change.updatedAt,
    updated_at: change.updatedAt,
  };
}

function weightServerPatch(change: SyncChange): Record<string, unknown> {
  const p = change.payload;
  return {
    weight_kg: toNumber(p.weightKg),
    source: (p.source as string) ?? 'manual',
    updated_at: change.updatedAt,
  };
}

async function findExisting(
  client: SyncRemoteClient,
  userId: string,
  change: SyncChange,
): Promise<Row | null> {
  if (change.entity === 'sets') {
    const { data, error } = await client
      .from('sets')
      .select(SET_COLUMNS)
      .eq('client_id', change.clientId)
      .single();
    if (error || !data) return null;
    return data as Row;
  }
  if (change.entity === 'foodLogs') {
    const { data, error } = await client
      .from('food_logs')
      .select(FOOD_LOG_COLUMNS)
      .eq('client_id', change.clientId)
      .single();
    if (error || !data) return null;
    return data as Row;
  }
  // Peso: sin client_id en la tabla; clave (usuario, día).
  const { data, error } = await client
    .from('body_weight_logs')
    .select(WEIGHT_COLUMNS)
    .eq('user_id', userId)
    .eq('log_date', String(change.payload.logDate ?? ''))
    .single();
  if (error || !data) return null;
  return data as Row;
}

function tableOf(entity: SyncEntity): string {
  return entity === 'sets'
    ? 'sets'
    : entity === 'foodLogs'
      ? 'food_logs'
      : 'body_weight_logs';
}

function columnsOf(entity: SyncEntity): string {
  return entity === 'sets'
    ? SET_COLUMNS
    : entity === 'foodLogs'
      ? FOOD_LOG_COLUMNS
      : WEIGHT_COLUMNS;
}

/** Aplica un cambio en el servidor. Devuelve applied o conflicto. */
async function applyChange(
  client: SyncRemoteClient,
  userId: string,
  change: SyncChange,
): Promise<
  | { kind: 'applied'; deduped?: boolean }
  | { kind: 'conflict'; reason: ConflictReason }
> {
  if (!change.clientId || !change.updatedAt) {
    return { kind: 'conflict', reason: 'invalid' };
  }
  const incomingAt = Date.parse(change.updatedAt);
  if (!Number.isFinite(incomingAt)) {
    return { kind: 'conflict', reason: 'invalid' };
  }

  const existing = await findExisting(client, userId, change);

  if (change.operation === 'delete') {
    if (!existing) return { kind: 'conflict', reason: 'not_found' };
    if (change.entity === 'weightLogs') {
      const { error } = await client
        .from('body_weight_logs')
        .delete()
        .eq('user_id', userId)
        .eq('log_date', String(change.payload.logDate ?? ''));
      if (error) return { kind: 'conflict', reason: 'server_error' };
    } else {
      const { error } = await client
        .from(tableOf(change.entity))
        .update({ deleted_at: new Date().toISOString() })
        .eq('client_id', change.clientId);
      if (error) return { kind: 'conflict', reason: 'server_error' };
    }
    return { kind: 'applied' };
  }

  // Un valor vacío nunca sobrescribe al servidor.
  if (isEmptyChange(change)) {
    return { kind: 'conflict', reason: 'empty_value' };
  }

  if (!existing) {
    const row =
      change.entity === 'sets'
        ? setServerRow(userId, change)
        : change.entity === 'foodLogs'
          ? foodServerRow(userId, change)
          : weightServerRow(userId, change);
    const { error } = await client
      .from(tableOf(change.entity))
      .insert(row)
      .select(columnsOf(change.entity))
      .single();
    if (error) return { kind: 'conflict', reason: 'server_error' };
    return { kind: 'applied' };
  }

  // Reintento idéntico: no duplica, se devuelve como aplicado.
  if (samePayload(change, existing)) {
    return { kind: 'applied', deduped: true };
  }
  // Última escritura gana; un cambio más viejo es conflicto.
  const existingAt = Date.parse(String(existing.updated_at ?? ''));
  if (!Number.isFinite(existingAt) || incomingAt <= existingAt) {
    return { kind: 'conflict', reason: 'stale' };
  }
  const patch =
    change.entity === 'sets'
      ? setServerPatch(change)
      : change.entity === 'foodLogs'
        ? foodServerPatch(change)
        : weightServerPatch(change);
  const query =
    change.entity === 'weightLogs'
      ? client
          .from('body_weight_logs')
          .update(patch)
          .eq('id', existing.id)
          .eq('user_id', userId)
      : client
          .from(tableOf(change.entity))
          .update(patch)
          .eq('client_id', change.clientId);
  const { error } = await query.select(columnsOf(change.entity)).single();
  if (error) return { kind: 'conflict', reason: 'server_error' };
  return { kind: 'applied' };
}

/**
 * Sube cambios al servidor. Cada cambio se resuelve por
 * separado: un conflicto no tumba el resto del lote.
 */
export async function pushChanges(
  client: SyncRemoteClient,
  userId: string,
  changes: SyncChange[],
): Promise<PushResult> {
  const applied: AppliedEntry[] = [];
  const conflicts: ConflictEntry[] = [];
  for (const change of changes) {
    let outcome: Awaited<ReturnType<typeof applyChange>>;
    try {
      outcome = await applyChange(client, userId, change);
    } catch {
      outcome = { kind: 'conflict', reason: 'server_error' };
    }
    if (outcome.kind === 'applied') {
      applied.push({
        entity: change.entity,
        clientId: change.clientId,
        ...(outcome.deduped ? { deduped: true } : {}),
      });
    } else {
      conflicts.push({
        entity: change.entity,
        clientId: change.clientId,
        reason: outcome.reason,
      });
    }
  }
  return { applied, conflicts };
}

function rowToChange(
  entity: SyncEntity,
  row: Row,
  userId: string,
): SyncChange {
  if (entity === 'sets') {
    return {
      entity,
      clientId: String(row.client_id),
      operation: 'create',
      payload: {
        sessionId: row.session_id,
        exerciseId: row.exercise_id,
        setIndex: Number(row.set_index ?? 0),
        side: row.side,
        weightKg: Number(row.weight_kg),
        reps: Number(row.reps),
        rir: (row.rir as number | null) ?? null,
        isWarmup: Boolean(row.is_warmup),
        notes: (row.notes as string) ?? '',
      },
      updatedAt: String(row.updated_at),
    };
  }
  if (entity === 'foodLogs') {
    return {
      entity,
      clientId: String(row.client_id),
      operation: 'create',
      payload: {
        foodId: row.food_id,
        logDate: row.log_date,
        meal: row.meal,
        servings: Number(row.servings),
        kcal: Number(row.kcal),
        proteinG: Number(row.protein_g),
        carbsG: Number(row.carbs_g),
        fatG: Number(row.fat_g),
      },
      updatedAt: String(row.updated_at),
    };
  }
  return {
    entity,
    // body_weight_logs no tiene client_id: id sintético y
    // estable por (usuario, día) para el pull local.
    clientId: `weight:${userId}:${String(row.log_date)}`,
    operation: 'create',
    payload: {
      logDate: row.log_date,
      weightKg: Number(row.weight_kg),
      source: (row.source as string) ?? 'manual',
    },
    updatedAt: String(row.updated_at),
  };
}

/**
 * Cambios del servidor posteriores a `since` (ISO). Sin
 * `since`, devuelve todo lo del usuario, ordenado por
 * updated_at. Solo lectura: no toca el local.
 */
export async function pullChanges(
  client: SyncRemoteClient,
  userId: string,
  since?: string,
): Promise<SyncChange[]> {
  const sinceAt = since ? Date.parse(since) : null;
  const out: SyncChange[] = [];
  const tables: Array<{ entity: SyncEntity; table: string; columns: string }> =
    [
      { entity: 'sets', table: 'sets', columns: SET_COLUMNS },
      { entity: 'foodLogs', table: 'food_logs', columns: FOOD_LOG_COLUMNS },
      {
        entity: 'weightLogs',
        table: 'body_weight_logs',
        columns: WEIGHT_COLUMNS,
      },
    ];
  for (const { entity, table, columns } of tables) {
    const { data, error } = await client
      .from(table)
      .select(columns)
      .eq('user_id', userId)
      .order('updated_at', { ascending: true });
    if (error || !data) continue;
    for (const row of data as unknown as Row[]) {
      const updatedAt = String(row.updated_at ?? '');
      if (sinceAt !== null) {
        const at = Date.parse(updatedAt);
        if (!Number.isFinite(at) || at <= sinceAt) continue;
      }
      if (row.deleted_at) continue;
      out.push(rowToChange(entity, row, userId));
    }
  }
  out.sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
  return out;
}

/** Nº de cambios pendientes en la cola local. */
export async function pendingCount(): Promise<number> {
  return localSyncQueue.pendingCount();
}

async function markLocal(
  entity: SyncEntity,
  clientId: string,
  syncState: 'synced' | 'conflict',
): Promise<void> {
  const now = new Date().toISOString();
  if (entity === 'sets') {
    await db.sets
      .where('clientId')
      .equals(clientId)
      .modify({ syncState, updatedAt: now });
  } else if (entity === 'foodLogs') {
    await db.foodLogs
      .where('clientId')
      .equals(clientId)
      .modify({ syncState, updatedAt: now });
  } else {
    await db.weightLogs
      .where('clientId')
      .equals(clientId)
      .modify({ syncState, updatedAt: now });
  }
}

async function removeQueueEntries(
  entity: SyncQueueEntry['entity'],
  clientId: string,
): Promise<void> {
  // Sin índice compuesto en el Dexie v1: borrar por filtro.
  const entries = await db.syncQueue
    .where('entityClientId')
    .equals(clientId)
    .toArray();
  for (const entry of entries) {
    if (entry.entity === entity && entry.id !== undefined) {
      await db.syncQueue.delete(entry.id);
    }
  }
}

/**
 * Aplica en local el resultado de un push. Lo aplicado sale de la
 * cola. Un conflicto de datos también sale (no se reintenta en bucle)
 * y la fila queda marcada. Un `server_error` NO sale: el cambio no
 * llegó a la nube y se reintenta en la siguiente sincronización.
 */
async function settleQueue(result: PushResult): Promise<void> {
  for (const entry of result.applied) {
    await removeQueueEntries(entry.entity, entry.clientId);
    await markLocal(entry.entity, entry.clientId, 'synced');
  }
  for (const entry of result.conflicts) {
    if (entry.reason === 'server_error') continue;
    await removeQueueEntries(entry.entity, entry.clientId);
    await markLocal(entry.entity, entry.clientId, 'conflict');
  }
  notifyQueueChanged();
}

/**
 * Drena la cola local: sube todo lo pendiente y actualiza el
 * local. En aplicado: la entrada de cola se borra y la fila
 * pasa a 'synced'. En conflicto: la fila local SE CONSERVA
 * (nunca se borra sin confirmar) y se marca 'conflict'; la
 * entrada de cola se borra para no reintentarlo en bucle.
 * Si el push tira o un cambio falla en el servidor, sigue en cola.
 */
export async function drainQueue(
  client: SyncRemoteClient,
  userId: string,
): Promise<PushResult> {
  const entries = await db.syncQueue.toArray();
  if (entries.length === 0) return { applied: [], conflicts: [] };
  const changes: SyncChange[] = [];
  const invalid: ConflictEntry[] = [];
  for (const entry of entries) {
    // Entrada de otra entidad (sessions/checkIns): fuera del
    // push de T8; se descarta de la cola sin borrar datos.
    if (!isSyncEntity(entry.entity)) {
      await removeQueueEntries(entry.entity, entry.entityClientId);
      continue;
    }
    const entity: SyncEntity = entry.entity;
    try {
      const parsed = JSON.parse(entry.payload) as {
        operation?: SyncOperation;
        payload?: Record<string, unknown>;
        updatedAt?: string;
      };
      if (!parsed.payload || !parsed.updatedAt) {
        throw new Error('invalid_queue_payload');
      }
      changes.push({
        entity,
        clientId: entry.entityClientId,
        operation: entry.operation,
        payload: parsed.payload,
        updatedAt: parsed.updatedAt,
      });
    } catch {
      invalid.push({
        entity,
        clientId: entry.entityClientId,
        reason: 'invalid',
      });
      await removeQueueEntries(entity, entry.entityClientId);
    }
  }
  const result = await pushChanges(client, userId, changes);
  result.conflicts.push(...invalid);
  await settleQueue(result);
  return result;
}

/** Guarda una serie offline: local pending + en cola. */
export async function saveSetOffline(input: {
  clientId: string;
  sessionId?: string;
  exerciseId?: string;
  setIndex?: number;
  side?: 'both' | 'left' | 'right';
  weightKg: number;
  reps: number;
  rir?: number | null;
  isWarmup?: boolean;
  setType?: 'normal' | 'drop' | 'failure';
  /** Ejercicio sin carga: admite 0 kg. */
  bodyweight?: boolean;
}): Promise<LocalSet> {
  const noLoad = input.bodyweight === true && input.weightKg === 0;
  if (!(input.weightKg > 0 || noLoad) || !(input.reps > 0)) {
    throw new Error('invalid_set');
  }
  const now = new Date().toISOString();
  const id = await localSets.add({
    clientId: input.clientId,
    sessionId: input.sessionId,
    exerciseId: input.exerciseId,
    setIndex: input.setIndex,
    side: input.side ?? 'both',
    weightKg: input.weightKg,
    reps: input.reps,
    rir: input.rir ?? null,
    isWarmup: input.isWarmup ?? false,
  });
  await localSyncQueue.enqueue({
    entity: 'sets',
    entityClientId: input.clientId,
    operation: 'create',
    payload: JSON.stringify({
      payload: {
        sessionId: input.sessionId ?? null,
        exerciseId: input.exerciseId ?? null,
        setIndex: input.setIndex ?? 0,
        side: input.side ?? 'both',
        weightKg: input.weightKg,
        reps: input.reps,
        rir: input.rir ?? null,
        isWarmup: input.isWarmup ?? false,
        setType: input.setType ?? 'normal',
        bodyweight: input.bodyweight ?? false,
        notes: '',
      },
      updatedAt: now,
    }),
  });
  const saved = await localSets.get(id);
  if (!saved) throw new Error('invalid_set');
  notifyQueueChanged();
  return saved;
}

/**
 * Quita de este teléfono una serie que el servidor ya tiene. Si la
 * respuesta se perdió al guardarla, sigue en cola y volvería a crearse
 * después de borrarla.
 */
export async function forgetQueuedSet(clientId: string): Promise<void> {
  await db.syncQueue
    .where('entityClientId')
    .equals(clientId)
    .filter((entry) => entry.entity === 'sets')
    .delete();
  await db.sets.where('clientId').equals(clientId).delete();
  notifyQueueChanged();
}

/** Guarda una comida offline: local pending + en cola. */
export async function saveFoodLogOffline(input: {
  clientId: string;
  foodId: string;
  logDate: string;
  meal: string;
  servings: number;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}) {
  if (!(input.servings > 0)) {
    throw new Error('invalid_food_log');
  }
  const now = new Date().toISOString();
  const id = await db.foodLogs.add({
    clientId: input.clientId,
    foodId: input.foodId,
    logDate: input.logDate,
    meal: input.meal,
    servings: input.servings,
    syncState: 'pending',
    createdAt: now,
    updatedAt: now,
  });
  await localSyncQueue.enqueue({
    entity: 'foodLogs',
    entityClientId: input.clientId,
    operation: 'create',
    payload: JSON.stringify({
      payload: {
        foodId: input.foodId,
        logDate: input.logDate,
        meal: input.meal,
        servings: input.servings,
        kcal: input.kcal,
        proteinG: input.proteinG,
        carbsG: input.carbsG,
        fatG: input.fatG,
      },
      updatedAt: now,
    }),
  });
  notifyQueueChanged();
  return id;
}

/** Guarda un pesaje offline: local pending + en cola. */
export async function saveWeightLogOffline(input: {
  clientId: string;
  logDate: string;
  weightKg: number;
  source?: string;
}) {
  if (!(input.weightKg > 0)) {
    throw new Error('invalid_weight');
  }
  const now = new Date().toISOString();
  const id = await db.weightLogs.add({
    clientId: input.clientId,
    logDate: input.logDate,
    weightKg: input.weightKg,
    syncState: 'pending',
    createdAt: now,
    updatedAt: now,
  });
  await localSyncQueue.enqueue({
    entity: 'weightLogs',
    entityClientId: input.clientId,
    operation: 'create',
    payload: JSON.stringify({
      payload: {
        logDate: input.logDate,
        weightKg: input.weightKg,
        source: input.source ?? 'manual',
      },
      updatedAt: now,
    }),
  });
  notifyQueueChanged();
  return id;
}

/**
 * Aplica cambios del servidor en el local. Un pendiente local
 * gana: se salta, nunca se sobrescribe. Un cambio vacío del
 * servidor también se salta.
 */
export async function applyPulledChanges(
  changes: SyncChange[],
): Promise<PullResult> {
  const applied: SyncChange[] = [];
  const skipped: SyncChange[] = [];
  const now = new Date().toISOString();
  for (const change of changes) {
    if (isEmptyChange(change)) {
      skipped.push(change);
      continue;
    }
    if (change.entity === 'sets') {
      const local = await db.sets
        .where('clientId')
        .equals(change.clientId)
        .first();
      if (local && local.syncState === 'pending') {
        skipped.push(change);
        continue;
      }
      const p = change.payload;
      if (local) {
        await db.sets.update(local.id!, {
          sessionId: (p.sessionId as string) ?? local.sessionId,
          exerciseId: (p.exerciseId as string) ?? local.exerciseId,
          setIndex: Number(p.setIndex ?? local.setIndex ?? 0),
          side: (p.side as LocalSet['side']) ?? local.side,
          weightKg: toNumber(p.weightKg),
          reps: Number(p.reps ?? local.reps),
          rir: (p.rir as number | null) ?? null,
          isWarmup: Boolean(p.isWarmup),
          syncState: 'synced',
          updatedAt: now,
        });
      } else {
        await db.sets.add({
          clientId: change.clientId,
          sessionId: (p.sessionId as string) ?? undefined,
          exerciseId: (p.exerciseId as string) ?? undefined,
          setIndex: Number(p.setIndex ?? 0),
          side: (p.side as LocalSet['side']) ?? 'both',
          weightKg: toNumber(p.weightKg),
          reps: Number(p.reps ?? 0),
          rir: (p.rir as number | null) ?? null,
          isWarmup: Boolean(p.isWarmup),
          syncState: 'synced',
          createdAt: now,
          updatedAt: now,
        });
      }
      applied.push(change);
    } else if (change.entity === 'foodLogs') {
      const local = await db.foodLogs
        .where('clientId')
        .equals(change.clientId)
        .first();
      if (local && local.syncState === 'pending') {
        skipped.push(change);
        continue;
      }
      const p = change.payload;
      if (local) {
        await db.foodLogs.update(local.id!, {
          foodId: (p.foodId as string) ?? local.foodId,
          logDate: (p.logDate as string) ?? local.logDate,
          meal: (p.meal as string) ?? local.meal,
          servings: toNumber(p.servings),
          syncState: 'synced',
          updatedAt: now,
        });
      } else {
        await db.foodLogs.add({
          clientId: change.clientId,
          foodId: (p.foodId as string) ?? '',
          logDate: (p.logDate as string) ?? '',
          meal: (p.meal as string) ?? 'otro',
          servings: toNumber(p.servings),
          syncState: 'synced',
          createdAt: now,
          updatedAt: now,
        });
      }
      applied.push(change);
    } else {
      const logDate = String(change.payload.logDate ?? '');
      const local = await db.weightLogs
        .where('logDate')
        .equals(logDate)
        .first();
      if (local && local.syncState === 'pending') {
        skipped.push(change);
        continue;
      }
      if (local) {
        await db.weightLogs.update(local.id!, {
          weightKg: toNumber(change.payload.weightKg),
          syncState: 'synced',
          updatedAt: now,
        });
      } else {
        await db.weightLogs.add({
          clientId: change.clientId,
          logDate,
          weightKg: toNumber(change.payload.weightKg),
          syncState: 'synced',
          createdAt: now,
          updatedAt: now,
        });
      }
      applied.push(change);
    }
  }
  if (applied.length > 0) notifyQueueChanged();
  return { applied, skipped };
}

/**
 * Sincroniza desde el navegador vía las rutas /api/sync:
 * sube la cola y limpia lo aplicado. El pull no se hace
 * aquí (sin lastSync persistido en v1): se usa la ruta
 * /api/sync/pull + applyPulledChanges cuando hace falta.
 * Si el push falla (red o servidor), la cola queda intacta.
 */
export async function syncNowViaApi(): Promise<PushResult> {
  if (typeof window === 'undefined') {
    return { applied: [], conflicts: [] };
  }
  const entries = await db.syncQueue.toArray();
  if (entries.length === 0) return { applied: [], conflicts: [] };
  const changes: SyncChange[] = [];
  for (const entry of entries) {
    if (!isSyncEntity(entry.entity)) continue;
    try {
      const parsed = JSON.parse(entry.payload) as {
        operation?: SyncOperation;
        payload?: Record<string, unknown>;
        updatedAt?: string;
      };
      if (!parsed.payload || !parsed.updatedAt) continue;
      changes.push({
        entity: entry.entity,
        clientId: entry.entityClientId,
        operation: entry.operation,
        payload: parsed.payload,
        updatedAt: parsed.updatedAt,
      });
    } catch {
      continue;
    }
  }
  if (changes.length === 0) return { applied: [], conflicts: [] };
  const res = await fetch('/api/sync/push', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ changes }),
  });
  if (!res.ok) throw new Error('sync_push_failed');
  const result = (await res.json()) as PushResult;
  await settleQueue(result);
  return result;
}
