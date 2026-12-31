/** Lo que viaja entre las rutas del coach y sus pantallas. */
import type { CheckInAnswers, WeekState } from './week';

export interface Message {
  id: string;
  mine: boolean;
  body: string;
  /** ISO. */
  at: string;
}

/** GET /api/coach/clients */
export interface AthleteRow {
  clientId: string;
  name: string;
  email: string;
  /** 0 = lunes; null si no le pide check-in. */
  day: number | null;
  /** Cómo va el check-in que toca; null si no toca ninguno. */
  state: WeekState | null;
}

/** Promedios y cuentas de 7 días, hasta hoy. null: sin datos, que no es lo mismo que cero. */
export interface AthleteWeek {
  workouts: number;
  weightKg: number | null;
  /** Contra el promedio de los 7 días anteriores. */
  weightChangeKg: number | null;
  sleepHours: number | null;
  cardioMin: number | null;
  /** Días con comida anotada y sus promedios, sin hoy. null también si come por porciones. */
  foodDays: number;
  kcal: number | null;
  proteinG: number | null;
}

export interface LiftSet {
  kg: number;
  reps: number;
  /** Repeticiones que le quedaban; null si no lo anotó. */
  rir: number | null;
}

export interface AthleteSession {
  id: string;
  /** AAAA-MM-DD local. */
  date: string;
  name: string;
  sets: number;
  volumeKg: number;
  /** Lo que hizo, en su orden y sin calentamiento. */
  lifts: { name: string; sets: LiftSet[] }[];
  /** Este coach ya le dejó una revisión. */
  reviewed: boolean;
}

/** Lo que el coach vio en un entreno. */
export interface Review {
  id: string;
  sessionId: string;
  feedback: string;
  note: string;
  /** ISO. */
  at: string;
}

/** GET /api/coach/clients/[id] */
export interface Athlete {
  clientId: string;
  name: string;
  email: string;
  day: number | null;
  week: AthleteWeek;
  weeks: { due: string; state: WeekState; answers: CheckInAnswers | null }[];
  /** Las 10 últimas terminadas. */
  sessions: AthleteSession[];
  messages: Message[];
}

/** GET /api/coach/mine: lo que ve quien entrena. `coach` null: no tiene. */
export interface MyCoach {
  coach: { name: string; day: number | null } | null;
  /** El check-in que toca; `answers` si ya contestó. null: no toca. */
  checkIn: { due: string; answers: CheckInAnswers | null; energy: CheckInAnswers['energy'] | null } | null;
  /** Las 5 más nuevas, de nueva a vieja. */
  reviews: Review[];
  messages: Message[];
}
