/**
 * Importar Strong (CSV) + exportar/eliminar datos — Hierro 83 (T9, F06, S21).
 *
 * El cliente de datos es inyectable (patrón T0/T1/T5/T6): las
 * rutas pasan getServerClient(); los tests pasan un cliente
 * falso. La visibilidad la impone RLS en la base de datos; el
 * store nunca amplía lo que RLS permite.
 *
 * Formato CSV de Strong (exportación de la app Strong):
 *   Date,Workout Name,Exercise Name,Set Order,Weight,Weight Unit,
 *   Reps,RPE,Distance,Distance Unit,Seconds,Notes,Workout Notes,
 *   Workout Duration (seconds)
 * con fecha ISO "YYYY-MM-DD HH:mm:ss". El recon (F06) advierte
 * que abrir el CSV en una hoja de cálculo rompe el formato de
 * fecha: una fecha no-ISO no tumba la importación, va a
 * `unmatched` con reason 'invalid_date'. RPE, distancia y
 * segundos no tienen columna en `sets` (schema.sql) y se
 * ignoran; Notes va a `sets.notes`.
 *
 * Reglas duras:
 * - kg/lb se confirma ANTES de importar: sin weightUnit, 400.
 *   La unidad confirmada es la del archivo; si una fila trae
 *   su propia unidad válida (kg/lb), manda la de la fila.
 * - CSV > 5 MB se rechaza (400), sin tocar la BD.
 * - Emparejado de ejercicios por nombre normalizado (sin
 *   tildes, minúsculas) contra la biblioteca visible (semilla
 *   + propios). Sin emparejar → `unmatched`, el resto se importa.
 * - Reimportar el mismo CSV no duplica: un grupo cuya fecha
 *   de inicio ya existe para el usuario se salta.
 * - Borrar la cuenta elimina todos los datos propios y
 *   anonimiza (vacía el texto de y desvincula al autor de) las
 *   revisiones escritas como coach; las revisiones donde el
 *   usuario era el cliente se borran con sus datos. T14:
 *   `coach_id` en session_reviews es nullable con
 *   `on delete set null`, así que el borrado del perfil ya no
 *   elimina por cascada las filas anonimizadas.
 * - La hora de Strong se toma tal cual (hora local del
 *   entrenamiento) y se guarda como timestamptz; la fecha
 *   (parte YYYY-MM-DD) es lo que agrupa sesiones y lo que
 *   nunca cambia.
 */
import type { DbClient } from '../db/client';
import { ApiError } from '../sessions/store';
import { recomputePrs } from '../prs/recompute';
import type { ExerciseRow } from '../exercises/search';
import {
  MAX_CSV_BYTES,
  weightUnitSchema,
  profilePatchSchema,
  type ProfilePatchInput,
  type WeightUnit,
} from '../validation/import';

/** Mínimo que el store necesita del cliente de datos. */
export type ImportStoreClient = DbClient;

type Row = Record<string, unknown>;

export interface UnmatchedRow {
  /** Nº de fila del CSV (cabecera = 1). */
  row: number;
  exerciseName: string | null;
  date: string | null;
  reason: 'invalid_date' | 'exercise_not_matched' | 'invalid_set';
}

export interface ParsedStrongSet {
  exerciseName: string;
  exerciseId: string;
  setIndex: number;
  weightKg: number;
  reps: number;
  notes: string;
}

export interface ParsedStrongSession {
  name: string;
  startedAt: string;
  endedAt: string;
  sets: ParsedStrongSet[];
}

export interface ParsedStrongImport {
  sessions: ParsedStrongSession[];
  unmatched: UnmatchedRow[];
  totalRows: number;
}

export interface StrongImportResult {
  sessions: number;
  sets: number;
  skipped: number;
  unmatched: UnmatchedRow[];
  sessionIds: string[];
}

export interface Profile {
  id: string;
  name: string;
  email: string;
  units: 'kg' | 'lb';
  language: 'es' | 'en';
  gymId: string | null;
}

/** Lo de la biblioteca compartida que usan los datos: recargarla cambia los ids. */
export interface LibraryRow {
  id: string;
  slug: string | null;
  name: string;
}

export interface Library {
  exercises: LibraryRow[];
  foods: LibraryRow[];
}

