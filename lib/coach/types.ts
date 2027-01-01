/** Lo que viaja entre las rutas del coach y sus pantallas. */
import type { PlannedDay, RoutineDay } from './routine';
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
  lifts: { name: string; /** Lo que tenía previsto, en renglones; [] si nada. */ asked: string[]; sets: LiftSet[] }[];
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

/** Un ejercicio que se le puede poner, con lo que ha hecho esa persona. */
export interface AthleteLift {
  /** Lo último, p. ej. «100 kg × 5, 5, 5»; null si no lo ha hecho. */
  last: { date: string; text: string } | null;
  /** Mejor máximo estimado de 120 días. */
  maxKg: number | null;
}

/** Las rutinas del coach, listas para usarse de base. */
export interface RoutineSource {
  id: string;
  name: string;
  exercises: {
    exerciseId: string;
    name: string;
    sets: number | null;
    repMin: number | null;
    repMax: number | null;
    rir: number | null;
    restS: number | null;
    notes: string;
  }[];
}

/** GET /api/coach/clients/[id]/routine */
export interface RoutineDesk {
  sources: RoutineSource[];
  /** Por id de ejercicio del coach. */
  lifts: Record<string, AthleteLift>;
  /** La que lleva y le mandó este coach; `days`, para corregirla: con los ids del coach. */
  current: {
    programId: string;
    name: string;
    weeks: number;
    doneDays: number;
    totalDays: number;
    /** Desde aquí se puede cambiar: la primera semana sin nada empezado. null si ya no falta ninguna. */
    fromWeek: number | null;
    days: RoutineDay[];
  } | null;
  /** La que mandó y todavía no contesta. */
  sent: { id: string; name: string; at: string; update: boolean } | null;
  /** Cómo acabó la última que mandó. */
  last: { name: string; status: 'accepted' | 'declined' | 'withdrawn' } | null;
}

/** POST /api/coach/clients/[id]/routine */
export interface RoutineSend {
  id: string;
  name: string;
  note: string;
  weeks: number;
  days: RoutineDay[];
  /** Un cambio a la que lleva. */
  update: { programId: string; fromWeek: number } | null;
}

/** Lo que quien entrena ve antes de decidir. */
export interface RoutineOffer {
  id: string;
  name: string;
  note: string;
  weeks: number;
  weekdays: number[];
  days: PlannedDay[];
  /** null: es una rutina nueva. */
  fromWeek: number | null;
  /** El programa que se archivaría al empezarla. */
  replaces: string | null;
}

/** GET /api/coach/mine: lo que ve quien entrena. `coach` null: no tiene. */
export interface MyCoach {
  coach: { name: string; day: number | null } | null;
  /** El check-in que toca; `answers` si ya contestó. null: no toca. */
  checkIn: { due: string; answers: CheckInAnswers | null; energy: CheckInAnswers['energy'] | null } | null;
  /** La rutina que le mandó y falta decidir. */
  routine: RoutineOffer | null;
  /** Las 5 más nuevas, de nueva a vieja. */
  reviews: Review[];
  messages: Message[];
}
