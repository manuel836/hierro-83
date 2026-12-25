/**
 * Lo que el teléfono y el servidor se mandan de un entreno. El teléfono guarda primero y sube
 * después (workbook.ts); el servidor deja el entreno como se le pide (sync.ts).
 */
import type { SessionFeedback } from '../planner/types';
import type { SessionExerciseRow } from './exercises';
import type { PreviousSet, SessionStatus, SetSide, SetType } from './store';

/** Una serie hecha o corregida en el teléfono. */
export interface SetUpload {
  clientId: string;
  exerciseId: string;
  setIndex: number;
  side: SetSide;
  weightKg: number;
  reps: number;
  rir: number | null;
  isWarmup: boolean;
  setType: SetType;
  notes: string;
  /** Sin carga: solo entonces pesa 0. */
  bodyweight: boolean;
  /** ISO, con el reloj del teléfono. */
  createdAt: string;
  updatedAt: string;
}

export type ExercisePlan = Pick<
  SessionExerciseRow,
  | 'exercise_id'
  | 'position'
  | 'superset'
  | 'target_sets'
  | 'target_rep_min'
  | 'target_rep_max'
  | 'target_rir'
  | 'target_rest_s'
  | 'notes'
  | 'planned_sets'
>;

/** POST /api/sessions/[id]/sync → { session: SessionDetail }. Repetirlo no cambia nada. */
export interface SessionUpload {
  /** Solo si se empezó sin señal y falta crearlo. */
  start: {
    templateId: string | null;
    programDayId: string | null;
    startedAt: string;
    exercises: ExercisePlan[];
    /** Las de una competencia dicen sus intentos (lib/meet/save.ts). */
    notes?: string;
  } | null;
  sets: SetUpload[];
  /** client_id de las series borradas. */
  removed: string[];
  status: { to: SessionStatus; at: string } | null;
  feedback: SessionFeedback | null;
}

/** Un entreno que se puede empezar sin señal. */
export interface Draft {
  templateId: string | null;
  programDayId: string | null;
  /** Nombre de la rutina o del día. */
  title: string;
  exercises: SessionExerciseRow[];
}

/** GET /api/sessions/ready → { ready: Ready } */
export interface Ready {
  drafts: Draft[];
  /** Por ejercicio, las series efectivas de la última vez. */
  previous: Record<string, PreviousSet[]>;
  coachNote: string | null;
}