export interface ExportDump {
  exportedAt: string;
  userId: string;
  library: Library;
  profile: Row | null;
  exercises: Row[];
  templates: Row[];
  templateExercises: Row[];
  sessions: Row[];
  sets: Row[];
  personalRecords: Row[];
  foods: Row[];
  foodLogs: Row[];
  nutritionTargets: Row[];
  weightLogs: Row[];
  measurements: Row[];
  photos: Row[];
  cardioLogs: Row[];
  sleepLogs: Row[];
  programs: Row[];
  programDays: Row[];
  coachCodes: Row[];
  coachClients: Row[];
  sessionReviews: Row[];
  checkIns: Row[];
  coachRoutines: Row[];
  coachMessages: Row[];
  sessionExercises: Row[];
  favoriteFoods: Row[];
  savedMeals: Row[];
  savedMealItems: Row[];
  programReviews: Row[];
  sessionFeedback: Row[];
  nutritionPlans: Row[];
  nutritionReviews: Row[];
  waterLogs: Row[];
  shopPrices: Row[];
  shopPrefs: Row[];
  aiAccess: Row[];
  aiUse: Row[];
  techniqueSets: Row[];
  liftGoals: Row[];
  waterProfiles: Row[];
}

const LB_TO_KG = 0.45359237;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Nombre normalizado para emparejar ejercicios (sin tildes, minúsculas). */
export function normalizeExerciseName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/** Tras la comilla de cierre solo quedan espacios y el fin del campo. */
const FIELD_END = /[^\S\r\n]*(?:[,\r\n]|$)/y;
/**
 * Un renglón que parece otra fila: empieza con fecha y tiene tantas columnas
 * como la cabecera. Una nota como «2026-11-20, rodilla, leve» no llega.
 */
function rowLike(columns: number): RegExp {
  return new RegExp(
    `[\\r\\n][^\\S\\r\\n]*"?\\d{4}[-/]\\d{2}[-/]\\d{2}[^,\\r\\n]*(?:,[^,\\r\\n]*){${Math.max(2, columns - 1)}}`,
  );
}

/**
 * Campo entre comillas que abre en `open`, o null si la comilla no se
 * cierra (así no se traga el resto del archivo).
 */
function readQuoted(
  text: string,
  open: number,
  row: RegExp,
): { value: string; end: number } | null {
  let value = '';
  let multiline = false;
  for (let i = open + 1; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"') {
      if (text[i + 1] === '"') {
        value += '"';
        i += 1;
        continue;
      }
      // Si cruzó líneas y no cierra el campo, o si lo que abarca trae otras
      // filas, es la comilla de otra fila: esta nunca se cerró.
      FIELD_END.lastIndex = i + 1;
      if (multiline && (!FIELD_END.test(text) || row.test(value))) {
        return null;
      }
      return { value, end: i };
    }
    if (ch === '\r' || ch === '\n') multiline = true;
    value += ch;
  }
  return null;
}

/** CSV completo a filas de celdas; ignora los renglones vacíos. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let cells: string[] = [];
  let cur = '';
  let quoted = false;
  let rowStart = 0;
  let row = rowLike(0);
  const endCell = () => {
    cells.push(cur.trim());
    cur = '';
    quoted = false;
  };
  const endRow = (end: number) => {
    endCell();
    if (text.slice(rowStart, end).trim() !== '') rows.push(cells);
    if (rows.length === 1) row = rowLike(rows[0].length);
    cells = [];
  };
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    // La comilla abre campo solo si es lo primero (después de espacios).
    if (ch === '"' && !quoted && cur.trim() === '') {
      const field = readQuoted(text, i, row);
      if (field) {
        cur = field.value;
        quoted = true;
        i = field.end;
        continue;
      }
    }
    if (ch === ',') {
      endCell();
    } else if (ch === '\r' || ch === '\n') {
      endRow(i);
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      rowStart = i + 1;
    } else {
      cur += ch;
    }
  }
  endRow(text.length);
  return rows;
}

/**
 * Fecha ISO de Strong: "YYYY-MM-DD HH:mm:ss" o "YYYY-MM-DD"
 * (también con /). Devuelve ISO UTC o null si no es válida.
 * "01/12/2026" o basura → null (fecha rota de hoja de cálculo).
 */
