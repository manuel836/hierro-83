/**
 * Copias de los datos: hacer la del día, comparar y recuperar. Todo pasa por
 * la sesión de la persona: RLS decide qué se lee y dónde se escribe.
 */
import type { DbClient } from '../db/client';
import { exportMe, listLibrary, type ExportDump } from '../import/strong';
import { takeRequest } from '../limits/store';
import { NutritionError } from '../nutrition/errors';
import { todayLocal } from '../programs/format';
import { recomputePrs } from '../prs/recompute';
import { packCopy } from './file';
import { toDrop } from './keep';
import { missing, prepare, type Copy, type Current, type GroupCount, type Plan, type TablePlan } from './plan';
import type { Shelf } from './shelf';
import { TABLES, type Group, type Row } from './tables';

const INSERT_BATCH = 500;
/** La lista de ids viaja en la URL. */
const ID_BATCH = 150;
const PRS_AT_ONCE = 5;

export interface Made {
  day: string;
  made: boolean;
}

/** Copias en camino: abrir la app dos veces a la vez no la hace dos veces. */
const making = new Map<string, Promise<Made>>();

function batches<T>(items: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));
}

/** Lo de una sola carpeta junto: si se corta entre lotes, nada queda con la mitad de lo suyo. */
function insertBatches({ table, insert }: TablePlan): Row[][] {
  const { within } = table;
  if (!within) return batches(insert, INSERT_BATCH);
  const byParent = new Map<unknown, Row[]>();
  for (const row of insert) {
    const siblings = byParent.get(row[within]);
    if (siblings) siblings.push(row);
    else byParent.set(row[within], [row]);
  }
  const all: Row[][] = [];
  for (const siblings of byParent.values()) {
    const last = all[all.length - 1];
    if (last && last.length + siblings.length <= INSERT_BATCH) last.push(...siblings);
    else all.push(siblings);
  }
  return all;
}

/** La exportación trae también los programas que la persona asignó como coach. */
function ownPrograms({ programs, programDays }: Pick<ExportDump, 'programs' | 'programDays'>, userId: string) {
  const mine = programs.filter((program) => program.user_id === userId);
  const ids = new Set(mine.map(({ id }) => id));
  return { programs: mine, programDays: programDays.filter((day) => ids.has(day.program_id)) };
}

/** Solo lo propio que se puede recuperar; null si no hay nada. */
async function readOwn(client: DbClient, userId: string): Promise<Copy | null> {
  const { exportedAt, library, profile, ...dump } = await exportMe(client, userId);
  const { programs, programDays } = ownPrograms(dump, userId);
  const copy = {
    userId,
    exportedAt,
    library,
    profile: profile && { name: profile.name, units: profile.units, gym_profile: profile.gym_profile ?? {} },
  } as Copy;
  for (const { field } of TABLES) copy[field] = dump[field];
  copy.programs = programs.map((program) => ({ ...program, coach_id: null }));
  copy.programDays = programDays;
  const empty =
    TABLES.every(({ field }) => copy[field].length === 0) &&
    Object.keys(copy.profile?.gym_profile ?? {}).length === 0;
  return empty ? null : copy;
}

/** La copia de hoy, una sola vez. `made: false` si ya estaba o no hay nada que copiar. */
export function makeBackup(
  client: DbClient,
  userId: string,
  shelf: Shelf,
  now = new Date(),
): Promise<Made> {
  const waiting = making.get(userId);
  if (waiting) return waiting;
  const started = backUp(client, userId, shelf, now).finally(() => making.delete(userId));
  making.set(userId, started);
  return started;
}

async function backUp(client: DbClient, userId: string, shelf: Shelf, now: Date): Promise<Made> {
  const day = todayLocal(now);
  // Antes de leer la base: casi siempre ya está.
  const days = await shelf.days();
  if (days.includes(day)) return { day, made: false };
  await takeRequest(client, 'backup');
  const copy = await readOwn(client, userId);
  if (!copy) return { day, made: false };
  if (!(await shelf.write(day, await packCopy(copy)))) return { day, made: false };
  const { data, error } = await client.from('profiles').select('id').eq('id', userId);
  if (!error && !data?.length) {
    // Borró su cuenta mientras tanto: esta copia quedaría suelta.
    await shelf.drop([day]);
    return { day, made: false };
  }
  try {
    const extra = toDrop([day, ...days], day);
    if (extra.length) await shelf.drop(extra);
  } catch {
    // La copia ya está hecha; las que sobran se quitan mañana.
  }
  return { day, made: true };
}

async function planFor(client: DbClient, userId: string, copy: Copy, groups?: readonly Group[]): Promise<Plan> {
  const [dump, library] = await Promise.all([exportMe(client, userId), listLibrary(client)]);
  const current: Current = { ...dump, ...ownPrograms(dump, userId), library };
  return missing(prepare(copy, userId, library), current, groups);
}

/** Cuánto falta de cada grupo y cuánto no se puede recuperar. */
export async function compare(
  client: DbClient,
  userId: string,
  copy: Copy,
): Promise<{ groups: GroupCount[]; savedAt: string; lost: number }> {
  const { groups, lost } = await planFor(client, userId, copy);
  return { groups, savedAt: copy.exportedAt, lost };
}

/** Valores mal formados, fuera de rango, un dato obligatorio vacío o una columna que no existe. */
const isBadContent = (code: unknown): boolean =>
  typeof code === 'string' && (code.startsWith('22') || ['23502', '23514', 'PGRST204'].includes(code));

function check({ error }: { error: unknown }): void {
  if (!error) return;
  if (isBadContent((error as { code?: unknown }).code)) throw new NutritionError(400, 'invalid_input');
  throw new NutritionError(500, 'server_error');
}

/** Agrega lo que falta. Si se corta a la mitad, repetirlo sigue sin duplicar. */
export async function restore(
  client: DbClient,
  userId: string,
  copy: Copy,
  groups: readonly Group[],
): Promise<{ restored: number }> {
  const plan = await planFor(client, userId, copy, groups);
  for (const entry of plan.tables) {
    const { table, revive } = entry;
    for (const ids of batches(revive, ID_BATCH)) {
      check(await client.from(table.table).update({ [table.soft!]: null }).eq('user_id', userId).in('id', ids));
    }
    for (const rows of insertBatches(entry)) {
      check(
        await client.from(table.table).upsert(rows, {
          onConflict: table.pk.join(','),
          ignoreDuplicates: true,
          // Una columna que la copia no traía toma su valor de siempre, no nulo.
          defaultToNull: false,
        }),
      );
    }
  }
  for (const { id, values } of plan.targets) {
    const updated_at = new Date().toISOString();
    check(await client.from('nutrition_targets').update({ ...values, updated_at }).eq('user_id', userId).eq('id', id));
  }
  for (const { column, to, ids } of plan.relinks) {
    for (const some of batches(ids, ID_BATCH)) {
      check(
        await client.from('workout_sessions').update({ [column]: to }).eq('user_id', userId).is(column, null).in('id', some),
      );
    }
  }
  if (plan.gym) check(await client.from('profiles').update({ gym_profile: plan.gym }).eq('id', userId));
  for (const exercises of batches(plan.exercises, PRS_AT_ONCE)) {
    // Si uno falla, lo recuperado ya está: se rehace al guardar otra serie.
    await Promise.allSettled(exercises.map((id) => recomputePrs(client, userId, id)));
  }
  return { restored: plan.groups.reduce((sum, group) => sum + group.missing, 0) };
}
