/**
 * Selección de ejercicios del generador de rutinas. Los músculos directos e
 * indirectos son los grupos de la biblioteca, para contar igual que las
 * estadísticas.
 */
import type { MuscleGroup } from '../exercises/muscles';
import { MAIN_LIFTS, type MainLift } from '../programs/types';
import type {
  EquipmentSet,
  PlannerAnswers,
  SoreArea,
  Station,
  ToolPreference,
} from './types';

export type Pattern =
  | 'h-press'
  | 'incline-press'
  | 'fly'
  | 'v-pull'
  | 'h-row'
  | 'v-press'
  | 'lateral-raise'
  | 'rear-delt'
  | 'curl'
  | 'tricep-extension'
  | 'squat'
  | 'lunge'
  | 'leg-extension'
  | 'hinge'
  | 'leg-curl'
  | 'hip-thrust'
  | 'abduction'
  | 'adduction'
  | 'calf'
  | 'core'
  | 'back-extension'
  | 'wrist';

/** Con qué se carga. */
export type Gear = 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'body';

export type Level = 'beginner' | 'intermediate' | 'advanced';

export interface PoolExercise {
  slug: string;
  name: string;
  pattern: Pattern;
  gear: Gear;
  direct: MuscleGroup[];
  indirect: MuscleGroup[];
  equipment: EquipmentSet[];
  compound: boolean;
  /** Zonas que más carga. */
  loads: SoreArea[];
  level: Level;
  unilateral?: boolean;
  /** Equipo del gimnasio que necesita. */
  station?: Station[];
}

/** Equipo que puede faltar, y con qué tipo de entreno tiene sentido preguntar. */
export const STATIONS: { value: Station; label: string; equipment: EquipmentSet[] }[] = (
  [
    ['rack', 'Rack o jaula de sentadilla', ['gym', 'home-barbell']],
    ['bench', 'Banco', ['gym', 'home-barbell', 'dumbbells']],
    ['cable', 'Poleas', ['gym']],
    ['lat-pulldown', 'Máquina de jalón', ['gym']],
    ['leg-press', 'Prensa de pierna', ['gym']],
    ['hack-squat', 'Máquina hack', ['gym']],
    ['leg-extension', 'Extensión de piernas', ['gym']],
    ['leg-curl', 'Curl femoral', ['gym']],
    ['calf-machine', 'Máquina de pantorrilla', ['gym']],
    ['chest-machine', 'Máquinas de pecho (press y aperturas)', ['gym']],
    ['shoulder-machine', 'Máquinas de hombro', ['gym']],
    ['row-machine', 'Máquina de remo', ['gym']],
    ['smith', 'Multipower (Smith)', ['gym']],
    ['ez-bar', 'Barra Z', ['gym']],
    ['pull-up-bar', 'Barra de dominadas', ['gym', 'bodyweight']],
    ['dip-bars', 'Paralelas', ['gym']],
    ['preacher', 'Banco o máquina Scott', ['gym']],
    ['hip-machine', 'Máquina de abductores y aductores', ['gym']],
  ] satisfies [Station, string, EquipmentSet[]][]
).map(([value, label, equipment]) => ({ value, label, equipment }));

export const stationsFor = (equipment: EquipmentSet) =>
  STATIONS.filter((s) => s.equipment.includes(equipment));

