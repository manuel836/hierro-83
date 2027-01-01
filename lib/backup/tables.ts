/**
 * Qué se copia y cómo se reconoce cada fila al recuperarla. Los padres van
 * antes que sus hijos: en ese orden se insertan. Toda tabla nueva con datos de
 * la persona va aquí o en NOT_COPIED; tests/backup-tables.test.ts avisa.
 */
import type { ExportDump } from '../import/strong';

export type Row = Record<string, unknown>;

export const GROUPS = ['entrenos', 'rutinas', 'comida', 'cuerpo'] as const;
export type Group = (typeof GROUPS)[number];

export type Field = Exclude<
  keyof ExportDump,
  | 'exportedAt'
  | 'userId'
  | 'library'
  | 'profile'
  | 'personalRecords'
  | 'photos'
  | 'coachCodes'
  | 'coachClients'
  | 'coachRoutines'
  | 'sessionReviews'
  | 'checkIns'
  | 'coachMessages'
  | 'aiAccess'
  | 'aiUse'
>;

export interface Link {
  column: string;
  to: Field;
  /** Sin él, la fila no se recupera; si es opcional, queda en nulo. */
  required: boolean;
}

export interface BackupTable {
  field: Field;
  table: string;
  group: Group;
  /** Llave primaria. */
  pk: string[];
  /** Tiene `user_id`; si no, es de quien sea su padre. */
  owned: boolean;
  /**
   * Otra forma de saber que es la misma, sin contar `user_id`. Vacía: hay una
   * sola por persona.
   */
  key?: string[];
  links: Link[];
  /**
   * Es parte de otra cosa (la columna que la enlaza): vuelve solo si vuelve lo
   * que la contiene o si lo actual está vacío.
   */
  within?: string;
  /** Columna que la da por borrada. */
  soft?: string;
  /** Vuelve aunque no se cuente ni se escoja, si algo que sí vuelve la usa. */
  carried?: boolean;
}

const must = (column: string, to: Field): Link => ({ column, to, required: true });
const may = (column: string, to: Field): Link => ({ column, to, required: false });
const ID = ['id'];

