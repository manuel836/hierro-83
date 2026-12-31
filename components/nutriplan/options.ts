/** Preguntas del plan de alimentación: títulos, ayudas y opciones. Solo textos. */
import { Dumbbell, Flame, Scale, Sparkles } from 'lucide-react';
import type { Option } from '../planner/OptionList';
import type { Draft, StepId } from '../../lib/nutriplan/draft';
import type { NutriAnswers } from '../../lib/nutriplan/types';

type Of<K extends keyof NutriAnswers> = Option<Extract<NutriAnswers[K], string | number>>[];

/** La de las calorías cuando su peso cambió. */
export const ATE_QUESTION = {
  title: '¿Sabes cuántas calorías comías en esos meses?',
  help: 'Solo si las registrabas. Con lo que cambió tu peso calculo cuánto gastas.',
};

/** Título y ayuda de cada pregunta. */
export const QUESTIONS: Record<Exclude<StepId, 'plan' | 'goal-advice'>, { title: string; help?: string }> = {
  goal: {
    title: '¿Qué quieres lograr?',
    help: 'Son unas 35 preguntas, casi todas de un toque. Puedes salir y seguir después.',
  },
  sex: {
    title: '¿Cuál es tu sexo?',
    help: 'La ecuación que calcula tus calorías es distinta para hombres y mujeres.',
  },
  safety: {
    title: 'Por tu seguridad',
    help: 'Marca lo que tengas. Tus respuestas no se guardan.',
  },
  counting: {
    title: '¿Qué sientes cuando cuentas o vigilas lo que comes?',
    help: 'Tu respuesta no se guarda.',
  },
  body: {
    title: 'Edad, estatura y peso',
    help: 'Usa tu peso más reciente, en ayunas si puedes.',
  },
  'weight-trend': { title: '¿Qué hizo tu peso en los últimos 3 meses?' },
  'body-fat': {
    title: '¿Cuánta grasa corporal tienes?',
    help: 'Con ella calculo mejor cuánto gastas y si te conviene subir o bajar.',
  },
  'goal-weight': {
    title: '¿Tienes un peso meta?',
    help: 'Es opcional. Con él calculo una fecha aproximada.',
  },
  meet: {
    title: '¿Vas a competir en una categoría de peso?',
    help: 'Reviso si el ritmo alcanza para llegar a tiempo.',
  },
  experience: {
    title: '¿Cuánto llevas entrenando con pesas?',
    help: 'Cuenta solo el tiempo constante.',
  },
  'training-days': { title: '¿Cuántos días entrenas a la semana?' },
  'training-minutes': { title: '¿Cuánto dura tu entreno?' },
  'train-time': {
    title: '¿A qué hora entrenas?',
    help: 'Pongo más carbohidrato cerca de esa hora.',
  },
  cardio: {
    title: '¿Haces cardio u otro deporte?',
    help: 'Aparte de las pesas.',
  },
  job: { title: '¿Cómo es tu día normal?', help: 'En el trabajo, la escuela o la casa.' },
  steps: {
    title: '¿Cuántos pasos das al día?',
    help: 'Tu teléfono lo dice en la app Salud. Si no sabes, sigue.',
  },
  sleep: { title: '¿Cuánto duermes?' },
  known: {
    title: '¿Sabes con cuántas calorías te mantienes?',
    help: 'Solo si ya lo comprobaste registrando. Si no, lo calculo.',
  },
  dieted: { title: '¿Vienes de una dieta?', help: 'Cuánto tiempo seguido llevas comiendo de menos.' },
  pace: { title: '¿A qué ritmo?', help: 'Ya con tus números.' },
  method: {
    title: '¿Cómo te gusta comer?',
    help: 'Todas funcionan con tus mismas calorías y proteína. Elige la que puedas sostener.',
  },
  diet: { title: '¿Comes de todo?' },
  allergens: { title: '¿Alguna alergia o intolerancia?', help: 'Quito esos alimentos de tu menú.' },
  foods: {
    title: '¿Qué te gusta y qué no?',
    help: 'Con el corazón lo pongo más seguido; con el otro botón no vuelve a salir. Puedes saltarte esto.',
  },
  meals: { title: '¿Cuántas veces comes al día?', help: 'Cuenta las colaciones. Más comidas no queman más.' },
  hungry: { title: '¿Cuándo te da más hambre?', help: 'Ahí pongo más comida.' },
  'day-pattern': {
    title: '¿Quieres comer más los días de entreno?',
    help: 'En la semana suma lo mismo.',
  },
  cooking: { title: '¿Cuánto cocinas?' },
  budget: { title: '¿Cómo va tu presupuesto?' },
  'eating-out': { title: '¿Qué tan seguido comes fuera?' },
  tracking: {
    title: '¿Cómo quieres llevar la cuenta?',
    help: 'Quien registra más suele lograr más. Puedes cambiarlo cuando quieras.',
  },
  obstacles: { title: '¿Qué es lo que más te cuesta?', help: 'Elige hasta tres.' },
  drinks: {
    title: '¿Cuántas bebidas con azúcar tomas?',
    help: 'Refresco, jugo, aguas con azúcar, café con jarabe.',
  },
  alcohol: { title: '¿Cuánto alcohol tomas a la semana?', help: 'Una copa, una cerveza o un caballito.' },
  caffeine: { title: '¿Cuánto café o té negro tomas al día?', help: 'Cuenta las bebidas energéticas.' },
  bedtime: { title: '¿A qué hora te duermes?', help: 'Para decirte hasta qué hora tomar café.' },
  supplements: { title: '¿Tomas algún suplemento?', help: 'Te digo cuáles sirven y cuáles no.' },
};