export function parseStrongDate(value: string): string | null {
  const match =
    /^(\d{4})[-/](\d{2})[-/](\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(
      value.trim(),
    );
  if (!match) return null;
  const [, y, m, d, hh = '00', mm = '00', ss = '00'] = match;
  const year = Number(y);
  const month = Number(m);
  const day = Number(d);
  const hour = Number(hh);
  const minute = Number(mm);
  const second = Number(ss);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (hour > 23 || minute > 59 || second > 59) return null;
  const built = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (
    built.getUTCFullYear() !== year ||
    built.getUTCMonth() !== month - 1 ||
    built.getUTCDate() !== day
  ) {
    return null;
  }
  return built.toISOString();
}

function toKg(weight: number, unit: WeightUnit): number {
  return round2(unit === 'lb' ? weight * LB_TO_KG : weight);
}

/**
 * Parsea un CSV de Strong sin tocar la BD. Puro y testeable.
 * Lanza Error('missing_columns') si falta Date, Workout Name o
 * Exercise Name en la cabecera.
 */
export function parseStrongCsv(
  csv: string,
  exercises: Array<Pick<ExerciseRow, 'id' | 'name'>>,
  confirmedUnit: WeightUnit,
): ParsedStrongImport {
  const rows = parseCsv(csv);
  if (rows.length === 0) throw new Error('missing_columns');
  const header = rows[0].map((h) => h.toLowerCase());
  const col = (name: string): number => header.indexOf(name);
  const dateCol = col('date');
  const workoutCol = col('workout name');
  const exerciseCol = col('exercise name');
  if (dateCol < 0 || workoutCol < 0 || exerciseCol < 0) {
    throw new Error('missing_columns');
  }
  const orderCol = col('set order');
  const weightCol = col('weight');
  const weightUnitCol = col('weight unit');
  const repsCol = col('reps');
  const notesCol = col('notes');
  const durationCol = col('workout duration (seconds)');

  const byName = new Map<string, Pick<ExerciseRow, 'id' | 'name'>>();
  for (const ex of exercises) {
    byName.set(normalizeExerciseName(ex.name), ex);
  }

  const groups = new Map<string, ParsedStrongSession>();
  const unmatched: UnmatchedRow[] = [];
  const setCounters = new Map<string, number>();
  let totalRows = 0;

  for (let i = 1; i < rows.length; i += 1) {
    const rowNo = i + 1;
    const cells = rows[i];
    totalRows += 1;
    const rawDate = cells[dateCol] ?? '';
    const workoutName = cells[workoutCol] ?? '';
    const exerciseName = cells[exerciseCol] ?? '';
    const startedAt = parseStrongDate(rawDate);
    if (!startedAt) {
      unmatched.push({
        row: rowNo,
        exerciseName: exerciseName || null,
        date: rawDate || null,
        reason: 'invalid_date',
      });
      continue;
    }
    const matched = byName.get(normalizeExerciseName(exerciseName));
    if (!matched) {
      unmatched.push({
        row: rowNo,
        exerciseName: exerciseName || null,
        date: rawDate || null,
        reason: 'exercise_not_matched',
      });
      continue;
    }
    const reps = Number.parseInt(cells[repsCol] ?? '', 10);
    const weightRaw = Number.parseFloat(cells[weightCol] ?? '');
    if (!Number.isFinite(reps) || reps < 0) {
      unmatched.push({
        row: rowNo,
        exerciseName,
        date: rawDate,
        reason: 'invalid_set',
      });
      continue;
    }
    const rowUnitRaw = (cells[weightUnitCol] ?? '').toLowerCase();
    const rowUnit: WeightUnit =
      rowUnitRaw === 'kg' || rowUnitRaw === 'lb' ? rowUnitRaw : confirmedUnit;
    const weightKg = Number.isFinite(weightRaw) ? toKg(weightRaw, rowUnit) : 0;

    const datePart = startedAt.slice(0, 10);
    const key = `${datePart}|${workoutName}`;
    let group = groups.get(key);
    if (!group) {
      const durationSec = Number.parseInt(cells[durationCol] ?? '', 10);
      const endedAt =
        Number.isFinite(durationSec) && durationSec > 0
          ? new Date(Date.parse(startedAt) + durationSec * 1000).toISOString()
          : startedAt;
      group = { name: workoutName, startedAt, endedAt, sets: [] };
      groups.set(key, group);
    }
    const order = Number.parseInt(cells[orderCol] ?? '', 10);
    const counterKey = `${key}|${exerciseName}`;
    const nextSequential = (setCounters.get(counterKey) ?? 0) + 1;
    setCounters.set(counterKey, nextSequential);
    const setIndex =
      Number.isFinite(order) && order >= 1 ? order - 1 : nextSequential - 1;
    group.sets.push({
      exerciseName,
      exerciseId: matched.id ?? '',
      setIndex,
      weightKg,
      reps,
      notes: notesCol >= 0 ? (cells[notesCol] ?? '') : '',
    });
  }

  const sessions = [...groups.values()].sort((a, b) =>
    a.startedAt.localeCompare(b.startedAt),
  );
  return { sessions, unmatched, totalRows };
}

/** Genera un uuid v4 (crypto disponible en Node y navegador). */
function newClientId(): string {
  return crypto.randomUUID();
}

async function listExercises(
  client: ImportStoreClient,
  userId: string,
): Promise<Array<Pick<ExerciseRow, 'id' | 'name'>>> {
  const { data, error } = await client
    .from('exercises')
    .select('id,user_id,name')
    .or(`user_id.is.null,user_id.eq.${userId}`);
  if (error) throw new ApiError(500, 'server_error');
  return ((data ?? []) as Row[]).map((r) => ({
    id: r.id as string,
    name: r.name as string,
  }));
}

/**
 * Importa un CSV de Strong: crea sesiones terminadas con sus
 * series. Requiere weightUnit confirmado (sin él, 400) y CSV
 * ≤ 5 MB (si no, 400, sin tocar la BD). Devuelve el resumen:
 * sesiones y series creadas, grupos ya importados que se
 * saltaron, y filas sin emparejar.
 */
export async function importStrong(
  client: ImportStoreClient,
  userId: string,
  csv: string,
  options: { weightUnit?: string },
): Promise<StrongImportResult> {
  const parsedUnit = weightUnitSchema.safeParse(options?.weightUnit);
  if (!parsedUnit.success) {
    throw new ApiError(400, 'invalid_input', undefined, {
      field: 'weightUnit',
    });
  }
  if (csv.length > MAX_CSV_BYTES) {
    throw new ApiError(400, 'invalid_input', undefined, { field: 'csv' });
  }
  let parsed: ParsedStrongImport;
  try {
    const exercises = await listExercises(client, userId);
    parsed = parseStrongCsv(csv, exercises, parsedUnit.data);
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof Error && err.message === 'missing_columns') {
      throw new ApiError(400, 'invalid_input', undefined, {
        field: 'csv',
        reason: 'missing_columns',
      });
    }
    throw new ApiError(500, 'server_error');
  }

  // Sesiones ya importadas (misma fecha de inicio): se saltan,
  // para que reimportar el mismo archivo no duplique nada.
  const { data: existingSessions, error: listError } = await client
    .from('workout_sessions')
    .select('id,started_at')
    .eq('user_id', userId);
  if (listError) throw new ApiError(500, 'server_error');
  const existingStarts = new Set(
    ((existingSessions ?? []) as Row[]).map((r) => String(r.started_at)),
  );

  const sessionIds: string[] = [];
  let sessionsCreated = 0;
  let setsCreated = 0;
  let skipped = 0;
  const touchedExercises = new Set<string>();

  for (const group of parsed.sessions) {
    if (existingStarts.has(group.startedAt)) {
      skipped += 1;
      continue;
    }
    const { data, error } = await client
      .from('workout_sessions')
      .insert({
        client_id: newClientId(),
        user_id: userId,
        template_id: null,
        status: 'completed',
        started_at: group.startedAt,
        ended_at: group.endedAt,
        notes: `Importado de Strong: ${group.name}`,
        survey_pre: {},
        survey_post: {},
      })
      .select('id')
      .single();
    if (error || !data) throw new ApiError(500, 'server_error');
    const sessionId = (data as Row).id as string;
    sessionIds.push(sessionId);
    sessionsCreated += 1;

    const setRows = group.sets.map((s) => ({
      client_id: newClientId(),
      session_id: sessionId,
      user_id: userId,
      exercise_id: s.exerciseId,
      set_index: s.setIndex,
      side: 'both',
      weight_kg: s.weightKg,
      reps: s.reps,
      rir: null,
      is_warmup: false,
      notes: s.notes,
      is_pr: false,
    }));
    if (setRows.length > 0) {
      const { error: setsError } = await client.from('sets').insert(setRows);
      if (setsError) throw new ApiError(500, 'server_error');
      setsCreated += setRows.length;
      for (const s of group.sets) touchedExercises.add(s.exerciseId);
    }
  }

  // PRs de los ejercicios importados (best-effort: si el
  // recálculo falla, la importación ya está guardada y los PRs
  // se recalculan al guardar la próxima serie).
  for (const exerciseId of touchedExercises) {
    try {
      await recomputePrs(client, userId, exerciseId);
    } catch {
      // No tumba la importación; queda registrado en el reporte T9.
    }
  }

  return {
    sessions: sessionsCreated,
    sets: setsCreated,
    skipped,
    unmatched: parsed.unmatched,
    sessionIds,
  };
}