const NEEDS: Partial<Record<Station, string>> = {
  rack: 'bench-press paused-bench-press spoto-press close-grip-bench-press incline-bench-press squat pause-squat front-squat barbell-box-squat barbell-reverse-lunge barbell-calf-raise seated-barbell-overhead-press',
  bench: 'bench-press paused-bench-press spoto-press close-grip-bench-press incline-bench-press db-bench-press incline-db-press db-fly incline-db-curl seated-db-press seated-barbell-overhead-press chest-supported-db-row single-arm-db-row bench-dips single-leg-hip-thrust hip-thrust dumbbell-hip-thrust smith-machine-hip-thrust smith-machine-incline-bench-press bulgarian-split-squat barbell-box-squat',
  cable: 'cable-fly cable-lateral-raise cable-curl tricep-pushdown v-bar-tricep-pushdown face-pull cable-crunch seated-cable-row',
  'lat-pulldown': 'lat-pulldown v-bar-lat-pulldown',
  'leg-press': 'leg-press',
  'hack-squat': 'hack-squat',
  'leg-extension': 'leg-extension',
  'leg-curl': 'leg-curl seated-leg-curl',
  'calf-machine': 'standing-calf-raise seated-calf-raise',
  'chest-machine': 'chest-press-machine machine-chest-fly machine-reverse-fly',
  'shoulder-machine': 'machine-shoulder-press plate-loaded-lateral-raise',
  'row-machine': 'chest-supported-machine-row',
  smith: 'smith-machine-incline-bench-press smith-machine-squat smith-machine-rdl smith-machine-hip-thrust',
  'ez-bar': 'ez-bar-curl',
  'pull-up-bar': 'pull-up chin-ups negative-pull-ups assisted-pull-ups inverted-row',
  'dip-bars': 'dips',
  preacher: 'machine-preacher-curl',
  'hip-machine': 'hip-abduction hip-adduction',
};

function stationsOf(slug: string): Station[] {
  return (Object.keys(NEEDS) as Station[]).filter((s) => NEEDS[s]!.split(' ').includes(slug));
}

// G gimnasio, H barra en casa (rack y banco), D mancuernas (con banco),
// B peso corporal (con barra de dominadas).
const SETS: Record<string, EquipmentSet> = {
  G: 'gym',
  H: 'home-barbell',
  D: 'dumbbells',
  B: 'bodyweight',
};

function ex(
  slug: string,
  name: string,
  pattern: Pattern,
  gear: Gear,
  direct: MuscleGroup[],
  indirect: MuscleGroup[],
  equipment: string,
  compound: boolean,
  loads: SoreArea[],
  level: Level,
  unilateral = false,
): PoolExercise {
  return {
    slug,
    name,
    pattern,
    gear,
    direct,
    indirect,
    equipment: [...equipment].map((key) => SETS[key]),
    compound,
    loads,
    level,
    ...(unilateral ? { unilateral } : {}),
    ...(stationsOf(slug).length ? { station: stationsOf(slug) } : {}),
  };
}