export const GOALS: Of<'goal'> = [
  { value: 'lose', label: 'Bajar grasa', hint: 'Sin perder músculo ni fuerza', Icon: Flame },
  { value: 'gain', label: 'Ganar músculo', hint: 'Subiendo la menor grasa posible', Icon: Dumbbell },
  { value: 'recomp', label: 'Las dos cosas a la vez', hint: 'Más lento; mejor si empiezas o vuelves', Icon: Sparkles },
  { value: 'maintain', label: 'Mantenerme y comer mejor', Icon: Scale },
];
export const SEXES: Of<'sex'> = [
  { value: 'male', label: 'Hombre' },
  { value: 'female', label: 'Mujer' },
  { value: 'unspecified', label: 'Prefiero no decirlo', hint: 'Uso el promedio de las dos' },
];
export const COUNTING: Option<NonNullable<Draft['counting']>>[] = [
  { value: 'no', label: 'Nada malo' },
  { value: 'sometimes', label: 'A veces, culpa o ansiedad' },
  { value: 'yes', label: 'Mucha angustia' },
  { value: 'never', label: 'Nunca lo he hecho' },
  { value: 'private', label: 'Prefiero no decirlo' },
];
export const BODY_FAT: Of<'bodyFat'> = [
  { value: 'lean', label: 'Se me marca el abdomen' },
  { value: 'average', label: 'Normal', hint: 'Algo de grasa, sin mucho que bajar' },
  { value: 'high', label: 'Tengo bastante por bajar' },
  { value: 'unknown', label: 'No sé' },
];
export const FAT_MODES: Option<NonNullable<Draft['fatMode']>>[] = [
  { value: 'known', label: 'Sé mi porcentaje' },
  { value: 'tape', label: 'Medirme con cinta', hint: 'Un minuto, y es mejor que a ojo' },
  { value: 'eye', label: 'A ojo' },
];
export const FAT_FROM: Option<NonNullable<Draft['fatFrom']>>[] = [
  { value: 'scan', label: 'Escáner DEXA' },
  { value: 'device', label: 'Báscula o plicómetro' },
];
export const TRENDS: Option<NonNullable<Draft['trend']>>[] = [
  { value: 'same', label: 'Siguió casi igual' },
  { value: 'up', label: 'Subió' },
  { value: 'down', label: 'Bajó' },
  { value: 'unknown', label: 'No sé' },
];
export const YES_NO: Option<'yes' | 'no'>[] = [
  { value: 'yes', label: 'Sí' },
  { value: 'no', label: 'No' },
];
export const EXPERIENCE: Of<'experience'> = [
  { value: 'none', label: 'No entreno con pesas' },
  { value: 'new', label: 'Menos de 1 año', hint: 'O vuelvo después de mucho tiempo' },
  { value: 'mid', label: 'De 1 a 3 años' },
  { value: 'advanced', label: 'Más de 3 años' },
];
export const TRAINING_DAYS: Of<'trainingDays'> = ([0, 1, 2, 3, 4, 5, 6, 7] as const).map(
  (value) => ({
    value,
    label: value === 0 ? 'Ninguno' : value === 1 ? '1 día' : `${value} días`,
  }),
);
export const TRAINING_MINUTES: Of<'trainingMinutes'> = [
  { value: 30, label: '30 min' },
  { value: 45, label: '45 min' },
  { value: 60, label: '1 hora' },
  { value: 75, label: '1 h 15' },
  { value: 90, label: '1 h 30' },
  { value: 120, label: '2 horas o más' },
];
export const TRAIN_TIMES: Of<'trainTime'> = [
  { value: 'fasted', label: 'Temprano, en ayunas' },
  { value: 'morning', label: 'En la mañana, ya desayuné' },
  { value: 'midday', label: 'Cerca del mediodía' },
  { value: 'evening', label: 'En la tarde' },
  { value: 'night', label: 'En la noche' },
  { value: 'varies', label: 'Cambia cada día' },
];
export const CARDIO: Of<'cardio'> = [
  { value: 'none', label: 'No' },
  { value: 'light', label: '1 a 2 horas por semana' },
  { value: 'medium', label: '3 a 5 horas por semana' },
  { value: 'high', label: '5 a 10 horas por semana' },
  { value: 'extreme', label: 'Más de 10 horas por semana' },
];
export const JOBS: Of<'job'> = [
  { value: 'sitting', label: 'Casi todo sentado', hint: 'Oficina, clases, manejar' },
  { value: 'standing', label: 'De pie buena parte del día', hint: 'Mostrador, laboratorio, cocina' },
  { value: 'moving', label: 'En movimiento', hint: 'Mesero, almacén, cuidar niños' },
  { value: 'heavy', label: 'Trabajo físico pesado', hint: 'Construcción, campo, carga' },
];
export const STEPS: Of<'steps'> = [
  { value: 'under-5k', label: 'Menos de 5,000' },
  { value: '5-8k', label: 'De 5,000 a 8,000' },
  { value: '8-12k', label: 'De 8,000 a 12,000' },
  { value: 'over-12k', label: 'Más de 12,000' },
  { value: 'unknown', label: 'No sé' },
];
export const SLEEP: Of<'sleep'> = [
  { value: 'less-6', label: 'Menos de 6 horas' },
  { value: '6-7', label: 'De 6 a 7 horas' },
  { value: '7-plus', label: '7 horas o más' },
];
export const DIETED: Of<'dietedWeeks'> = [
  { value: 0, label: 'No' },
  { value: 4, label: 'Sí, menos de 2 meses' },
  { value: 12, label: 'Sí, de 2 a 4 meses' },
  { value: 20, label: 'Sí, más de 4 meses' },
];
/** El detalle con sus números lo pone la pantalla. */
export const PACES: Record<'lose' | 'gain', Of<'pace'>> = {
  lose: [
    { value: 'slow', label: 'Tranquilo' },
    { value: 'normal', label: 'Recomendado' },
    { value: 'fast', label: 'Rápido' },
  ],
  gain: [
    { value: 'slow', label: 'Con poca grasa' },
    { value: 'normal', label: 'Recomendado' },
    { value: 'fast', label: 'Rápido' },
  ],
};
export const DIETS: Of<'diet'> = [
  { value: 'omnivore', label: 'Sí, de todo' },
  { value: 'pescatarian', label: 'Pescado sí, carne no' },
  { value: 'vegetarian', label: 'Vegetariana', hint: 'Con huevo y lácteos' },
  { value: 'vegan', label: 'Vegana', hint: 'Nada de origen animal' },
];
export const ALLERGENS: Option<NutriAnswers['allergens'][number]>[] = [
  { value: 'lactose', label: 'Lactosa' },
  { value: 'milk', label: 'Proteína de la leche' },
  { value: 'gluten', label: 'Gluten' },
  { value: 'egg', label: 'Huevo' },
  { value: 'fish', label: 'Pescado' },
  { value: 'shellfish', label: 'Mariscos' },
  { value: 'peanut', label: 'Cacahuate' },
  { value: 'tree-nut', label: 'Nueces y almendras' },
  { value: 'soy', label: 'Soya' },
];
export const MEALS: Of<'meals'> = [
  { value: 3, label: '3 comidas' },
  { value: 4, label: '3 comidas y 1 colación' },
  { value: 5, label: '3 comidas y 2 colaciones' },
  { value: 6, label: '3 comidas y 3 colaciones' },
];
/** Con horario de 8 a 10 horas solo caben tres o cuatro. */
export const MEALS_SHORT: Of<'meals'> = [
  { value: 3, label: '3 veces' },
  { value: 4, label: '4 veces' },
];
export const HUNGRY: Of<'hungry'> = [
  { value: 'morning', label: 'En la mañana' },
  { value: 'afternoon', label: 'En la tarde' },
  { value: 'night', label: 'En la noche' },
  { value: 'even', label: 'Parejo todo el día' },
];
export const DAY_PATTERNS: Of<'dayPattern'> = [
  { value: 'same', label: 'Igual todos los días', hint: 'Lo más sencillo' },
  { value: 'training-more', label: 'Más cuando entreno', hint: 'Y un poco menos al descansar' },
];
export const COOKING: Of<'cooking'> = [
  { value: 'none', label: 'Casi nada', hint: 'Cosas listas o de armar' },
  { value: 'quick', label: 'Algo rápido', hint: 'Unos 15 minutos' },
  { value: 'cook', label: 'Cocino o me cocinan', hint: 'Guisos, arroz, frijoles' },
];
export const BUDGETS: Of<'budget'> = [
  { value: 'tight', label: 'Ajustado', hint: 'Pocos productos y proteína barata: huevo, frijol, cerdo, tilapia y atún' },
  { value: 'normal', label: 'Normal', hint: 'Unos 30 productos por semana' },
  { value: 'free', label: 'Sin problema', hint: 'La mayor variedad; también salmón, arrachera y nueces' },
];
export const EATING_OUT: Of<'eatingOut'> = [
  { value: 'rarely', label: 'Casi nunca', hint: 'Una vez por semana o menos' },
  { value: 'some', label: 'De 2 a 4 veces por semana' },
  { value: 'often', label: '5 veces o más por semana' },
];
export const TRACKING: Of<'tracking'> = [
  { value: 'macros', label: 'Todo', hint: 'Calorías, proteína, carbohidrato y grasa' },
  { value: 'protein', label: 'Solo calorías y proteína', hint: 'Lo que más cuenta, con menos trabajo' },
  { value: 'portions', label: 'Sin números', hint: 'Por porciones, con tu mano como medida' },
];
export const OBSTACLES: Option<NutriAnswers['obstacles'][number]>[] = [
  { value: 'hunger', label: 'El hambre' },
  { value: 'cravings', label: 'Los antojos y lo dulce' },
  { value: 'weekends', label: 'Los fines de semana' },
  { value: 'time', label: 'No tengo tiempo' },
  { value: 'eating-out', label: 'Comer fuera' },
  { value: 'protein', label: 'Llegar a la proteína' },
  { value: 'money', label: 'El gasto' },
];
export const DRINKS: Of<'sugaryDrinks'> = [
  { value: 'none', label: 'Casi ninguna' },
  { value: 'one', label: 'Una al día' },
  { value: 'many', label: 'Dos o más al día' },
];
export const ALCOHOL: Of<'alcohol'> = [
  { value: 'none', label: 'Nada o casi nada' },
  { value: 'few', label: 'De 1 a 3' },
  { value: 'some', label: 'De 4 a 7' },
  { value: 'many', label: '8 o más' },
];
export const CAFFEINE: Of<'caffeine'> = [
  { value: 'none', label: 'Nada' },
  { value: 'some', label: 'De 1 a 2 tazas' },
  { value: 'many', label: '3 tazas o más' },
];
export const BEDTIMES: Of<'bedtime'> = [
  { value: 21, label: 'Cerca de las 9' },
  { value: 22, label: 'Cerca de las 10' },
  { value: 23, label: 'Cerca de las 11' },
  { value: 24, label: 'A medianoche' },
  { value: 25, label: 'Después de medianoche' },
];
export const SUPPLEMENTS: Option<NutriAnswers['supplements'][number]>[] = [
  { value: 'protein', label: 'Proteína en polvo' },
  { value: 'creatine', label: 'Creatina, desde hace más de un mes' },
  { value: 'creatine-new', label: 'Creatina, empecé hace poco' },
  { value: 'pre-workout', label: 'Pre-entreno' },
  { value: 'fat-burner', label: 'Quemadores de grasa' },
  { value: 'bcaa', label: 'Aminoácidos o BCAA' },
];