const EXPORT_PAGE = 500;

/** Por qué se ordena cada tabla sin `id`; con otro orden, una página repetiría o saltaría filas. */
const PAGE_ORDER: Record<string, string[]> = {
  session_feedback: ['session_id'],
  favorite_foods: ['food_id'],
  shop_prefs: ['user_id'],
  ai_access: ['user_id'],
  ai_use: ['day', 'task'],
  lift_goals: ['user_id', 'lift'],
  water_profiles: ['user_id'],
  coach_codes: ['coach_id'],
};

type ListAnswer = PromiseLike<{ data: unknown; error: unknown }>;
interface ListQuery extends ListAnswer {
  order(column: string): ListQuery;
  // Los clientes falsos de las pruebas no las traen todas: ahí llega todo de una vez.
  gt?: (column: string, value: unknown) => ListQuery;
  limit?: (count: number) => ListQuery;
  range?: (from: number, to: number) => ListAnswer;
}

/** Todas las filas: el Data API puede recortar la respuesta, y aquí faltaría sin aviso. */
async function listAll(table: string, build: () => unknown): Promise<Row[]> {
  const order = PAGE_ORDER[table];
  const rows: Row[] = [];
  for (;;) {
    let query = build() as ListQuery;
    for (const column of order ?? ['id']) query = query.order(column);
    const paged = order ? query.range : query.gt && query.limit;
    let answer: ListAnswer = query;
    if (paged && order) {
      answer = query.range!(rows.length, rows.length + EXPORT_PAGE - 1);
    } else if (paged) {
      // Desde la última y no por posición: borrar a media lectura recorrería las demás.
      if (rows.length) query = query.gt!('id', rows[rows.length - 1].id);
      answer = query.limit!(EXPORT_PAGE);
    }
    const { data, error } = await answer;
    if (error) throw new Error('export_failed');
    const page = (data ?? []) as Row[];
    rows.push(...page);
    if (!paged || page.length < EXPORT_PAGE) return rows;
  }
}