export const POOL: PoolExercise[] = [
  ex('bench-press', 'Press de banca', 'h-press', 'barbell', ['pecho'], ['hombros', 'tríceps'], 'GH', true, ['shoulder', 'elbow', 'wrist'], 'intermediate'),
  ex('paused-bench-press', 'Press de banca con pausa', 'h-press', 'barbell', ['pecho'], ['hombros', 'tríceps'], 'GH', true, ['shoulder', 'elbow', 'wrist'], 'advanced'),
  ex('spoto-press', 'Press Spoto', 'h-press', 'barbell', ['pecho'], ['hombros', 'tríceps'], 'GH', true, ['shoulder', 'elbow'], 'intermediate'),
  ex('dips', 'Fondos para pecho', 'h-press', 'body', ['pecho', 'tríceps'], ['hombros'], 'G', true, ['shoulder', 'elbow'], 'intermediate'),
  ex('close-grip-bench-press', 'Press de banca con agarre cerrado', 'h-press', 'barbell', ['tríceps'], ['hombros', 'pecho'], 'GH', true, ['elbow', 'wrist'], 'intermediate'),
  ex('floor-press', 'Press en suelo', 'h-press', 'barbell', ['pecho'], ['hombros', 'tríceps'], 'GH', true, ['elbow', 'wrist'], 'intermediate'),
  ex('chest-press-machine', 'Press de pecho en máquina', 'h-press', 'machine', ['pecho'], ['hombros', 'tríceps'], 'G', true, ['shoulder', 'elbow'], 'beginner'),
  ex('db-bench-press', 'Press de banca con mancuernas', 'h-press', 'dumbbell', ['pecho'], ['hombros', 'tríceps'], 'GD', true, ['shoulder', 'elbow'], 'intermediate'),
  ex('dumbbell-floor-press', 'Press de suelo con mancuernas', 'h-press', 'dumbbell', ['pecho'], ['hombros', 'tríceps'], 'GD', true, ['elbow'], 'intermediate'),
  ex('push-up', 'Push-up', 'h-press', 'body', ['pecho', 'tríceps'], ['hombros'], 'GHDB', true, ['shoulder', 'wrist'], 'beginner'),
  ex('incline-push-ups', 'Push-up inclinado', 'h-press', 'body', ['pecho'], ['hombros', 'tríceps'], 'GHDB', true, ['wrist'], 'beginner'),
  ex('diamond-push-ups', 'Flexiones en diamante', 'h-press', 'body', ['pecho', 'tríceps'], ['hombros', 'pecho'], 'GHDB', true, ['elbow', 'wrist'], 'intermediate'),
  ex('incline-bench-press', 'Press inclinado con barra', 'incline-press', 'barbell', ['pecho'], ['hombros', 'tríceps'], 'GH', true, ['shoulder', 'elbow', 'wrist'], 'intermediate'),
  ex('incline-db-press', 'Press con mancuernas en banco inclinado', 'incline-press', 'dumbbell', ['pecho'], ['hombros', 'tríceps'], 'GD', true, ['shoulder', 'elbow'], 'intermediate'),
  ex('smith-machine-incline-bench-press', 'Press inclinado en máquina Smith', 'incline-press', 'machine', ['hombros', 'pecho'], ['tríceps'], 'G', true, ['shoulder', 'elbow'], 'beginner'),
  ex('decline-push-up', 'Flexión declinada', 'incline-press', 'body', ['pecho'], ['hombros', 'tríceps'], 'GHDB', true, ['shoulder', 'wrist'], 'intermediate'),
  ex('machine-chest-fly', 'Aperturas en máquina', 'fly', 'machine', ['pecho'], ['hombros', 'pecho'], 'G', false, ['shoulder'], 'beginner'),
  ex('cable-fly', 'Aperturas con cable', 'fly', 'cable', ['pecho'], ['hombros'], 'G', false, ['shoulder'], 'intermediate'),
  ex('db-fly', 'Aperturas con mancuernas', 'fly', 'dumbbell', ['pecho'], ['hombros'], 'GD', false, ['shoulder'], 'beginner'),
  ex('lat-pulldown', 'Jalón al pecho', 'v-pull', 'cable', ['espalda'], ['bíceps', 'hombros', 'espalda'], 'G', true, ['shoulder'], 'beginner'),
  ex('v-bar-lat-pulldown', 'Jalón al pecho con barra en V', 'v-pull', 'cable', ['espalda'], ['bíceps', 'espalda'], 'G', true, ['shoulder'], 'beginner'),
  ex('assisted-pull-ups', 'Dominadas asistidas', 'v-pull', 'machine', ['espalda'], ['bíceps', 'antebrazo', 'hombros', 'espalda'], 'G', true, ['shoulder', 'elbow'], 'beginner'),
  ex('pull-up', 'Dominadas', 'v-pull', 'body', ['espalda'], ['bíceps', 'hombros', 'espalda'], 'GB', true, ['shoulder', 'elbow'], 'intermediate'),
  ex('chin-ups', 'Dominadas en supinación', 'v-pull', 'body', ['bíceps', 'espalda'], ['espalda'], 'GB', true, ['shoulder', 'elbow'], 'intermediate'),
  ex('negative-pull-ups', 'Dominadas negativas', 'v-pull', 'body', ['espalda'], ['bíceps', 'antebrazo', 'hombros', 'espalda'], 'GB', true, ['shoulder', 'elbow'], 'beginner'),
  ex('barbell-row', 'Remo con barra', 'h-row', 'barbell', ['espalda'], ['bíceps', 'hombros'], 'GH', true, ['lower-back'], 'intermediate'),
  ex('pendlay-row', 'Remo Pendlay', 'h-row', 'barbell', ['espalda'], ['bíceps', 'lumbar', 'hombros'], 'GH', true, ['lower-back'], 'intermediate'),
  ex('seated-cable-row', 'Remo sentado en polea', 'h-row', 'cable', ['espalda'], ['bíceps', 'lumbar', 'hombros'], 'G', true, ['lower-back'], 'intermediate'),
  ex('chest-supported-machine-row', 'Remo en máquina con apoyo en el pecho', 'h-row', 'machine', ['espalda'], ['bíceps', 'hombros', 'espalda'], 'G', true, ['elbow'], 'beginner'),
  ex('chest-supported-db-row', 'Remo con mancuernas con apoyo en el pecho', 'h-row', 'dumbbell', ['espalda'], ['bíceps', 'hombros'], 'GD', true, ['elbow'], 'intermediate'),
  ex('single-arm-db-row', 'Remo con mancuerna a un brazo', 'h-row', 'dumbbell', ['espalda'], ['bíceps', 'hombros'], 'GD', true, ['lower-back'], 'intermediate', true),
  ex('inverted-row', 'Remo invertido', 'h-row', 'body', ['espalda'], ['bíceps', 'hombros', 'core'], 'GB', true, ['elbow'], 'intermediate'),
  ex('machine-shoulder-press', 'Press de hombros en máquina', 'v-press', 'machine', ['hombros'], ['espalda', 'tríceps'], 'G', true, ['shoulder'], 'beginner'),
  ex('seated-db-press', 'Press de hombro con mancuernas sentado', 'v-press', 'dumbbell', ['hombros'], ['espalda', 'tríceps'], 'GD', true, ['shoulder'], 'intermediate'),
  ex('seated-barbell-overhead-press', 'Press de barra sobre la cabeza sentado', 'v-press', 'barbell', ['hombros'], ['hombros', 'espalda', 'tríceps'], 'GH', true, ['shoulder', 'lower-back', 'wrist'], 'intermediate'),
  ex('pike-push-ups', 'Flexiones en pica', 'v-press', 'body', ['hombros'], ['espalda', 'tríceps'], 'GHDB', true, ['shoulder', 'wrist'], 'intermediate'),
  ex('lateral-raise', 'Elevaciones laterales', 'lateral-raise', 'dumbbell', ['hombros'], ['hombros'], 'GD', false, ['shoulder'], 'beginner'),
  ex('cable-lateral-raise', 'Elevación lateral en polea', 'lateral-raise', 'cable', ['hombros'], ['hombros', 'espalda'], 'G', false, ['shoulder'], 'intermediate'),
  ex('plate-loaded-lateral-raise', 'Elevación lateral en máquina de discos', 'lateral-raise', 'machine', ['hombros'], ['hombros', 'espalda'], 'G', false, ['shoulder'], 'beginner'),
  ex('bodyweight-lateral-raise', 'Elevación lateral con peso corporal', 'lateral-raise', 'body', ['hombros'], ['hombros', 'espalda'], 'GHDB', false, ['shoulder'], 'beginner'),
  ex('rear-delt-fly', 'Apertura de deltoides posterior', 'rear-delt', 'dumbbell', ['hombros', 'espalda'], ['espalda'], 'GD', false, [], 'beginner'),
  ex('machine-reverse-fly', 'Apertura inversa en máquina', 'rear-delt', 'machine', ['hombros'], ['espalda'], 'G', false, [], 'beginner'),
  ex('face-pull', 'Face pull en polea', 'rear-delt', 'cable', ['hombros', 'espalda'], ['espalda'], 'G', false, [], 'beginner'),
  ex('barbell-curl', 'Curl con barra', 'curl', 'barbell', ['bíceps'], ['bíceps', 'antebrazo'], 'GH', false, ['elbow', 'wrist'], 'beginner'),
  ex('ez-bar-curl', 'Curl con barra Z', 'curl', 'barbell', ['bíceps'], ['bíceps', 'antebrazo'], 'G', false, ['elbow'], 'beginner'),
  ex('bicep-curl', 'Curl de bíceps con mancuernas', 'curl', 'dumbbell', ['bíceps'], ['bíceps', 'antebrazo'], 'GD', false, ['elbow'], 'beginner'),
  ex('incline-db-curl', 'Curl con mancuernas en banco inclinado', 'curl', 'dumbbell', ['bíceps'], ['bíceps'], 'GD', false, ['shoulder', 'elbow'], 'intermediate'),
  ex('cable-curl', 'Curl con cable', 'curl', 'cable', ['bíceps'], ['bíceps'], 'G', false, ['elbow'], 'beginner'),
  ex('machine-preacher-curl', 'Curl en máquina de predicador', 'curl', 'machine', ['bíceps'], ['bíceps'], 'G', false, ['elbow'], 'beginner'),
  ex('machine-bicep-curl', 'Curl de bíceps en máquina', 'curl', 'machine', ['bíceps'], ['bíceps'], 'G', false, ['elbow'], 'beginner'),
  ex('hammer-curl', 'Curl de martillo con mancuernas', 'curl', 'dumbbell', ['bíceps'], ['antebrazo'], 'GD', false, ['elbow'], 'beginner'),
  ex('tricep-pushdown', 'Jalón de tríceps en cable', 'tricep-extension', 'cable', ['tríceps'], [], 'G', false, ['elbow'], 'beginner'),
  ex('v-bar-tricep-pushdown', 'Extensión de tríceps en polea', 'tricep-extension', 'cable', ['tríceps'], [], 'G', false, ['elbow'], 'beginner'),
  ex('overhead-tricep-extension', 'Extensión de tríceps por encima de la cabeza', 'tricep-extension', 'dumbbell', ['tríceps'], [], 'GD', false, ['shoulder', 'elbow'], 'beginner'),
  ex('dumbbell-tricep-extension', 'Extensión de tríceps con mancuerna', 'tricep-extension', 'dumbbell', ['tríceps'], [], 'GD', false, ['elbow'], 'beginner'),
  ex('machine-triceps-extension', 'Extensión de tríceps en máquina', 'tricep-extension', 'machine', ['tríceps'], [], 'G', false, ['elbow'], 'beginner'),
  ex('barbell-overhead-extension', 'Extensión de barra por encima de la cabeza', 'tricep-extension', 'barbell', ['tríceps'], [], 'GH', false, ['shoulder', 'elbow'], 'intermediate'),
  ex('bench-dips', 'Fondos en banco', 'tricep-extension', 'body', ['tríceps'], ['hombros', 'pecho'], 'GHDB', false, ['shoulder', 'elbow', 'wrist'], 'intermediate'),
  ex('squat', 'Sentadilla trasera con barra', 'squat', 'barbell', ['glúteos', 'cuádriceps'], ['lumbar', 'isquiotibiales'], 'GH', true, ['lower-back', 'hip', 'knee'], 'intermediate'),
  ex('pause-squat', 'Sentadilla con pausa', 'squat', 'barbell', ['glúteos', 'cuádriceps'], ['lumbar', 'glúteos', 'isquiotibiales'], 'GH', true, ['lower-back', 'hip', 'knee'], 'intermediate'),
  ex('front-squat', 'Sentadilla frontal', 'squat', 'barbell', ['glúteos', 'cuádriceps'], ['lumbar', 'isquiotibiales'], 'GH', true, ['knee', 'wrist'], 'intermediate'),
  ex('barbell-box-squat', 'Sentadilla en caja con barra', 'squat', 'barbell', ['glúteos', 'cuádriceps'], ['aductores', 'lumbar', 'isquiotibiales'], 'GH', true, ['lower-back', 'hip'], 'intermediate'),
  ex('hack-squat', 'Hack squat', 'squat', 'machine', ['glúteos', 'cuádriceps'], ['pantorrillas', 'isquiotibiales'], 'G', true, ['knee'], 'intermediate'),
  ex('leg-press', 'Prensa de pierna', 'squat', 'machine', ['glúteos', 'cuádriceps'], ['isquiotibiales'], 'G', true, ['knee'], 'beginner'),
  ex('smith-machine-squat', 'Sentadilla en máquina Smith', 'squat', 'machine', ['glúteos', 'cuádriceps'], ['lumbar', 'glúteos', 'isquiotibiales'], 'G', true, ['lower-back', 'knee'], 'beginner'),
  ex('db-goblet-squat', 'Sentadilla goblet con mancuerna', 'squat', 'dumbbell', ['glúteos', 'cuádriceps'], ['aductores', 'isquiotibiales', 'core'], 'GD', true, ['knee'], 'beginner'),
  ex('bodyweight-squat', 'Sentadilla con peso corporal', 'squat', 'body', ['glúteos', 'cuádriceps'], ['lumbar', 'glúteos', 'isquiotibiales'], 'GHDB', true, ['knee'], 'beginner'),
  ex('bulgarian-split-squat', 'Sentadilla búlgara', 'lunge', 'dumbbell', ['glúteos', 'cuádriceps'], ['isquiotibiales'], 'GD', true, ['knee', 'hip'], 'intermediate', true),
  ex('reverse-lunge', 'Zancada inversa', 'lunge', 'dumbbell', ['glúteos', 'cuádriceps'], ['isquiotibiales'], 'GD', true, ['knee'], 'intermediate', true),
  ex('barbell-reverse-lunge', 'Zancada inversa con barra', 'lunge', 'barbell', ['glúteos', 'cuádriceps'], ['lumbar', 'glúteos', 'isquiotibiales'], 'GH', true, ['knee', 'lower-back'], 'intermediate', true),
  ex('split-squat', 'Sentadilla en tijera', 'lunge', 'body', ['glúteos', 'cuádriceps'], ['glúteos', 'isquiotibiales'], 'GHDB', true, ['knee'], 'intermediate', true),
  ex('bodyweight-reverse-lunge', 'Zancada inversa con peso corporal', 'lunge', 'body', ['glúteos', 'cuádriceps'], ['isquiotibiales'], 'GHDB', true, ['knee'], 'beginner', true),
  ex('leg-extension', 'Extensión de piernas', 'leg-extension', 'machine', ['cuádriceps'], [], 'G', false, ['knee'], 'beginner'),
  ex('reverse-nordic-curl', 'Nordic curl inverso', 'leg-extension', 'body', ['cuádriceps'], ['cuádriceps', 'core'], 'GHDB', false, ['knee'], 'intermediate'),
  ex('deadlift', 'Peso muerto convencional', 'hinge', 'barbell', ['lumbar', 'glúteos', 'isquiotibiales'], ['cuádriceps', 'espalda'], 'GH', true, ['lower-back', 'hip'], 'intermediate'),
  ex('deficit-deadlift', 'Peso muerto en déficit', 'hinge', 'barbell', ['lumbar', 'glúteos', 'isquiotibiales'], ['espalda', 'cuádriceps'], 'GH', true, ['lower-back', 'hip', 'knee'], 'advanced'),
  ex('pause-deadlift', 'Peso muerto con pausa', 'hinge', 'barbell', ['lumbar', 'glúteos', 'isquiotibiales'], ['cuádriceps', 'espalda'], 'GH', true, ['lower-back', 'hip'], 'advanced'),
  ex('sumo-deadlift', 'Peso muerto sumo', 'hinge', 'barbell', ['glúteos', 'cuádriceps'], ['lumbar', 'isquiotibiales'], 'GH', true, ['hip', 'knee'], 'intermediate'),
  ex('hex-bar-deadlift', 'Peso muerto con barra hexagonal', 'hinge', 'barbell', ['lumbar', 'glúteos', 'cuádriceps'], ['antebrazo', 'isquiotibiales', 'espalda'], 'G', true, ['hip', 'knee'], 'intermediate'),
  ex('romanian-deadlift', 'Peso muerto rumano', 'hinge', 'barbell', ['glúteos', 'isquiotibiales'], ['lumbar'], 'GH', true, ['lower-back', 'hip'], 'intermediate'),
  ex('dumbbell-romanian-deadlift', 'Peso muerto rumano con mancuernas', 'hinge', 'dumbbell', ['glúteos', 'isquiotibiales'], ['lumbar', 'antebrazo'], 'GD', true, ['lower-back', 'hip'], 'intermediate'),
  ex('single-leg-romanian-deadlift', 'Peso muerto rumano a una pierna', 'hinge', 'dumbbell', ['glúteos', 'isquiotibiales'], ['lumbar', 'glúteos'], 'GD', true, ['hip'], 'intermediate', true),
  ex('smith-machine-rdl', 'Peso muerto rumano en máquina Smith', 'hinge', 'machine', ['isquiotibiales'], ['lumbar', 'glúteos', 'espalda'], 'G', true, ['lower-back'], 'beginner'),
  ex('bodyweight-good-morning', 'Buenos días con peso corporal', 'hinge', 'body', ['lumbar', 'isquiotibiales'], ['glúteos'], 'GHDB', true, ['lower-back'], 'beginner'),
  ex('leg-curl', 'Curl de piernas tumbado', 'leg-curl', 'machine', ['isquiotibiales'], ['pantorrillas'], 'G', false, ['knee'], 'beginner'),
  ex('seated-leg-curl', 'Curl de piernas sentado', 'leg-curl', 'machine', ['isquiotibiales'], ['pantorrillas'], 'G', false, ['knee'], 'beginner'),
  ex('hip-thrust', 'Hip thrust', 'hip-thrust', 'barbell', ['glúteos'], ['isquiotibiales'], 'GH', true, ['hip'], 'intermediate'),
  ex('smith-machine-hip-thrust', 'Hip thrust en máquina Smith', 'hip-thrust', 'machine', ['glúteos'], ['isquiotibiales'], 'G', true, ['hip'], 'beginner'),
  ex('dumbbell-hip-thrust', 'Empuje de cadera con mancuerna', 'hip-thrust', 'dumbbell', ['glúteos'], ['isquiotibiales', 'cuádriceps'], 'GD', true, ['hip'], 'beginner'),
  ex('single-leg-hip-thrust', 'Empuje de cadera a una pierna', 'hip-thrust', 'body', ['glúteos'], ['glúteos', 'isquiotibiales', 'cuádriceps'], 'GHDB', true, ['hip'], 'intermediate', true),
  ex('glute-bridge', 'Puente de glúteos', 'hip-thrust', 'body', ['glúteos'], ['isquiotibiales'], 'GHDB', false, [], 'beginner'),
  ex('hip-abduction', 'Abducción de cadera en máquina', 'abduction', 'machine', ['glúteos'], ['glúteos'], 'G', false, ['hip'], 'beginner'),
  ex('side-lying-hip-abduction', 'Abducción de cadera acostado de lado', 'abduction', 'body', ['glúteos'], [], 'GHDB', false, ['hip'], 'beginner', true),
  ex('hip-adduction', 'Aducción de cadera', 'adduction', 'machine', ['aductores'], [], 'G', false, ['hip'], 'intermediate'),
  ex('side-lying-hip-adduction', 'Aducción de cadera acostado de lado', 'adduction', 'body', ['aductores'], [], 'GHDB', false, ['hip'], 'intermediate', true),
  ex('standing-calf-raise', 'Elevación de talones de pie', 'calf', 'machine', ['pantorrillas'], ['pantorrillas'], 'G', false, [], 'beginner'),
  ex('seated-calf-raise', 'Elevación de talones sentado', 'calf', 'machine', ['pantorrillas'], ['pantorrillas'], 'G', false, [], 'beginner'),
  ex('barbell-calf-raise', 'Elevación de talones con barra', 'calf', 'barbell', ['pantorrillas'], ['pantorrillas'], 'GH', false, ['lower-back'], 'intermediate'),
  ex('dumbbell-calf-raise', 'Elevación de talones con mancuernas', 'calf', 'dumbbell', ['pantorrillas'], ['antebrazo'], 'GD', false, [], 'intermediate'),
  ex('single-leg-calf-raise', 'Elevación de pantorrilla a una pierna', 'calf', 'body', ['pantorrillas'], ['pantorrillas'], 'GHDB', false, [], 'beginner', true),
  ex('bodyweight-calf-raise', 'Elevación de talones con peso corporal', 'calf', 'body', ['pantorrillas'], ['pantorrillas'], 'GHDB', false, [], 'beginner'),
  ex('cable-crunch', 'Crunch con cable', 'core', 'cable', ['core'], ['core'], 'G', false, ['lower-back'], 'intermediate'),
  ex('machine-seated-crunch', 'Abdominales en máquina sentado', 'core', 'machine', ['core'], ['core'], 'G', false, ['lower-back'], 'beginner'),
  ex('crunches', 'Crunches', 'core', 'body', ['core'], ['core'], 'GHDB', false, [], 'beginner'),
  ex('reverse-crunches', 'Crunches inversos', 'core', 'body', ['core'], ['cuádriceps', 'core'], 'GHDB', false, [], 'intermediate'),
  ex('back-extension', 'Extensión de espalda', 'back-extension', 'body', ['lumbar'], ['glúteos', 'isquiotibiales'], 'G', false, ['lower-back'], 'beginner'),
  ex('machine-back-extension', 'Extensión de espalda en máquina', 'back-extension', 'machine', ['lumbar'], ['glúteos', 'isquiotibiales'], 'G', false, ['lower-back'], 'beginner'),
  ex('wrist-curl', 'Curl de muñeca con mancuernas bilateral', 'wrist', 'dumbbell', ['antebrazo'], ['antebrazo'], 'GD', false, ['wrist'], 'beginner'),
  ex('barbell-wrist-curl', 'Curl de muñeca con barra', 'wrist', 'barbell', ['antebrazo'], [], 'GH', false, ['wrist'], 'beginner'),
  ex('db-reverse-wrist-curl', 'Curl de muñeca inverso con mancuerna', 'wrist', 'dumbbell', ['antebrazo'], [], 'GD', false, ['wrist'], 'beginner'),
];