export const TABLES: BackupTable[] = [
  { field: 'exercises', table: 'exercises', group: 'entrenos', pk: ID, owned: true, links: [], carried: true },
  { field: 'foods', table: 'foods', group: 'comida', pk: ID, owned: true, key: ['barcode'], links: [], soft: 'hidden_at', carried: true },

  { field: 'templates', table: 'workout_templates', group: 'rutinas', pk: ID, owned: true, links: [] },
  {
    field: 'templateExercises', table: 'template_exercises', group: 'rutinas', pk: ID, owned: false,
    within: 'template_id',
    links: [must('template_id', 'templates'), must('exercise_id', 'exercises')],
  },
  { field: 'programs', table: 'programs', group: 'rutinas', pk: ID, owned: true, links: [] },
  {
    field: 'programDays', table: 'program_days', group: 'rutinas', pk: ID, owned: false,
    within: 'program_id',
    links: [must('program_id', 'programs'), may('template_id', 'templates')],
  },
  {
    field: 'programReviews', table: 'program_reviews', group: 'rutinas', pk: ID, owned: true,
    key: ['program_id', 'week'], links: [must('program_id', 'programs')],
  },
  { field: 'liftGoals', table: 'lift_goals', group: 'rutinas', pk: ['user_id', 'lift'], owned: true, key: ['lift'], links: [] },

  {
    field: 'sessions', table: 'workout_sessions', group: 'entrenos', pk: ID, owned: true, key: ['client_id'],
    links: [may('template_id', 'templates'), may('program_day_id', 'programDays')], soft: 'deleted_at',
  },
  {
    field: 'sessionExercises', table: 'session_exercises', group: 'entrenos', pk: ID, owned: false,
    key: ['session_id', 'exercise_id'], within: 'session_id',
    links: [must('session_id', 'sessions'), must('exercise_id', 'exercises')],
  },
  {
    field: 'sets', table: 'sets', group: 'entrenos', pk: ID, owned: true, key: ['client_id'],
    links: [must('session_id', 'sessions'), must('exercise_id', 'exercises')], soft: 'deleted_at',
  },
  {
    field: 'sessionFeedback', table: 'session_feedback', group: 'entrenos', pk: ['session_id'], owned: true,
    key: ['session_id'], links: [must('session_id', 'sessions')],
  },
  { field: 'cardioLogs', table: 'cardio_logs', group: 'entrenos', pk: ID, owned: true, links: [may('session_id', 'sessions')] },
  { field: 'techniqueSets', table: 'technique_sets', group: 'entrenos', pk: ID, owned: true, key: ['client_id'], links: [] },

  {
    field: 'foodLogs', table: 'food_logs', group: 'comida', pk: ID, owned: true, key: ['client_id'],
    links: [must('food_id', 'foods')], soft: 'deleted_at',
  },
  {
    field: 'favoriteFoods', table: 'favorite_foods', group: 'comida', pk: ['user_id', 'food_id'], owned: true,
    key: ['food_id'], links: [must('food_id', 'foods')],
  },
  { field: 'savedMeals', table: 'saved_meals', group: 'comida', pk: ID, owned: true, links: [] },
  {
    field: 'savedMealItems', table: 'saved_meal_items', group: 'comida', pk: ID, owned: false,
    within: 'meal_id',
    links: [must('meal_id', 'savedMeals'), must('food_id', 'foods')],
  },
  { field: 'nutritionTargets', table: 'nutrition_targets', group: 'comida', pk: ID, owned: true, key: ['applies_to'], links: [] },
  { field: 'nutritionPlans', table: 'nutrition_plans', group: 'comida', pk: ID, owned: true, links: [] },
  {
    field: 'nutritionReviews', table: 'nutrition_reviews', group: 'comida', pk: ID, owned: true,
    key: ['plan_id', 'week'], links: [must('plan_id', 'nutritionPlans')],
  },
  { field: 'shopPrices', table: 'shop_prices', group: 'comida', pk: ID, owned: true, key: ['client_id'], links: [] },
  { field: 'shopPrefs', table: 'shop_prefs', group: 'comida', pk: ['user_id'], owned: true, key: [], links: [] },

  { field: 'waterProfiles', table: 'water_profiles', group: 'cuerpo', pk: ['user_id'], owned: true, key: [], links: [] },
  { field: 'weightLogs', table: 'body_weight_logs', group: 'cuerpo', pk: ID, owned: true, key: ['log_date'], links: [] },
  { field: 'measurements', table: 'body_measurements', group: 'cuerpo', pk: ID, owned: true, links: [] },
  { field: 'sleepLogs', table: 'sleep_logs', group: 'cuerpo', pk: ID, owned: true, key: ['log_date'], links: [] },
  { field: 'waterLogs', table: 'water_logs', group: 'cuerpo', pk: ID, owned: true, key: ['log_date'], links: [] },
];

/** Lo que no se copia como tabla, y por qué. */
export const NOT_COPIED: Record<string, string> = {
  profiles: 'Lo crea el acceso; de él solo vuelve gym_profile, si está vacío.',
  gyms: 'Son compartidos y la app no deja crear propios.',
  personal_records: 'Se recalculan con las series.',
  progress_photos: 'Las fotos no entran en la copia y su fila sola no sirve.',
  coach_codes: 'El código se crea otra vez.',
  coach_clients: 'Es de dos personas: el permiso se da otra vez.',
  coach_routines: 'La manda otra persona.',
  session_reviews: 'La copia de uno guardaría lo que escribió el otro.',
  check_ins: 'La copia de uno guardaría datos del otro.',
  coach_messages: 'La copia de uno guardaría lo que escribió el otro.',
  ai_access: 'El permiso se da otra vez.',
  ai_use: 'Es el tope del día; solo lo cambia la base.',
  request_use: 'Es el tope del día; ni se puede leer, y se va con el perfil.',
};
