/** Opciones del cuestionario de la rutina a la medida. Solo textos. */
import { Building2, Dumbbell, House, PersonStanding, Trophy } from 'lucide-react';
import type { MuscleGroup } from '../../lib/exercises/muscles';
import type { SleepHours, StressLevel } from '../../lib/planner/draft';
import type { PlannerAnswers } from '../../lib/planner/types';
import type { Option } from './OptionList';

export const GOALS: Option<PlannerAnswers['goal']>[] = [
  {
    value: 'hypertrophy',
    label: 'Ganar músculo',
    hint: 'Hipertrofia: series por músculo, cerca del fallo',
    Icon: Dumbbell,
  },
  {
    value: 'powerlifting',
    label: 'Subir mis levantamientos',
    hint: 'Powerlifting: sentadilla, banca y peso muerto',
    Icon: Trophy,
  },
];
export const EXPERIENCE: Option<PlannerAnswers['experience']>[] = [
  { value: 'new', label: 'Menos de 6 meses', hint: 'O vuelvo después de mucho tiempo' },
  { value: 'early', label: 'De 6 meses a 2 años' },
  { value: 'intermediate', label: 'De 2 a 5 años' },
  { value: 'advanced', label: 'Más de 5 años' },
];
export const DEADLIFT_STYLES: Option<'conventional' | 'sumo'>[] = [
  { value: 'conventional', label: 'Convencional', hint: 'Manos por fuera de las piernas' },
  { value: 'sumo', label: 'Sumo', hint: 'Pies abiertos, manos por dentro' },
];
export const PRIORITIES: MuscleGroup[] = [
  'pecho',
  'espalda',
  'hombros',
  'bíceps',
  'tríceps',
  'glúteos',
  'cuádriceps',
  'isquiotibiales',
  'pantorrillas',
  'core',
];
export const VOLUMES: Option<string>[] = [
  { value: 'unknown', label: 'No sé' },
  { value: 'none', label: 'Ahora no entreno' },
  { value: '1-4', label: '1 a 4 series' },
  { value: '5-10', label: '5 a 10 series' },
  { value: '11-18', label: '11 a 18 series' },
  { value: '19-plus', label: '19 o más' },
];
export const PHASES: Option<PlannerAnswers['phase']>[] = [
  { value: 'surplus', label: 'Subiendo de peso', hint: 'Como un poco más de lo que gasto' },
  { value: 'maintenance', label: 'Manteniéndome' },
  { value: 'deficit', label: 'Bajando de peso', hint: 'Conservo el volumen, sin subirlo' },
];
export const DAYS: Option<PlannerAnswers['daysPerWeek']>[] = ([2, 3, 4, 5, 6] as const).map(
  (value) => ({ value, label: `${value} días` }),
);
export const WEEKDAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
export const MINUTES: Option<PlannerAnswers['minutes']>[] = ([30, 45, 60, 75, 90] as const).map(
  (value) => ({ value, label: value === 90 ? '90 min o más' : `${value} min` }),
);
export const EQUIPMENT: Option<PlannerAnswers['equipment']>[] = [
  { value: 'gym', label: 'En un gimnasio', hint: 'Barras, máquinas y poleas', Icon: Building2 },
  { value: 'home-barbell', label: 'En casa, con barra', hint: 'Barra, rack y banco', Icon: House },
  { value: 'dumbbells', label: 'Solo mancuernas', hint: 'Con un banco', Icon: Dumbbell },
  { value: 'bodyweight', label: 'Con mi peso', hint: 'Y una barra de dominadas', Icon: PersonStanding },
];
export const TOOLS: Option<PlannerAnswers['tools']>[] = [
  { value: 'mixed', label: 'Un poco de todo' },
  { value: 'free-weights', label: 'Más peso libre', hint: 'Barras y mancuernas' },
  { value: 'machines', label: 'Más máquinas y poleas' },
];
export const METHOD_IDS = {
  hypertrophy: ['balanced', 'high-volume', 'low-volume-hard', 'top-set-backoff'],
  powerlifting: ['undulating', 'block', 'linear', 'rpe-top-set'],
} as const;
export const SPLIT_IDS = ['full-body', 'upper-lower', 'push-pull-legs', 'body-part'] as const;
export const REPS: Option<PlannerAnswers['reps']>[] = [
  { value: 'mixed', label: 'Mezcladas', hint: 'Pesadas primero, ligeras al final' },
  { value: 'low', label: 'Pesadas', hint: 'De 5 a 8 repeticiones' },
  { value: 'high', label: 'Largas', hint: 'De 10 a 20, más ligeras para las articulaciones' },
];
export const SUPERSETS: Option<'yes' | 'no'>[] = [
  { value: 'yes', label: 'Sí, cuando ahorren tiempo' },
  { value: 'no', label: 'No, prefiero descansar' },
];
export const SLEEP: Option<SleepHours>[] = [
  { value: '7-plus', label: '7 horas o más' },
  { value: '6-7', label: 'Entre 6 y 7' },
  { value: 'less-6', label: 'Menos de 6' },
];
export const STRESS: Option<StressLevel>[] = [
  { value: 'low', label: 'Tranquilos' },
  { value: 'medium', label: 'Normales' },
  { value: 'high', label: 'Pesados', hint: 'Mucho estrés o trabajo físico' },
];
export const SPORT: Option<PlannerAnswers['otherSport']>[] = [
  { value: 'none', label: 'No' },
  { value: 'light', label: 'Poco', hint: 'Camino o hago cardio suave' },
  { value: 'hard', label: 'Bastante', hint: 'Corro, juego o entreno duro 2 veces o más' },
];
export const AGES: Option<PlannerAnswers['age']>[] = [
  { value: 'under-18', label: 'Menos de 18' },
  { value: '18-39', label: '18 a 39' },
  { value: '40-59', label: '40 a 59' },
  { value: '60-plus', label: '60 o más' },
];