const BY_SLUG = new Map(POOL.map((e) => [e.slug, e]));

export function findExercise(slug: string): PoolExercise | undefined {
  return BY_SLUG.get(slug);
}

/** Levantamiento de competencia (o press militar) al que corresponde un slug. */
export function liftOf(slug: string): MainLift | null {
  if (slug === 'sumo-deadlift') return 'deadlift';
  return MAIN_LIFTS.find((lift) => lift === slug) ?? null;
}

/** Zonas con molestias que este ejercicio carga. */
export function soreLoad(exercise: PoolExercise, sore: SoreArea[]): number {
  return exercise.loads.filter((area) => sore.includes(area)).length;
}

/** Equipo, experiencia y exclusiones. Las molestias se miran aparte. */
export function available(
  exercise: PoolExercise,
  answers: PlannerAnswers,
): boolean {
  const experienced =
    answers.experience === 'intermediate' || answers.experience === 'advanced';
  return (
    exercise.equipment.includes(answers.equipment) &&
    !answers.excluded.includes(exercise.slug) &&
    !answers.unavailable.includes(exercise.slug) &&
    !exercise.station?.some((s) => answers.missingStations.includes(s)) &&
    (experienced || exercise.level !== 'advanced')
  );
}

export function allowed(
  exercise: PoolExercise,
  answers: PlannerAnswers,
): boolean {
  return (
    available(exercise, answers) && soreLoad(exercise, answers.soreAreas) === 0
  );
}

