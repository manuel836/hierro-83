/** Qué falta de una copia y cómo vuelve. Puro: no lee ni escribe nada. */
import { createHash } from 'node:crypto';
import { OWN, ownId } from '../coach/routine';
import { defaultTargetFor } from '../foods/store';
import { normalizeExerciseName, type Library, type LibraryRow } from '../import/strong';
import { repRangeOf } from '../prs/brzycki';
import type { AppliesTo } from '../validation/food';
import { GROUPS, TABLES, type BackupTable, type Field, type Group, type Row } from './tables';

export type Rows = Record<Field, Row[]>;

/** Lo que se guarda. Un archivo de «Exportar datos» trae esto y más. */
export interface Copy extends Rows {
  userId: string;
  exportedAt: string;
  /** Los archivos viejos no la traen. */
  library?: Library;
  profile: Row | null;
}

/** Lo que hay ahora, con toda la biblioteca compartida. */
export interface Current extends Rows {
  profile: Row | null;
  library: Library;
  personalRecords: Row[];
}

export interface GroupCount {
  id: Group;
  missing: number;
}

export interface TablePlan {
  table: BackupTable;
  insert: Row[];
  /** Están borradas sin perderse: basta quitarles la marca. */
  revive: string[];
}

export interface Plan {
  groups: GroupCount[];
  tables: TablePlan[];
  /** El gimnasio de la persona, solo si el actual está vacío. */
  gym: Row | null;
  /** Metas que puso la app al crear la cuenta y nadie ha tocado. */
  targets: { id: string; values: Row }[];
  /** Enlaces de sesiones que se quedaron en nulo y ya tienen a dónde apuntar. */
  relinks: { column: string; to: string; ids: string[] }[];
  /** Ejercicios cuyos récords hay que rehacer. */
  exercises: string[];
  /** Registros de la copia que no pueden volver: les falta algo obligatorio. */
  lost: number;
}

