/**
 * Lo que se puede empezar sin señal: el siguiente día del programa (o los de
 * la semana, si cada uno tiene el suyo) y las rutinas, con los mismos
 * ejercicios que copiaría el servidor.
 */
import type { DbClient } from '../db/client';
import {
  libraryIds,
  listPrograms,
  toSessionExercises,
  type ProgramDayView,
} from '../programs/store';
import type { Draft, Ready } from './contract';
import { describeExercises, listTemplateExerciseRows } from './exercises';
import { ApiError, coachNoteFor, previousFor } from './store';

/** Como copyTemplateExercises: un ejercicio repetido entra una vez. */
async function templateDrafts(client: DbClient, userId: string): Promise<Draft[]> {
  const { data, error } = await client
    .from('workout_templates')
    .select('id,name')
    .eq('user_id', userId)
    .order('name');
  // Sin rutinas no se contesta: el teléfono conserva lo que ya tenía.
  if (error) throw new ApiError(500, 'server_error');
  return Promise.all(
    ((data ?? []) as { id: string; name: string }[]).map(async (template) => {
      const plan = await listTemplateExerciseRows(client, template.id);
      const unique = [...new Map(plan.map((r) => [r.exercise_id, r])).values()]
        .sort((a, b) => a.position - b.position)
        .map((row) => ({ ...row, planned_sets: [] }));
      return {
        templateId: template.id,
        programDayId: null,
        title: template.name,
        exercises: await describeExercises(client, unique),
      };
    }),
  );
}

/** Lo que sigue del programa activo, si todavía no se empieza. */
async function dayDrafts(client: DbClient, userId: string): Promise<Draft[]> {
  const { active } = await listPrograms(client, userId);
  const days = active?.coming?.map(({ day }) => day) ?? [active?.nextDay];
  const drafts = await Promise.all(days.map((day) => (day ? dayDraft(client, day) : null)));
  return drafts.filter((draft) => draft !== null);
}

async function dayDraft(client: DbClient, day: ProgramDayView): Promise<Draft | null> {
  if (day.status !== 'pending') return null;
  const prescription = day.prescription.filter((e) => e.sets.length > 0);
  if (prescription.length === 0) return null;
  const ids = await libraryIds(client, [
    ...new Set(prescription.map((e) => e.slug)),
  ]);
  // El servidor tampoco dejaría empezarlo.
  if (prescription.some((e) => !ids.has(e.slug))) return null;
  const rows = toSessionExercises('', prescription, ids).map(
    ({ session_id: _, ...row }) => ({ ...row, superset: null }),
  );
  return {
    templateId: null,
    programDayId: day.id,
    title: day.title,
    exercises: await describeExercises(client, rows),
  };
}

export async function getReady(client: DbClient, userId: string): Promise<Ready> {
  const [days, templates, coachNote] = await Promise.all([
    // Si el programa falla, quedan las rutinas.
    dayDrafts(client, userId).catch(() => []),
    templateDrafts(client, userId),
    coachNoteFor(client, userId),
  ]);
  const drafts = [...days, ...templates];
  const exerciseIds = [
    ...new Set(drafts.flatMap((d) => d.exercises.map((e) => e.exercise_id))),
  ];
  // Sin el historial se puede entrenar igual.
  const { previous } = await previousFor(client, userId, null, exerciseIds).catch(
    () => ({ previous: {} }),
  );
  return { drafts, previous, coachNote };
}
