/**
 * Tipos de plantillas — Hierro 83 (T2, S12).
 *
 * Espejo de replica/schema.sql: workout_templates (una fila por
 * plantilla, folder como texto) y template_exercises (un ejercicio
 * por fila, con objetivos). Los objetivos son null cuando la
 * plantilla no los fija; la pantalla muestra solo el nombre.
 */

export interface TemplateExerciseInput {
  exercise_id: string;
  position: number;
  target_sets?: number;
  target_rep_min?: number;
  target_rep_max?: number;
  target_rir?: number;
  target_rest_s?: number;
  /** Mismo número = superserie. */
  superset?: number | null;
  notes?: string;
}

export interface TemplateExerciseRow {
  id?: string;
  template_id?: string;
  exercise_id: string;
  /** Nombre resuelto desde exercises; solo para mostrar. */
  exercise_name?: string;
  position: number;
  target_sets?: number | null;
  target_rep_min?: number | null;
  target_rep_max?: number | null;
  target_rir?: number | null;
  target_rest_s?: number | null;
  /** Mismo número = superserie. */
  superset?: number | null;
  notes?: string;
  /** Ilustración; la añade la API. */
  imageUrl?: string | null;
}

export interface TemplateRow {
  id?: string;
  user_id: string;
  folder: string;
  name: string;
}

export interface TemplateDetail extends TemplateRow {
  exercises: TemplateExerciseRow[];
}

export interface TemplateCreateInput {
  name: string;
  folder?: string;
  exercises: TemplateExerciseInput[];
}