/** UUID que siempre sale igual para la misma cuenta y el mismo id viejo. */
function deriveId(userId: string, oldId: string): string {
  const hex = createHash('sha256').update(`${userId}:${oldId}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** Cambia ids en cualquier parte del valor: también los hay dentro de jsonb. */
function swapIds(value: unknown, ids: Map<string, string>): unknown {
  if (typeof value === 'string') {
    // En una prescripción, el id de un ejercicio propio va detrás de `propio:`.
    const own = ownId(value);
    if (own !== null) return ids.has(own) ? `${OWN}${ids.get(own)}` : value;
    return ids.get(value) ?? value;
  }
  if (Array.isArray(value)) return value.map((inner) => swapIds(inner, ids));
  if (!value || typeof value !== 'object') return value;
  // fromEntries y no una asignación: con «__proto__» esta cambiaría el prototipo.
  return Object.fromEntries(
    Object.entries(value).map(([key, inner]) => [ids.get(key) ?? key, swapIds(inner, ids)]),
  );
}

/** De los ids de la biblioteca de la copia a los de hoy: por id, si no por slug, si no por nombre. */
function matchLibrary(old: LibraryRow[], now: LibraryRow[], ids: Map<string, string>): void {
  const known = new Set(now.map(({ id }) => id));
  const bySlug = new Map(now.flatMap(({ id, slug }) => (slug ? [[slug, id] as const] : [])));
  const byName = new Map(now.map(({ id, name }) => [normalizeExerciseName(name), id]));
  for (const { id, slug, name } of old) {
    if (known.has(id)) continue;
    const found = (slug ? bySlug.get(slug) : undefined) ?? byName.get(normalizeExerciseName(name));
    if (found) ids.set(id, found);
  }
}

/** La copia con los ids de esta cuenta y de la biblioteca de hoy. */
export function prepare(copy: Copy, userId: string, library: Library): Copy {
  const ids = new Map<string, string>();
  const moved = copy.userId !== userId;
  if (moved) {
    for (const { field } of TABLES) {
      for (const row of copy[field]) {
        for (const id of [row.id, row.client_id]) {
          if (typeof id === 'string') ids.set(id, deriveId(userId, id));
        }
      }
    }
    ids.set(copy.userId, userId);
  }
  if (copy.library) {
    matchLibrary(copy.library.exercises, library.exercises, ids);
    matchLibrary(copy.library.foods, library.foods, ids);
  }
  if (ids.size === 0) return copy;
  const ready: Copy = { ...copy, userId };
  for (const { field } of TABLES) ready[field] = swapIds(copy[field], ids) as Row[];
  if (moved) {
    // Los videos no se copian, y los de la otra cuenta no se pueden abrir desde esta.
    ready.sets = ready.sets.map((set) => ({ ...set, video_url: null }));
  }
  return ready;
}

/** Lo que identifica a una fila sin su id; null si le falta algún dato. */
function keyOf(table: BackupTable, row: Row): string | null {
  if (!table.key) return null;
  const values = table.key.map((column) => row[column]);
  return values.some((value) => value === null || value === undefined) ? null : JSON.stringify(values);
}

function add<T>(groups: Map<unknown, T[]>, key: unknown, item: T): void {
  const group = groups.get(key);
  if (group) group.push(item);
  else groups.set(key, [item]);
}

const isEmpty = (value: unknown): boolean =>
  !value || typeof value !== 'object' || Object.keys(value).length === 0;

/** Un solo programa propio activo; los que asignó un coach (sin slug) no cuentan. */
const isActive = (field: Field, row: Row): boolean =>
  row.status === 'active' && (field === 'nutritionPlans' || (field === 'programs' && Boolean(row.slug)));

/** La sesión que quedó a medias, terminada con su última serie. null: no tenía series. */
function finish(session: Row, sets: Row[] | undefined): Row | null {
  if (!sets) return null;
  const ended = [session.started_at, ...sets.map((set) => set.created_at)].reduce((last, at) =>
    Date.parse(String(at)) > Date.parse(String(last)) ? at : last,
  );
  return { ...session, status: 'completed', ended_at: session.ended_at ?? ended };
}

const TARGET_VALUES = ['kcal', 'protein_g', 'carbs_g', 'fat_g'] as const;

/**
 * Tal como la puso la app al crear la cuenta. La fecha sola no basta: fijar una
 * meta a mano no mueve `updated_at`, así que además debe tener los valores de fábrica.
 */
function isUntouchedTarget(row: Row): boolean {
  const { kcal, proteinG, carbsG, fatG } = defaultTargetFor(row.applies_to as AppliesTo);
  return (
    row.created_at === row.updated_at &&
    !row.adaptive &&
    [kcal, proteinG, carbsG, fatG].every((value, i) => Number(row[TARGET_VALUES[i]]) === value)
  );
}

const TEMPLATE_VALUES = [
  'exercise_id', 'target_sets', 'target_rep_min', 'target_rep_max', 'target_rir', 'target_rest_s', 'superset',
];

/** Dos rutinas con la misma firma son la misma, aunque tengan otro id. */
function signatures(templates: Row[], exercises: Row[]): Map<unknown, string> {
  const inside = new Map<unknown, { place: number; line: string }[]>();
  for (const row of exercises) {
    const line = JSON.stringify([...TEMPLATE_VALUES.map((column) => row[column] ?? null), row.notes ?? '']);
    add(inside, row.template_id, { place: Number(row.position), line });
  }
  return new Map(
    templates.map(({ id, folder, name }) => [
      id,
      JSON.stringify([
        folder ?? '',
        name,
        // Cuenta el orden, no el número: puede empezar en 0 o en 1.
        (inside.get(id) ?? [])
          .sort((a, b) => a.place - b.place || (a.line < b.line ? -1 : 1))
          .map(({ line }) => line),
      ]),
    ]),
  );
}

/** Ejercicios con una serie que supera a sus récords guardados: una recuperación cortada los deja así. */
function staleRecords(current: Current): string[] {
  const slot = (exercise: unknown, range: unknown) => `${exercise}|${range}`;
  const best = new Map(
    current.personalRecords.map((row) => [slot(row.exercise_id, row.rep_range), Number(row.weight_kg)]),
  );
  const discarded = new Set(current.sessions.filter(({ status }) => status === 'abandoned').map(({ id }) => id));
  return current.sets
    .filter((set) => {
      const kg = Number(set.weight_kg);
      const reps = Number(set.reps);
      if (set.is_warmup || set.deleted_at || !(kg > 0) || !(reps >= 1) || discarded.has(set.session_id)) return false;
      return kg > (best.get(slot(set.exercise_id, repRangeOf(reps))) ?? 0);
    })
    .map((set) => set.exercise_id as string);
}

/** `copy` ya pasó por `prepare`. Sin `groups`, todos. */
export function missing(copy: Copy, current: Current, groups: readonly Group[] = GROUPS): Plan {
  /** Id de la copia → el que tiene o tendrá aquí; null si no vuelve porque así toca. */
  const moved = {} as Record<Field, Map<unknown, string | null>>;
  const here = {} as Record<Field, Set<unknown>>;
  /** Los que se insertan en esta recuperación. */
  const added = {} as Record<Field, Set<unknown>>;
  for (const { field } of TABLES) {
    moved[field] = new Map();
    added[field] = new Set();
    here[field] = new Set(current[field].map(({ id }) => id));
  }
  for (const { id } of current.library.exercises) here.exercises.add(id);
  for (const { id } of current.library.foods) here.foods.add(id);
  /** undefined: no está en ningún lado. */
  const place = (to: Field, id: unknown): string | null | undefined => {
    const known = moved[to].get(id);
    if (known !== undefined) return known;
    return here[to].has(id) ? (id as string) : undefined;
  };

  const liveSets = new Map<unknown, Row[]>();
  for (const set of copy.sets) {
    if (!set.deleted_at) add(liveSets, set.session_id, set);
  }

  // Una cuenta nueva trae rutinas de ejemplo: las idénticas no se repiten.
  const copiedTemplates = new Set(copy.templates.map(({ id }) => id));
  const twins = new Map<unknown, Row[]>();
  const nowSigned = signatures(current.templates, current.templateExercises);
  for (const row of current.templates) {
    // La que ya coincide por id no cuenta por otra.
    if (!copiedTemplates.has(row.id)) add(twins, nowSigned.get(row.id), row);
  }
  const copySigned = signatures(copy.templates, copy.templateExercises);

  const targets: Plan['targets'] = [];
  const relinks = new Map<string, Plan['relinks'][number]>();
  let lost = 0;

  const drafts = TABLES.map((table) => {
    const { field, soft, within } = table;
    const chosen = groups.includes(table.group);
    const hasId = table.pk.includes('id');
    let activeTaken = current[field].some((row) => isActive(field, row));
    const byId = new Map(hasId ? current[field].map((row) => [row.id, row]) : []);
    const byKey = new Map<string | null, Row>(current[field].map((row) => [keyOf(table, row), row]));
    byKey.delete(null);
    /** Los que ya contienen algo de esta tabla. */
    const filled = new Set(within ? current[field].map((row) => row[within]) : []);
    const container = table.links.find(({ column }) => column === within);

    const insert: { row: Row; carried: boolean }[] = [];
    const revive = new Set<string>();
    for (const row of copy[field]) {
      if (table.owned && row.user_id !== copy.userId) continue;
      if (hasId && typeof row.id !== 'string') continue;
      const gone = Boolean(soft && row[soft]);

      const linked = { ...row };
      /** Lo obligatorio no vuelve porque así toca. */
      let skipped = false;
      /** Lo obligatorio no está en ningún lado. */
      let broken = false;
      for (const { column, to, required } of table.links) {
        const id = row[column] == null ? undefined : place(to, row[column]);
        if (required && id === null) skipped = true;
        if (required && id === undefined) broken = true;
        linked[column] = id ?? null;
      }

      const match =
        byId.get(row.id) ??
        byKey.get(keyOf(table, linked)) ??
        (field === 'templates' ? twins.get(copySigned.get(row.id))?.shift() : undefined);
      if (match) {
        if (hasId) moved[field].set(row.id, match.id as string);
        if (chosen && soft && !skipped && !gone && match[soft]) revive.add(match.id as string);
        if (field === 'nutritionTargets' && chosen && match.id !== row.id && isUntouchedTarget(match)) {
          if (TARGET_VALUES.some((column) => Number(row[column]) !== Number(match[column])) || row.adaptive) {
            const values = Object.fromEntries([...TARGET_VALUES, 'adaptive'].map((column) => [column, row[column]]));
            targets.push({ id: match.id as string, values });
          }
        }
        if (field === 'sessions' && match.id === row.id && (chosen || groups.includes('rutinas'))) {
          for (const { column } of table.links) {
            const to = linked[column] as string | null;
            if (match[column] != null || !to) continue;
            const relink = relinks.get(`${column} ${to}`) ?? { column, to, ids: [] };
            relink.ids.push(match.id as string);
            relinks.set(`${column} ${to}`, relink);
          }
        }
        continue;
      }

      const parent = within && linked[within];
      const inPlace = Boolean(parent && !added[container!.to].has(parent) && filled.has(parent));
      const carried = !chosen || gone;
      let fresh: Row | null = skipped || broken || inPlace || (carried && !table.carried) ? null : linked;
      if (fresh && field === 'sessions' && ['active', 'paused'].includes(String(fresh.status))) {
        fresh = finish(fresh, liveSets.get(row.id));
      }
      if (!fresh) {
        const isLost = broken && !skipped && !inPlace && !gone;
        if (isLost) lost += 1;
        // De algo perdido, lo que colgaba de él también se pierde.
        if (hasId && !isLost) moved[field].set(row.id, null);
        continue;
      }
      if (field === 'programs') fresh = { ...fresh, coach_id: null };
      if (isActive(field, fresh)) {
        if (activeTaken) fresh = { ...fresh, status: 'archived' };
        activeTaken = true;
      }
      insert.push({ row: fresh, carried });
      if (hasId) {
        moved[field].set(row.id, row.id as string);
        added[field].add(row.id);
        byId.set(row.id, fresh);
      }
      // Un archivo alterado puede traer dos que la base no deja juntas.
      const key = keyOf(table, linked);
      if (key !== null) byKey.set(key, fresh);
    }
    return { table, insert, revive: [...revive] };
  });

  const used = new Set<unknown>();
  for (const { table, insert } of drafts) {
    for (const { row } of insert) {
      for (const { column } of table.links) used.add(row[column]);
      // Los propios que nombra un día de programa también tienen que volver.
      if (Array.isArray(row.prescription)) {
        for (const e of row.prescription) used.add(ownId(String(e?.slug)));
      }
    }
  }
  const tables = drafts.map(({ table, insert, revive }) => ({
    table,
    insert: insert.filter(({ row, carried }) => !carried || used.has(row.id)).map(({ row }) => row),
    revive,
  }));

  const gym = copy.profile?.gym_profile;
  const wantsGym =
    groups.includes('rutinas') && current.profile && isEmpty(current.profile.gym_profile) && !isEmpty(gym);

  const planOf = (field: Field) => tables.find(({ table }) => table.field === field)!;
  const revivedSets = new Set(planOf('sets').revive);
  const revivedSessions = new Set(planOf('sessions').revive);
  const touched = [
    ...planOf('sets').insert,
    ...current.sets.filter(
      (set) => revivedSets.has(set.id as string) || revivedSessions.has(set.session_id as string),
    ),
  ].map((set) => set.exercise_id as string);

  return {
    groups: GROUPS.map((id) => ({
      id,
      missing:
        drafts
          .filter(({ table }) => table.group === id)
          .reduce((sum, { insert, revive }) => sum + insert.filter(({ carried }) => !carried).length + revive.length, 0) +
        (id === 'rutinas' && wantsGym ? 1 : 0) +
        (id === 'comida' ? targets.length : 0),
    })),
    tables,
    gym: wantsGym ? (gym as Row) : null,
    targets,
    relinks: [...relinks.values()],
    exercises: [...new Set([...touched, ...staleRecords(current)])],
    lost,
  };
}
