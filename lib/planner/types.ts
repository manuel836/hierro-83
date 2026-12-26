/**
 * Contrato del generador de rutinas. La evidencia de cada regla está en
 * docs/evidencia-rutinas.md.
 */
import type { MuscleGroup } from '../exercises/muscles';
import type { MainLift } from '../programs/types';

export type Goal = 'hypertrophy' | 'powerlifting';
/** Meses de entreno constante: menos de 6, 6–24, 24–60 y más de 60. */
export type Experience = 'new' | 'early' | 'intermediate' | 'advanced';
export type EquipmentSet = 'gym' | 'home-barbell' | 'dumbbells' | 'bodyweight';
export type Minutes = 30 | 45 | 60 | 75 | 90;
export type Recovery = 'good' | 'fair' | 'poor';
export type AgeRange = 'under-18' | '18-39' | '40-59' | '60-plus';
/** Series semanales por músculo que hace hoy; null = no lo sabe. */
export type CurrentVolume = 'none' | '1-4' | '5-10' | '11-18' | '19-plus' | null;
export type SoreArea = 'shoulder' | 'elbow' | 'wrist' | 'lower-back' | 'hip' | 'knee';
export type CompLift = Exclude<MainLift, 'ohp'>;
export type StickingPoint = 'bottom' | 'middle' | 'lockout' | null;

/** Cómo repartir la semana; auto = según los días. */
export type SplitPreference =
  | 'auto'
  | 'full-body'
  | 'upper-lower'
  | 'push-pull-legs'
  | 'body-part';
/** Metodologías de hipertrofia. */
export type HypertrophyMethod =
  | 'balanced'
  | 'high-volume'
  | 'low-volume-hard'
  | 'top-set-backoff';
/** Metodologías de powerlifting. */
export type PowerliftingMethod = 'undulating' | 'block' | 'linear' | 'rpe-top-set';
export type RepPreference = 'mixed' | 'low' | 'high';
export type ToolPreference = 'mixed' | 'free-weights' | 'machines';
export type EnergyPhase = 'surplus' | 'maintenance' | 'deficit';
export type OtherSport = 'none' | 'light' | 'hard';
/** Equipo que puede faltar en un gimnasio. */
export type Station =
  | 'rack'
  | 'bench'
  | 'cable'
  | 'lat-pulldown'
  | 'leg-press'
  | 'hack-squat'
  | 'leg-extension'
  | 'leg-curl'
  | 'calf-machine'
  | 'chest-machine'
  | 'shoulder-machine'
  | 'row-machine'
  | 'smith'
  | 'ez-bar'
  | 'pull-up-bar'
  | 'dip-bars'
  | 'preacher'
  | 'hip-machine';

/** Lo que la persona quiere entrenar un día. */
export interface DayFocus {
  /** 0 = lunes; siempre uno de sus días fijos. */
  day: number;
  /** Del más importante al menos. */
  groups: MuscleGroup[];
}

export interface PlannerAnswers {
  goal: Goal;
  experience: Experience;
  daysPerWeek: 2 | 3 | 4 | 5 | 6;
  minutes: Minutes;
  equipment: EquipmentSet;
  age: AgeRange;
  recovery: Recovery;
  currentVolume: CurrentVolume;
  /** Hasta 3 músculos con más volumen. Solo hipertrofia. */
  priorities: MuscleGroup[];
  /** Zonas con molestias: se evitan los ejercicios que más las cargan. */
  soreAreas: SoreArea[];
  /** Slugs que no quiere hacer. */
  excluded: string[];
  /** Slugs que no existen en su gimnasio; se tratan como excluidos. */
  unavailable: string[];
  /** Equipo que no hay en su gimnasio. */
  missingStations: Station[];
  /** Slugs que quiere conservar, si caben. */
  favorites: string[];
  /** Días de entreno, 0 = lunes. Su cantidad es daysPerWeek; vacío = sin fijar. */
  weekdays: number[];
  split: SplitPreference;
  /** Días que ella misma repartió; manda sobre `split` y los demás los elige la app. */
  dayFocus?: DayFocus[];
  /** auto = la app elige según el perfil. */
  method: 'auto' | HypertrophyMethod | PowerliftingMethod;
  reps: RepPreference;
  tools: ToolPreference;
  supersets: boolean;
  phase: EnergyPhase;
  otherSport: OtherSport;
  /** Ajuste manual tras ver la propuesta. */
  volumePreference: 'less' | 'normal' | 'more';
  /** Solo powerlifting. */
  powerlifting?: {
    /** 1RM estimado en kg. */
    maxes: Record<CompLift, number>;
    /** Levantamiento que más quiere subir. */
    focus: CompLift | null;
    stickingPoint: StickingPoint;
    /** Con sumo, el levantamiento usa el slug 'sumo-deadlift'. */
    deadliftStyle: 'conventional' | 'sumo';
    /** Fecha local de la competencia (AAAA-MM-DD), si hay. */
    meetDate: string | null;
  };
}