async function listEq(
  client: ImportStoreClient,
  table: string,
  col: string,
  val: unknown,
): Promise<Row[]> {
  return listAll(table, () => client.from(table).select('*').eq(col, val));
}

async function listOr(
  client: ImportStoreClient,
  table: string,
  expr: string,
): Promise<Row[]> {
  return listAll(table, () => client.from(table).select('*').or(expr));
}

async function listIn(
  client: ImportStoreClient,
  table: string,
  col: string,
  vals: unknown[],
): Promise<Row[]> {
  const rows: Row[] = [];
  // La lista viaja en la URL: por lotes para no pasar su límite.
  for (let i = 0; i < vals.length; i += 150) {
    const batch = vals.slice(i, i + 150);
    rows.push(...(await listAll(table, () => client.from(table).select('*').in(col, batch))));
  }
  return rows;
}

/** La biblioteca compartida completa, solo con lo que sirve para reconocerla. */
export async function listLibrary(client: ImportStoreClient): Promise<Library> {
  const list = async (table: 'exercises' | 'foods') =>
    (
      await listAll(table, () =>
        client.from(table).select('id,slug,name').or('user_id.is.null'),
      )
    ).map(
      (row): LibraryRow => ({
        id: row.id as string,
        slug: (row.slug as string | null) ?? null,
        name: row.name as string,
      }),
    );
  const [exercises, foods] = await Promise.all([list('exercises'), list('foods')]);
  return { exercises, foods };
}

/** Todos los textos de un valor, también dentro de jsonb. */
function collectStrings(value: unknown, found: Set<string>): Set<string> {
  if (typeof value === 'string') found.add(value);
  else if (value && typeof value === 'object') {
    for (const inner of Object.values(value)) collectStrings(inner, found);
  }
  return found;
}

