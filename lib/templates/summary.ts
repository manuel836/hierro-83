/**
 * Resumen en texto de una plantilla — Hierro 83 (T2, S12).
 *
 * Funciones puras, sin red: TemplateCard las usa para pintar
 * y los tests las verifican sin navegador. Una plantilla sin
 * ejercicios muestra "Sin ejercicios", nunca un error.
 */
import { supersetBlocks, supersetLabel } from './draft';
import type { TemplateDetail, TemplateExerciseRow } from './types';

/** "Sin ejercicios" | "1 ejercicio" | "N ejercicios". */
export function exerciseCountText(count: number): string {
  if (count === 0) return 'Sin ejercicios';
  if (count === 1) return '1 ejercicio';
  return `${count} ejercicios`;
}

/**
 * Una línea por ejercicio: nombre + objetivos cuando los tiene.
 * Ej.: "Sentadilla trasera con barra — 4 × 3–6 · RIR 2 · 240 s".
 * Sin objetivos, solo el nombre.
 */
export function formatTemplateExercise(
  exercise: TemplateExerciseRow,
): string {
  const name = exercise.exercise_name ?? exercise.exercise_id;
  const parts: string[] = [];
  if (
    exercise.target_sets != null &&
    exercise.target_rep_min != null &&
    exercise.target_rep_max != null
  ) {
    parts.push(
      `${exercise.target_sets} × ${exercise.target_rep_min}–${exercise.target_rep_max}`,
    );
  } else if (exercise.target_sets != null) {
    parts.push(`${exercise.target_sets} series`);
  }
  if (exercise.target_rir != null) parts.push(`RIR ${exercise.target_rir}`);
  if (exercise.target_rest_s != null) {
    parts.push(`${exercise.target_rest_s} s`);
  }
  return parts.length > 0 ? `${name} — ${parts.join(' · ')}` : name;
}

/** Resumen completo en texto: nombre, carpeta, nº y ejercicios. */
export function templateSummary(template: TemplateDetail): string {
  const lines: string[] = [template.name];
  lines.push(
    template.folder ? `Carpeta: ${template.folder}` : 'Sin carpeta',
  );
  lines.push(exerciseCountText(template.exercises.length));
  const sorted = [...template.exercises].sort(
    (a, b) => a.position - b.position,
  );
  let supersets = 0;
  for (const block of supersetBlocks(sorted)) {
    if (block.length > 1) lines.push(`${supersetLabel(supersets++)}:`);
    for (const exercise of block) {
      lines.push(formatTemplateExercise(exercise));
    }
  }
  return lines.join('\n');
}
