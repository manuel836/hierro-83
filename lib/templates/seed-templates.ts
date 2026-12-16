/**
 * Plantillas semilla — Hierro 83 (T2).
 *
 * Las 3 plantillas son EXACTAS a replica/seed.sql (nombres,
 * carpetas y objetivos). Los ejercicios se nombran, no se
 * inventan ids: el store los resuelve contra la biblioteca
 * de ejercicios (T1) por nombre. Los objetivos son un punto
 * de partida editable, NO el programa de Manuel: sus series
 * y repeticiones exactas viven en su plan de entreno y las
 * ajusta en la app.
 */

export interface SeedTemplateExercise {
  exerciseName: string;
  position: number;
  target_sets: number;
  target_rep_min: number;
  target_rep_max: number;
  target_rir: number;
  target_rest_s: number;
}

export interface SeedTemplate {
  folder: string;
  name: string;
  exercises: SeedTemplateExercise[];
}

export const SEED_TEMPLATES: SeedTemplate[] = [
  {
    folder: 'Powerlifting',
    name: 'Día A — Sentadilla',
    exercises: [
      {
        exerciseName: 'Sentadilla trasera con barra',
        position: 0,
        target_sets: 4,
        target_rep_min: 3,
        target_rep_max: 6,
        target_rir: 2,
        target_rest_s: 240,
      },
      {
        exerciseName: 'Prensa de pierna',
        position: 1,
        target_sets: 3,
        target_rep_min: 8,
        target_rep_max: 12,
        target_rir: 2,
        target_rest_s: 120,
      },
      {
        exerciseName: 'Hip thrust',
        position: 2,
        target_sets: 3,
        target_rep_min: 8,
        target_rep_max: 12,
        target_rir: 2,
        target_rest_s: 120,
      },
    ],
  },
  {
    folder: 'Powerlifting',
    name: 'Día B — Banca',
    exercises: [
      {
        exerciseName: 'Press de banca',
        position: 0,
        target_sets: 4,
        target_rep_min: 3,
        target_rep_max: 6,
        target_rir: 2,
        target_rest_s: 240,
      },
      {
        exerciseName: 'Press inclinado con barra',
        position: 1,
        target_sets: 3,
        target_rep_min: 8,
        target_rep_max: 12,
        target_rir: 2,
        target_rest_s: 120,
      },
      {
        exerciseName: 'Press militar con barra',
        position: 2,
        target_sets: 3,
        target_rep_min: 8,
        target_rep_max: 12,
        target_rir: 2,
        target_rest_s: 120,
      },
    ],
  },
  {
    folder: 'Powerlifting',
    name: 'Día C — Peso muerto',
    exercises: [
      {
        exerciseName: 'Peso muerto convencional',
        position: 0,
        target_sets: 4,
        target_rep_min: 3,
        target_rep_max: 6,
        target_rir: 2,
        target_rest_s: 240,
      },
      {
        exerciseName: 'Peso muerto rumano',
        position: 1,
        target_sets: 3,
        target_rep_min: 8,
        target_rep_max: 12,
        target_rir: 2,
        target_rest_s: 120,
      },
      {
        exerciseName: 'Remo con barra',
        position: 2,
        target_sets: 3,
        target_rep_min: 6,
        target_rep_max: 10,
        target_rir: 2,
        target_rest_s: 120,
      },
    ],
  },
];
