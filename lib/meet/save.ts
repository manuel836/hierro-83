/** El resultado de una competencia, como un entreno terminado: cada intento válido es una serie de una. Puro. */
import { num } from '../format';
import type { ExerciseRow } from '../exercises/search';
import type { SessionDetail, SetRow } from '../sessions/store';
import type { PullStyle } from '../technique/types';
import { techniqueLift } from '../technique/lift';
import { contested, tally } from './day';
import { LIFT_NAME, type Lift, type Meet } from './types';

/** Así empiezan sus notas, y de ahí toma su nombre el historial (lib/history/store.ts). */
export const MEET_NOTE = 'Competencia';

export type MeetExercises = Partial<Record<Lift, { id: string; name: string }>>;

/** Los de la biblioteca que son esos levantamientos. */
export function meetExercises(
  library: Pick<ExerciseRow, 'id' | 'name' | 'user_id'>[],
  pull: PullStyle | null,
): MeetExercises {
  const found: MeetExercises = {};
  for (const { id, name, user_id } of library) {
    const known = user_id ? null : techniqueLift(name);
    if (!known || !id) continue;
    const wanted = known.lift !== 'deadlift' || (known.style ?? 'conventional') === (pull ?? 'conventional');
    if (wanted) found[known.lift] ??= { id, name };
  }
  return found;
}

/** «Competencia. Sentadilla: 162.5 válido, 172.5 nulo. Total: 487.5 kg.» */
export function meetNotes(meet: Meet): string {
  const lines = contested(meet).flatMap((lift) => {
    const { attempts } = meet.lifts[lift]!;
    if (!attempts.length) return [];
    return `${LIFT_NAME[lift]}: ${attempts.map(({ kg, good }) => `${num(kg)} ${good ? 'válido' : 'nulo'}`).join(', ')}.`;
  });
  const { totalKg } = tally(meet);
  return [`${MEET_NOTE}.`, ...lines, totalKg === null ? 'Sin total.' : `Total: ${num(totalKg)} kg.`].join(' ');
}

/** null: no hubo ningún intento válido, o falta saber qué ejercicio es alguno. */
export function toSession(meet: Meet, exercises: MeetExercises): SessionDetail | null {
  const done = contested(meet).filter((lift) => meet.lifts[lift]!.attempts.some(({ good }) => good));
  const times = contested(meet).flatMap((lift) => meet.lifts[lift]!.attempts.map(({ at }) => at)).sort();
  if (!done.length || done.some((lift) => !exercises[lift])) return null;
  const sets = done.flatMap((lift) =>
    meet.lifts[lift]!.attempts
      .filter(({ good }) => good)
      .map(
        ({ kg, at }, i): SetRow => ({
          // Del propio intento: guardar dos veces no lo repite.
          client_id: attemptId(meet.id, lift, i),
          session_id: meet.id,
          user_id: '',
          exercise_id: exercises[lift]!.id,
          set_index: i,
          side: 'both',
          weight_kg: kg,
          reps: 1,
          rir: null,
          is_warmup: false,
          set_type: 'normal',
          notes: '',
          created_at: at,
        }),
      ),
  );
  return {
    id: meet.id,
    client_id: meet.id,
    // Lo pone el servidor.
    user_id: '',
    template_id: null,
    program_day_id: null,
    started_at: times[0],
    ended_at: times[times.length - 1],
    status: 'completed',
    notes: meetNotes(meet),
    survey_pre: {},
    survey_post: {},
    sets,
    template: null,
    exercises: done.map((lift, position) => ({
      exercise_id: exercises[lift]!.id,
      exercise_name: exercises[lift]!.name,
      position,
      planned_sets: [],
    })),
    previous: {},
    lastSets: {},
  };
}

/** Un UUID que siempre sale igual para el mismo intento: el de la competencia con su final cambiado. */
function attemptId(meetId: string, lift: Lift, i: number): string {
  const place = ['squat', 'bench', 'deadlift'].indexOf(lift) * 3 + i + 1;
  return `${meetId.slice(0, -2)}${place.toString(16).padStart(2, '0')}`;
}
