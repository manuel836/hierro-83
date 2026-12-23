/**
 * Búsqueda y filtrado de ejercicios — Hierro 83 (T1).
 *
 * Funciones puras, sin red: operan sobre las filas que devuelve el
 * store (semilla user_id null + propios del usuario). La visibilidad
 * es la regla de RLS en el cliente: un ejercicio propio solo lo ve
 * su dueño; la semilla la ven todos.
 *
 * La búsqueda ignora mayúsculas y tildes ('SENTADILLA' encuentra
 * 'Sentadilla trasera con barra'). Los filtros son por coincidencia
 * exacta de elemento en muscle_groups / equipment.
 */

export interface ExerciseRow {
  id?: string;
  user_id: string | null;
  name: string;
  muscle_groups: string[];
  equipment: string[];
  unilateral: boolean;
  // Ficha de la biblioteca (migración 0005); ausente en ejercicios
  // antiguos o propios.
  category?: ExerciseCategory;
  mechanic?: 'compound' | 'isolation' | null;
  is_bodyweight?: boolean;
  /** Ids de lib/exercises/muscles.ts. */
  primary_muscles?: string[];
  secondary_muscles?: string[];
  /** Ilustración de la posición inicial; la añade la API. */
  imageUrl?: string | null;
}

export type ExerciseCategory =
  | 'strength'
  | 'cardio'
  | 'stretching'
  | 'plyometrics'
  | 'olympic';

/** Ficha completa, para la pantalla del ejercicio. */
export interface ExerciseDetail extends ExerciseRow {
  difficulty: 'beginner' | 'intermediate' | 'advanced' | null;
  description: string;
  instructions: string[];
  tips: string[];
  imageStartUrl: string | null;
  imageEndUrl: string | null;
}

export interface ExerciseSearchOptions {
  q?: string;
  muscle?: string;
  equipment?: string;
  /** Si se pasa, se aplica la regla de visibilidad para ese usuario. */
  userId?: string;
}

/** Minúsculas, sin tildes, sin espacios extra. */
export function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** Filas que un usuario puede ver: semilla + sus propios ejercicios. */
export function visibleExercises(
  rows: ExerciseRow[],
  userId: string,
): ExerciseRow[] {
  return rows.filter((row) => row.user_id === null || row.user_id === userId);
}

/** Búsqueda por texto, músculo y equipo, combinables. */
export function searchExercises(
  rows: ExerciseRow[],
  options: ExerciseSearchOptions = {},
): ExerciseRow[] {
  const { q, muscle, equipment, userId } = options;
  let found = userId ? visibleExercises(rows, userId) : rows;

  const query = q ? normalize(q) : '';
  if (query) {
    found = found.filter(
      (row) =>
        normalize(row.name).includes(query) ||
        row.muscle_groups.some((m) => normalize(m).includes(query)),
    );
  }

  const muscleNorm = muscle ? normalize(muscle) : '';
  if (muscleNorm) {
    found = found.filter((row) =>
      row.muscle_groups.some((m) => normalize(m) === muscleNorm),
    );
  }

  const equipmentNorm = equipment ? normalize(equipment) : '';
  if (equipmentNorm) {
    found = found.filter((row) =>
      row.equipment.some((e) => normalize(e) === equipmentNorm),
    );
  }

  return found;
}

/**
 * Filtro por gimnasio activo: solo ejercicios usables con el equipo
 * del gimnasio (al menos un equipo del ejercicio está en el gimnasio).
 * Con la semilla actual, Dominadas ('barra dominadas') y Plancha
 * ('suelo') quedan fuera de Infinity Gym hasta que Manuel actualice
 * el equipo de su gimnasio.
 */
export function filterByGymEquipment(
  rows: ExerciseRow[],
  gymEquipment: string[],
): ExerciseRow[] {
  const available = new Set(gymEquipment.map((e) => normalize(e)));
  return rows.filter((row) =>
    row.equipment.some((e) => available.has(normalize(e))),
  );
}