/** Exporta TODOS los datos del usuario como JSON (F06). */
export async function exportMe(
  client: ImportStoreClient,
  userId: string,
): Promise<ExportDump> {
  const [library, profileRows, exercises, templates, sessions, sets, personalRecords, foods] =
    await Promise.all([
      listLibrary(client),
      listEq(client, 'profiles', 'id', userId),
      listEq(client, 'exercises', 'user_id', userId),
      listEq(client, 'workout_templates', 'user_id', userId),
      listEq(client, 'workout_sessions', 'user_id', userId),
      listEq(client, 'sets', 'user_id', userId),
      listEq(client, 'personal_records', 'user_id', userId),
      listEq(client, 'foods', 'user_id', userId),
    ]);
  const templateIds = templates.map((t) => t.id);
  const [
    templateExercises,
    foodLogs,
    nutritionTargets,
    weightLogs,
    measurements,
    photos,
    cardioLogs,
    sleepLogs,
    programs,
    coachClients,
    sessionReviews,
    checkIns,
    coachRoutines,
  ] = await Promise.all([
    listIn(client, 'template_exercises', 'template_id', templateIds),
    listEq(client, 'food_logs', 'user_id', userId),
    listEq(client, 'nutrition_targets', 'user_id', userId),
    listEq(client, 'body_weight_logs', 'user_id', userId),
    listEq(client, 'body_measurements', 'user_id', userId),
    listEq(client, 'progress_photos', 'user_id', userId),
    listEq(client, 'cardio_logs', 'user_id', userId),
    listEq(client, 'sleep_logs', 'user_id', userId),
    // Los que mandó como coach son de quien los entrena.
    listEq(client, 'programs', 'user_id', userId),
    listOr(
      client,
      'coach_clients',
      `coach_id.eq.${userId},client_id.eq.${userId}`,
    ),
    listOr(
      client,
      'session_reviews',
      `coach_id.eq.${userId},client_id.eq.${userId}`,
    ),
    // Lo que le contestan como coach es de quien contestó.
    listEq(client, 'check_ins', 'client_id', userId),
    // Solo las que recibió.
    listEq(client, 'coach_routines', 'client_id', userId),
  ]);
  const programIds = programs.map((p) => p.id);
  const coachClientIds = coachClients.map((c) => c.id);
  const [
    programDays,
    coachMessages,
    sessionExercises,
    favoriteFoods,
    savedMeals,
    programReviews,
    sessionFeedback,
    nutritionPlans,
    nutritionReviews,
    waterLogs,
    shopPrices,
    shopPrefs,
    aiAccess,
    aiUse,
    techniqueSets,
    liftGoals,
    waterProfiles,
    coachCodes,
  ] = await Promise.all([
    listIn(client, 'program_days', 'program_id', programIds),
    listIn(client, 'coach_messages', 'coach_client_id', coachClientIds),
    listIn(client, 'session_exercises', 'session_id', sessions.map((s) => s.id)),
    listEq(client, 'favorite_foods', 'user_id', userId),
    listEq(client, 'saved_meals', 'user_id', userId),
    listEq(client, 'program_reviews', 'user_id', userId),
    listEq(client, 'session_feedback', 'user_id', userId),
    listEq(client, 'nutrition_plans', 'user_id', userId),
    listEq(client, 'nutrition_reviews', 'user_id', userId),
    listEq(client, 'water_logs', 'user_id', userId),
    listEq(client, 'shop_prices', 'user_id', userId),
    listEq(client, 'shop_prefs', 'user_id', userId),
    listEq(client, 'ai_access', 'user_id', userId),
    listEq(client, 'ai_use', 'user_id', userId),
    listEq(client, 'technique_sets', 'user_id', userId),
    listEq(client, 'lift_goals', 'user_id', userId),
    listEq(client, 'water_profiles', 'user_id', userId),
    listEq(client, 'coach_codes', 'coach_id', userId),
  ]);
  const savedMealItems = await listIn(
    client,
    'saved_meal_items',
    'meal_id',
    savedMeals.map((m) => m.id),
  );
  const own = {
    profile: profileRows[0] ?? null,
    exercises,
    templates,
    templateExercises,
    sessions,
    sets,
    personalRecords,
    foods,
    foodLogs,
    nutritionTargets,
    weightLogs,
    measurements,
    photos,
    cardioLogs,
    sleepLogs,
    programs,
    programDays,
    coachCodes,
    coachClients,
    sessionReviews,
    checkIns,
    coachRoutines,
    coachMessages,
    sessionExercises,
    favoriteFoods,
    savedMeals,
    savedMealItems,
    programReviews,
    sessionFeedback,
    nutritionPlans,
    nutritionReviews,
    waterLogs,
    shopPrices,
    shopPrefs,
    aiAccess,
    aiUse,
    techniqueSets,
    liftGoals,
    waterProfiles,
  };
  const used = collectStrings(own, new Set());
  return {
    exportedAt: new Date().toISOString(),
    userId,
    // Para recuperar aunque la biblioteca se recargue con otros ids.
    library: {
      exercises: library.exercises.filter((row) => used.has(row.id)),
      foods: library.foods.filter((row) => used.has(row.id)),
    },
    ...own,
  };
}

async function deleteEq(
  client: ImportStoreClient,
  table: string,
  col: string,
  val: unknown,
): Promise<number> {
  const { data, error } = await client.from(table).delete().eq(col, val);
  if (error) throw new ApiError(500, 'server_error');
  return (data ?? []).length;
}

async function deleteOr(
  client: ImportStoreClient,
  table: string,
  expr: string,
): Promise<number> {
  const { data, error } = await client.from(table).delete().or(expr);
  if (error) throw new ApiError(500, 'server_error');
  return (data ?? []).length;
}

/** Borra por lista de valores; devuelve el nº de filas borradas. */
async function deleteIn(
  client: ImportStoreClient,
  table: string,
  col: string,
  vals: unknown[],
): Promise<number> {
  if (vals.length === 0) return 0;
  // El builder de PostgREST infiere data como never en delete().in();
  // el cast acota el resultado al contrato real { data, error }.
  const { data, error } = (await client
    .from(table)
    .delete()
    .in(col, vals)) as unknown as { data: Row[] | null; error: unknown };
  if (error) throw new ApiError(500, 'server_error');
  return (data ?? []).length;
}

/**
 * Borra la cuenta y todos los datos propios. Devuelve el nº
 * de filas borradas por tabla y cuántas revisiones escritas
 * como coach se anonimizaron (texto vaciado, fila conservada).
 * La eliminación del usuario de Neon Auth no se hace
 * aquí: requiere permisos de administrador; la ruta lo advierte.
 */