/** De dónde sale una decisión. */
export type EvidenceId =
  | 'saw-2016'
  | 'craven-2022'
  | 'dejong-2025'
  | 'pelland-2026'
  | 'remmert-2026'
  | 'acsm-2026'
  | 'robinson-2024'
  | 'lopez-2021'
  | 'singer-2024'
  | 'schoenfeld-2019'
  | 'kassiano-2022'
  | 'androulakis-2020'
  | 'androulakis-2021'
  | 'currier-2023'
  | 'travis-2020'
  | 'iversen-2021'
  | 'superset-2025'
  | 'split-2024'
  | 'volume-increase-2025'
  | 'coleman-2024'
  | 'deload-2026'
  | 'hickmott-2022'
  | 'halperin-2022'
  | 'smith-2017'
  | 'moesgaard-2022'
  | 'grgic-2022'
  | 'schumann-2022'
  | 'machines-2022';

export interface Evidence {
  id: EvidenceId;
  /** «Pelland et al., 2026». */
  cite: string;
  title: string;
  doi: string;
  /** A: metaanálisis, revisión sistemática o posicionamiento; B: ensayo aleatorizado; C: limitada. */
  level: 'A' | 'B' | 'C';
}

export interface Reason {
  title: string;
  /** Una o dos frases con las cifras de ESTE plan. */
  text: string;
  /** Vacío = criterio práctico, y así se muestra. */
  evidence: EvidenceId[];
}

export type VolumeTier =
  | 'below-minimum'
  | 'minimum'
  | 'higher'
  | 'intermediate'
  | 'lower'
  | 'lowest';

export interface MuscleVolume {
  group: MuscleGroup;
  /** Series fraccionales de una semana normal (0.5 las indirectas). */
  sets: number;
  tier: VolumeTier;
  priority: boolean;
}

export interface LiftVolume {
  lift: CompLift;
  /** Series pesadas semanales y sesiones en que aparece. */
  sets: number;
  sessions: number;
}

export interface PlanSummary {
  name: string;
  /** «Torso/pierna», «Cuerpo completo»… y la metodología elegida. */
  split: string;
  method: string;
  weeks: number;
  daysPerWeek: number;
  /** Duración estimada de la sesión más larga, en minutos. */
  longestSessionMin: number;
  muscles: MuscleVolume[];
  /** Solo powerlifting. */
  lifts: LiftVolume[];
  /** Lo principal de cada sesión, en su orden. Solo hipertrofia. */
  focus?: MuscleGroup[][];
  reasons: Reason[];
  /** Avisos que la persona debe leer antes de empezar. */
  warnings: string[];
}

// ------------------------------------------------- Revisiones periódicas

/** Al terminar un entreno: 3 toques, opcional (survey_post de la sesión). */
export interface SessionFeedback {
  effort: 'easy' | 'right' | 'hard';
  energy: Recovery;
  /** Molestia articular: zona e intensidad de 0 a 10. */
  pain: { area: SoreArea; level: number } | null;
}

/** Al cerrar cada semana del programa. */
export interface WeeklyAnswers {
  recovery: Recovery;
  sleep: Recovery;
  /** Ya no se pregunta: ninguna regla la usaba. Queda en revisiones viejas. */
  stress?: 'low' | 'medium' | 'high';
  motivation: 'low' | 'medium' | 'high';
  /** Músculos que llegaron todavía adoloridos a su siguiente sesión. */
  stillSore: MuscleGroup[];
  pain: { area: SoreArea; level: number }[];
  /** ¿Le alcanzó el tiempo? */
  timeOk: boolean;
  /** La misma en la rutina y la comida cuando se contestaron juntas (lib/weekly/store.ts). */
  pair?: string;
  /** Fecha local en que contestó: al contestar de nuevo, la de la fila no cambia. */
  on?: string;
}

/** Lo que la app ya sabe por las series registradas. */
export interface ExerciseTrend {
  slug: string;
  name: string;
  /** Sesiones comparables, de la más vieja a la más nueva. */
  sessions: Array<{
    /** 1RM estimado de la mejor serie; null si no se puede estimar. */
    estimatedMax: number | null;
    reps: number;
    /** RIR registrado menos RIR previsto, media; null sin datos. */
    rirGap: number | null;
    completedSets: number;
    plannedSets: number;
    /** Semana del programa. */
    week: number;
    /** Alguna serie con menos repeticiones que las previstas. */
    repsShort: boolean;
    /** Alguna serie con menos peso que el previsto. */
    lighter: boolean;
    /** Kilos que faltaron en la serie que más lejos quedó de su peso. */
    kgShort: number;
  }>;
}

export interface WeeklyData {
  /** Semana del programa que se revisa. */
  week: number;
  weeksTotal: number;
  doneDays: number;
  plannedDays: number;
  /** Semanas seguidas desde la última descarga. */
  weeksSinceDeload: number;
  trends: ExerciseTrend[];
  /** Respuestas de la semana anterior, si las hubo. */
  previous: WeeklyAnswers | null;
}

/** Cambio propuesto; nada se aplica sin que la persona lo acepte. */
export type Suggestion = {
  id: string;
  title: string;
  reason: Reason;
} & (
  | { kind: 'load'; slug: string; /** +2.5 = subir 2.5 %. */ percent: number }
  | { kind: 'max'; lift: MainLift; fromKg: number; toKg: number }
  | { kind: 'sets'; group: MuscleGroup; /** Series directas por semana. */ delta: number }
  | { kind: 'swap'; slug: string; toSlug: string; toName: string }
  | { kind: 'deload' }
  | { kind: 'days'; daysPerWeek: PlannerAnswers['daysPerWeek'] }
  | { kind: 'consult' }
  | { kind: 'keep' }
);