/** 0 = es del tipo que la persona prefiere. */
export function toolRank(exercise: PoolExercise, tools: ToolPreference): number {
  if (tools === 'mixed') return 0;
  const machine = exercise.gear === 'machine' || exercise.gear === 'cable';
  return machine === (tools === 'machines') ? 0 : 1;
}

/**
 * Para «cambiar ejercicio» o «no está en mi gym», de lo más parecido a lo
 * menos: mismo patrón y músculo principal, mismo músculo principal y, al
 * final, los que también lo trabajan de forma directa.
 */
export function alternativesFor(
  slug: string,
  answers: PlannerAnswers,
  limit = 6,
): PoolExercise[] {
  const current = BY_SLUG.get(slug);
  if (!current) return [];
  const [main] = current.direct;
  const likeness = (e: PoolExercise) =>
    (e.pattern === current.pattern && e.direct.includes(main) ? 100 : 0) +
    (e.direct[0] === main ? 40 : e.direct.includes(main) ? 30 : 0) +
    (e.compound === current.compound ? 10 : 0) +
    current.direct.filter((g) => e.direct.includes(g)).length * 3 +
    current.indirect.filter((g) => e.indirect.includes(g)).length -
    toolRank(e, answers.tools);
  return POOL.filter(
    (e) =>
      e.slug !== slug &&
      e.direct.some((group) => current.direct.includes(group)) &&
      allowed(e, answers),
  )
    .sort((a, b) => likeness(b) - likeness(a))
    .slice(0, limit);
}