export async function deleteMe(
  client: ImportStoreClient,
  userId: string,
): Promise<{ deleted: Record<string, number>; anonymizedReviews: number }> {
  const deleted: Record<string, number> = {};
  const templates = await listEq(client, 'workout_templates', 'user_id', userId);
  const templateIds = templates.map((t) => t.id);
  const programs = await listEq(client, 'programs', 'user_id', userId);
  const programIds = programs.map((p) => p.id);
  const coachClients = await listOr(
    client,
    'coach_clients',
    `coach_id.eq.${userId},client_id.eq.${userId}`,
  );
  const coachClientIds = coachClients.map((c) => c.id);

  // La tabla más nueva va primero: si faltara su migración, falla sin borrar nada.
  // La tabla más nueva va primero: si falta su migración, no se borra nada.
  deleted.coach_codes = await deleteEq(client, 'coach_codes', 'coach_id', userId);
  deleted.water_profiles = await deleteEq(client, 'water_profiles', 'user_id', userId);
  deleted.lift_goals = await deleteEq(client, 'lift_goals', 'user_id', userId);
  deleted.technique_sets = await deleteEq(client, 'technique_sets', 'user_id', userId);
  // ai_use no se borra a mano (su tope dejaría de servir): se va con el perfil.
  deleted.ai_access = await deleteEq(client, 'ai_access', 'user_id', userId);
  deleted.template_exercises = await deleteIn(
    client,
    'template_exercises',
    'template_id',
    templateIds,
  );
  deleted.program_days = await deleteIn(
    client,
    'program_days',
    'program_id',
    programIds,
  );
  deleted.coach_messages = await deleteIn(
    client,
    'coach_messages',
    'coach_client_id',
    coachClientIds,
  );

  // Revisiones donde yo era el cliente: se borran con mis datos.
  deleted.session_reviews_client = await deleteEq(
    client,
    'session_reviews',
    'client_id',
    userId,
  );
  // Revisiones que escribí como coach: se borra mi texto y la fila se
  // conserva para el historial del cliente. Mi autoría la quita la
  // base al borrar el perfil (coach_id: on delete set null); ponerla
  // aquí en null lo rechaza RLS.
  const { data: anonymized, error: anonError } = await client
    .from('session_reviews')
    .update({ feedback: '', next_session_note: '' })
    .eq('coach_id', userId)
    .select('id');
  if (anonError) throw new ApiError(500, 'server_error');
  const anonymizedReviews = (anonymized ?? []).length;

  deleted.sets = await deleteEq(client, 'sets', 'user_id', userId);
  deleted.sessions = await deleteEq(
    client,
    'workout_sessions',
    'user_id',
    userId,
  );
  deleted.personal_records = await deleteEq(
    client,
    'personal_records',
    'user_id',
    userId,
  );
  deleted.food_logs = await deleteEq(client, 'food_logs', 'user_id', userId);
  deleted.foods = await deleteEq(client, 'foods', 'user_id', userId);
  deleted.exercises = await deleteEq(client, 'exercises', 'user_id', userId);
  deleted.nutrition_targets = await deleteEq(
    client,
    'nutrition_targets',
    'user_id',
    userId,
  );
  deleted.body_weight_logs = await deleteEq(
    client,
    'body_weight_logs',
    'user_id',
    userId,
  );
  deleted.body_measurements = await deleteEq(
    client,
    'body_measurements',
    'user_id',
    userId,
  );
  deleted.progress_photos = await deleteEq(
    client,
    'progress_photos',
    'user_id',
    userId,
  );
  deleted.cardio_logs = await deleteEq(client, 'cardio_logs', 'user_id', userId);
  deleted.sleep_logs = await deleteEq(client, 'sleep_logs', 'user_id', userId);
  deleted.water_logs = await deleteEq(client, 'water_logs', 'user_id', userId);
  deleted.shop_prices = await deleteEq(client, 'shop_prices', 'user_id', userId);
  deleted.shop_prefs = await deleteEq(client, 'shop_prefs', 'user_id', userId);
  deleted.nutrition_reviews = await deleteEq(
    client,
    'nutrition_reviews',
    'user_id',
    userId,
  );
  deleted.nutrition_plans = await deleteEq(
    client,
    'nutrition_plans',
    'user_id',
    userId,
  );
  deleted.workout_templates = await deleteEq(
    client,
    'workout_templates',
    'user_id',
    userId,
  );
  // Los que mandó como coach se quedan con su dueño (coach_id queda en null).
  deleted.programs = await deleteEq(client, 'programs', 'user_id', userId);
  deleted.check_ins = await deleteOr(
    client,
    'check_ins',
    `client_id.eq.${userId},coach_id.eq.${userId}`,
  );
  deleted.coach_clients = await deleteOr(
    client,
    'coach_clients',
    `coach_id.eq.${userId},client_id.eq.${userId}`,
  );
  deleted.profiles = await deleteEq(client, 'profiles', 'id', userId);

  return { deleted, anonymizedReviews };
}

/** Nº de filas de datos propias que quedan (0 tras deleteMe). */
export async function countMyRows(
  client: ImportStoreClient,
  userId: string,
): Promise<number> {
  const templates = await listEq(client, 'workout_templates', 'user_id', userId);
  const programs = await listEq(client, 'programs', 'user_id', userId);
  const counts = await Promise.all([
    listEq(client, 'workout_sessions', 'user_id', userId),
    listEq(client, 'sets', 'user_id', userId),
    listEq(client, 'personal_records', 'user_id', userId),
    listEq(client, 'food_logs', 'user_id', userId),
    listEq(client, 'foods', 'user_id', userId),
    listEq(client, 'exercises', 'user_id', userId),
    listEq(client, 'nutrition_targets', 'user_id', userId),
    listEq(client, 'body_weight_logs', 'user_id', userId),
    listEq(client, 'body_measurements', 'user_id', userId),
    listEq(client, 'progress_photos', 'user_id', userId),
    listEq(client, 'cardio_logs', 'user_id', userId),
    listEq(client, 'sleep_logs', 'user_id', userId),
    listEq(client, 'session_reviews', 'client_id', userId),
    listOr(client, 'check_ins', `client_id.eq.${userId},coach_id.eq.${userId}`),
    listOr(
      client,
      'coach_clients',
      `coach_id.eq.${userId},client_id.eq.${userId}`,
    ),
    listEq(client, 'coach_messages', 'sender_id', userId),
    listEq(client, 'favorite_foods', 'user_id', userId),
    listEq(client, 'saved_meals', 'user_id', userId),
    listEq(client, 'program_reviews', 'user_id', userId),
    listEq(client, 'session_feedback', 'user_id', userId),
    listEq(client, 'nutrition_plans', 'user_id', userId),
    listEq(client, 'nutrition_reviews', 'user_id', userId),
    listEq(client, 'water_logs', 'user_id', userId),
    listEq(client, 'shop_prices', 'user_id', userId),
    listEq(client, 'shop_prefs', 'user_id', userId),
    listEq(client, 'ai_access', 'user_id', userId),
    listEq(client, 'technique_sets', 'user_id', userId),
    listEq(client, 'lift_goals', 'user_id', userId),
    listEq(client, 'water_profiles', 'user_id', userId),
    listEq(client, 'coach_codes', 'coach_id', userId),
    listEq(client, 'coach_routines', 'client_id', userId),
  ]);
  const templateExercises = await listIn(
    client,
    'template_exercises',
    'template_id',
    templates.map((t) => t.id),
  );
  const programDays = await listIn(
    client,
    'program_days',
    'program_id',
    programs.map((p) => p.id),
  );
  return (
    counts.reduce((sum, rows) => sum + rows.length, 0) +
    templateExercises.length +
    programDays.length +
    templates.length
  );
}

/** Perfil propio; 404 si no es suyo o no existe. */
export async function getProfile(
  client: ImportStoreClient,
  userId: string,
): Promise<Profile> {
  const { data, error } = await client
    .from('profiles')
    .select('id,name,email,units,language,gym_id')
    .eq('id', userId)
    .single();
  if (error || !data) throw new ApiError(404, 'profile_not_found');
  const row = data as Row;
  return {
    id: row.id as string,
    name: row.name as string,
    email: row.email as string,
    units: row.units as 'kg' | 'lb',
    language: row.language as 'es' | 'en',
    gymId: (row.gym_id as string | null) ?? null,
  };
}

/** Actualiza unidades/idioma/nombre del perfil propio. */
export async function updateProfile(
  client: ImportStoreClient,
  userId: string,
  input: ProfilePatchInput,
): Promise<Profile> {
  const parsed = profilePatchSchema.safeParse(input);
  if (!parsed.success) throw new ApiError(400, 'invalid_input');
  const patch: Row = { updated_at: new Date().toISOString() };
  if (parsed.data.name !== undefined) patch.name = parsed.data.name;
  if (parsed.data.units !== undefined) patch.units = parsed.data.units;
  if (parsed.data.language !== undefined) patch.language = parsed.data.language;
  const { data, error } = await client
    .from('profiles')
    .update(patch)
    .eq('id', userId)
    .select('id,name,email,units,language,gym_id')
    .single();
  if (error || !data) throw new ApiError(404, 'profile_not_found');
  const row = data as Row;
  return {
    id: row.id as string,
    name: row.name as string,
    email: row.email as string,
    units: row.units as 'kg' | 'lb',
    language: row.language as 'es' | 'en',
    gymId: (row.gym_id as string | null) ?? null,
  };
}
