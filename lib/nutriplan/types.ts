/** Contratos del plan de alimentación a la medida. Sin lógica. */
import type { NutritionTarget, TargetsByDay } from '../foods/store';
import type { Meal } from '../validation/nutrition';

export type NutriGoal = 'lose' | 'recomp' | 'maintain' | 'gain';
export type Pace = 'slow' | 'normal' | 'fast';
export type Sex = 'male' | 'female' | 'unspecified';
export type BodyFat = 'unknown' | 'lean' | 'average' | 'high';
export type LiftingExperience = 'none' | 'new' | 'mid' | 'advanced';
export type Job = 'sitting' | 'standing' | 'moving' | 'heavy';
export type Steps = 'unknown' | 'under-5k' | '5-8k' | '8-12k' | 'over-12k';
/** `high` es de 5 a 10 horas; `extreme`, más de 10. */
export type Cardio = 'none' | 'light' | 'medium' | 'high' | 'extreme';
export type TrainTime = 'fasted' | 'morning' | 'midday' | 'evening' | 'night' | 'varies';
export type SleepHours = 'less-6' | '6-7' | '7-plus';
export type Diet = 'omnivore' | 'pescatarian' | 'vegetarian' | 'vegan';
export type Allergen =
  | 'milk'
  | 'lactose'
  | 'gluten'
  | 'egg'
  | 'fish'
  | 'shellfish'
  | 'peanut'
  | 'tree-nut'
  | 'soy';
export type EatingMethod =
  | 'flexible'
  | 'structured'
  | 'mexican'
  | 'mediterranean'
  | 'dash'
  | 'high-carb'
  | 'low-carb'
  | 'keto'
  | 'time-restricted';
/** Cómo lleva la cuenta: todo, solo calorías y proteína, o sin números. */
export type Tracking = 'macros' | 'protein' | 'portions';
export type Obstacle =
  | 'hunger'
  | 'cravings'
  | 'weekends'
  | 'time'
  | 'eating-out'
  | 'protein'
  | 'money';
export type SupplementUse =
  | 'protein'
  | 'creatine'
  /** La empezó hace menos de un mes: el agua que retiene mueve la báscula. */
  | 'creatine-new'
  | 'pre-workout'
  | 'fat-burner'
  | 'bcaa';

/** Grasa corporal medida. */
export interface FatMeasure {
  pct: number;
  /** scan: DEXA; device: báscula o plicómetro; tape: cinta. */
  from: 'scan' | 'device' | 'tape';
  /** Peso del día en que se midió. */
  atKg: number;
}

/**
 * Lo que contesta la persona. Las respuestas de salud no se guardan: solo lo
 * que cambian en el plan (`gentle` y `lowSodium`), sin decir por qué.
 */
export interface NutriAnswers {
  goal: NutriGoal;
  /** Solo cuenta al bajar o subir de peso. */
  pace: Pace;
  goalWeightKg: number | null;
  /** Competencia con categoría de peso. */
  meet: { date: string; limitKg: number } | null;

  sex: Sex;
  /** Años cumplidos. */
  age: number;
  heightCm: number;
  weightKg: number;
  bodyFat: BodyFat;
  /** Los planes guardados antes no lo traen. */
  fat?: FatMeasure | null;

  experience: LiftingExperience;
  job: Job;
  steps: Steps;
  trainingDays: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
  /** Minutos por sesión; 0 si no entrena. */
  trainingMinutes: 0 | 30 | 45 | 60 | 75 | 90 | 120;
  cardio: Cardio;
  trainTime: TrainTime;
  sleep: SleepHours;
  dayPattern: 'same' | 'training-more';

  method: EatingMethod;
  diet: Diet;
  allergens: Allergen[];
  /** El plan va sin menú, súper ni cocina: ella elige sus alimentos. Los planes viejos no lo traen. */
  noMenu?: boolean;
  /** Nunca se le propone comer menos. Los planes viejos no lo traen. */
  noCut?: boolean;
  /** Alimentos de lib/nutriplan/pool.ts, por slug. */
  excluded: string[];
  unavailable: string[];
  favorites: string[];
  meals: 3 | 4 | 5 | 6;
  hungry: 'morning' | 'afternoon' | 'night' | 'even';
  cooking: 'none' | 'quick' | 'cook';
  budget: 'tight' | 'normal' | 'free';
  eatingOut: 'rarely' | 'some' | 'often';

  tracking: Tracking;
  /** Calorías con las que ya comprobó que se mantiene. */
  knownMaintenance: number | null;
  /** Semanas que ya lleva a dieta, redondeadas al tramo. */
  dietedWeeks: 0 | 4 | 12 | 20;
  obstacles: Obstacle[];
  sugaryDrinks: 'none' | 'one' | 'many';
  alcohol: 'none' | 'few' | 'some' | 'many';
  caffeine: 'none' | 'some' | 'many';
  /** Hora de dormir; 24 = medianoche, 25 = 1 am. */
  bedtime: 21 | 22 | 23 | 24 | 25;
  supplements: SupplementUse[];

  /** Ritmo tranquilo, sin ayunos ni dietas muy bajas en carbohidratos. */
  gentle: boolean;
  lowSodium: boolean;
}

// ------------------------------------------------------------- Evidencia

export type NutriEvidenceId =
  | 'dri-2023'
  | 'nedeltcheva-2010'
  | 'dennis-2010'
  | 'chen-2024'
  | 'oneill-2023'
  | 'bajunaid-2025'
  | 'hall-2008'
  | 'hall-2011'
  | 'burrows-2019'
  | 'murphy-2022'
  | 'garthe-2011'
  | 'issn-diets-2026'
  | 'aha-2013'
  | 'nunes-at-2022'
  | 'poon-2025'
  | 'peos-2021'
  | 'helms-2023'
  | 'iraki-2019'
  | 'naddafha-2026'
  | 'reds-2023'
  | 'morton-2018'
  | 'nunes-2022'
  | 'refalo-2026'
  | 'bauer-2013'
  | 'kohanmoo-2020'
  | 'devries-2018'
  | 'kdigo-2024'
  | 'casuso-2025'
  | 'wirth-2020'
  | 'trommelen-2023'
  | 'mendes-2026'
  | 'hevia-2021'
  | 'raj-2025'
  | 'niklewicz-2024'
  | 'henselmans-2026'
  | 'henselmans-2022'
  | 'king-2022'
  | 'koerich-2023'
  | 'ge-2020'
  | 'reynolds-2019'
  | 'aune-2017'
  | 'hall-2019'
  | 'klos-2023'
  | 'li-2014'
  | 'nguyen-2023'
  | 'santiago-2016'
  | 'sebastian-2024'
  | 'filippou-2020'
  | 'huang-2020'
  | 'ali-2026'
  | 'verdi-2026'
  | 'schwingshackl-2020'
  | 'conlin-2021'
  | 'wing-1996'
  | 'burke-2011'
  | 'madigan-2015'
  | 'benn-2016'
  | 'roth-2024'
  | 'moody-2025'
  | 'wang-2018'
  | 'parr-2014'
  | 'gibson-2016'
  | 'burke-2023'
  | 'desai-2024'
  | 'issn-creatine-2017'
  | 'tsiaras-2026'
  | 'grgic-2020'
  | 'grgic-2022'
  | 'wikoff-2017'
  | 'gardiner-2023'
  | 'ioc-2018'
  | 'renner-2025'
  | 'matras-2025'
  | 'golden-2016'
  | 'mozaffarian-2025'
  | 'deighton-2019'
  | 'rosenbaum-2016'
  | 'westenhoefer-2013'
  | 'roberts-2018'
  | 'block-2013'
  | 'cunningham-1980'
  | 'tinsley-2019'
  | 'janmahasatian-2005'
  | 'potter-2022'
  | 'foulis-2023'
  | 'sanchez-armass-2012'
  | 'sanchez-armass-2017'
  | 'levinson-2017'
  | 'ode-2007';

export interface NutriEvidence {
  id: NutriEvidenceId;
  /** «Murphy y Koehler, 2022». */
  cite: string;
  title: string;
  /** Página del estudio: su DOI o, si no tiene, PubMed. */
  url: string;
  /** A: metaanálisis, revisión sistemática o guía oficial; B: ensayo aleatorizado; C: limitada. */
  level: 'A' | 'B' | 'C';
}

export interface NutriReason {
  title: string;
  /** Una o dos frases con las cifras de ESTE plan. */
  text: string;
  /** Vacío = criterio práctico, y así se muestra. */
  evidence: NutriEvidenceId[];
}

// ------------------------------------------------------------------ Plan

/** Niveles de la ecuación oficial de energía (DRI 2023). */
export type ActivityLevel = 'inactive' | 'low' | 'active' | 'very';

export interface Energy {
  /** Calorías al día con las que se mantendría. */
  maintenance: number;
  source: 'formula' | 'known' | 'measured';
  level: ActivityLevel;
  /** Lo que da la ecuación, para comparar. */
  formula: number;
}

/** Gasto deducido de lo que registró y de cómo cambió su peso. */
export interface Measured {
  maintenance: number;
  /** Margen de error (una desviación), en kcal al día. */
  errorKcal: number;
  meanKcal: number;
  weeklyChangeKg: number;
  /** Días que abarca, días con registro completo y pesajes. */
  days: number;
  loggedDays: number;
  weighIns: number;
}

export type SlotId = 'desayuno' | 'media-manana' | 'comida' | 'tarde' | 'cena' | 'noche';

/** Una comida del día y la parte que le toca de cada macro. */
export interface MealSlot {
  id: SlotId;
  /** Con qué nombre se registra en el diario. */
  meal: Meal;
  label: string;
  /** Fracciones: cada columna suma 1 en el día. */
  protein: number;
  carbs: number;
  fat: number;
  workout: 'before' | 'after' | null;
}

/** Porciones de mano al día, para quien no quiere contar. */
export interface HandPortions {
  /** Palmas de proteína (unos 25 g de proteína cada una). */
  protein: number;
  /** Puños de cereal, tortilla, leguminosa o fruta (unos 30 g de carbohidrato). */
  carbs: number;
  /** Pulgares de grasa (unos 10 g). */
  fat: number;
  /** Puños de verdura. */
  vegetables: number;
}

export interface SupplementAdvice {
  id: 'creatine' | 'caffeine' | 'protein-powder' | 'b12' | 'pre-workout' | 'fat-burner' | 'bcaa';
  name: string;
  /** needed: hace falta; useful: sirve; optional: por comodidad; skip: no hace falta. */
  verdict: 'needed' | 'useful' | 'optional' | 'skip';
  text: string;
  evidence: NutriEvidenceId[];
}

export interface NutriPlan {
  name: string;
  energy: Energy;
  targets: TargetsByDay;
  /** Kilos por semana que se esperan; negativo al bajar, 0 al mantener. */
  weeklyChangeKg: number;
  /** Fecha estimada de la meta de peso, si hay y el ritmo va hacia ella. */
  goalDate: string | null;
  proteinPerKg: number;
  /** Proteína de una comida principal y de una colación, en gramos. */
  proteinPerMeal: { main: number; snack: number };
  fiberG: number;
  portions: HandPortions;
  slots: MealSlot[];
  reasons: NutriReason[];
  tips: NutriReason[];
  supplements: SupplementAdvice[];
  /** Lo que la persona debe leer antes de empezar. */
  warnings: string[];
}

/** Lo que cambia con las revisiones; las metas viven en nutrition_targets. */
export interface PlanState {
  /** Gasto con el que se calcularon las metas vigentes. */
  maintenance: number;
  source: Energy['source'];
  /** Fecha local del último cambio de calorías (o del inicio). */
  caloriesSince: string;
  /** Desde cuándo sigue el plan sin descansar de la dieta. */
  dietSince: string;
  /** Descanso de dieta en curso y las metas a las que se vuelve. */
  break: { until: string; resume: TargetsByDay } | null;
}

// ------------------------------------------------------------------ Menú

export type FoodRole = 'protein' | 'carb' | 'fat' | 'vegetable' | 'fruit' | 'extra';

export type PoolGroup =
  | 'carnes'
  | 'pescados'
  | 'lacteos'
  | 'leguminosas'
  | 'cereales'
  | 'frutas'
  | 'verduras'
  | 'grasas'
  | 'extras';

/** Un alimento con el que se arman menús. Sus valores salen de la biblioteca. */
export interface PoolFood {
  slug: string;
  group: PoolGroup;
  /** Nombre corto: «Pechuga de pollo». */
  name: string;
  /** Medida casera: singular, plural y gramos de una. «g» se sirve de 10 en 10. */
  unit: { one: string; many: string; grams: number };
  /** Se sirve de media en media (0.5), entera (1)…; mínimo y máximo por comida. */
  step: number;
  min: number;
  max: number;
  /** Con qué forma de comer combina: la dieta más estricta que lo permite. */
  diet: Diet;
  allergens: Allergen[];
  /** 1 barato, 3 caro. */
  cost: 1 | 2 | 3;
  /** Mucha sal: queda fuera con `lowSodium` y DASH. */
  salty?: boolean;
}

export interface FoodValues {
  slug: string;
  /** Por 100 g. */
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sodium: number;
}

export interface MenuItem {
  slug: string;
  name: string;
  role: FoodRole;
  grams: number;
  /** «3 tortillas», «1/2 taza». */
  measure: string;
  macros: NutritionTarget;
}

export interface MenuMeal {
  slot: SlotId;
  meal: Meal;
  label: string;
  dishId: string;
  /** «Huevos con frijoles y tortilla». */
  title: string;
  items: MenuItem[];
  macros: NutritionTarget;
}

export interface DayMenu {
  meals: MenuMeal[];
  totals: NutritionTarget;
  fiberG: number;
  sodiumMg: number;
  /** Lo que no se alcanzó con los alimentos permitidos; null si cuadra. */
  gap: { proteinG: number; kcal: number } | null;
  /** Solo si una comida fue otra cosa: las que faltan, con lo que llevaban antes. */
  rest?: { slot: SlotId; before: NutritionTarget; changed: boolean }[];
}

/** Lo que de verdad llevaron las comidas que ya pasaron. */
export interface Done {
  /** Fue otra cosa: lo que sigue se acomoda. */
  ate: Partial<Record<SlotId, NutritionTarget>>;
  /** Registradas desde el menú. */
  logged: Partial<Record<SlotId, NutritionTarget>>;
  /** Ya pasaron sin registrarse: cuentan como venían en el menú. */
  asPlanned?: readonly SlotId[];
}

/** Cambios de un solo día: otro platillo u otro alimento en un lugar. */
export interface MenuOverrides {
  dishes?: Partial<Record<SlotId, string>>;
  /** De slug a slug, solo en esa comida. */
  foods?: Partial<Record<SlotId, Record<string, string>>>;
}

// ------------------------------------------------- Revisión semanal

export type WarningSign = 'dizzy' | 'binge' | 'anxiety' | 'no-period';

export interface NutriWeekAnswers {
  adherence: 'most' | 'half' | 'little';
  hunger: 'low' | 'ok' | 'high';
  energy: 'good' | 'fair' | 'poor';
  strength: 'up' | 'same' | 'down' | 'no-training';
  obstacle: Obstacle | 'none';
  /** Algo movió la báscula sin ser grasa: creatina nueva, regla, viaje, mucha sal. */
  waterShift: boolean;
  signs: WarningSign[];
  /** La misma en la rutina y la comida cuando se contestaron juntas (lib/weekly/store.ts). */
  pair?: string;
  /** Fecha local en que contestó: al contestar de nuevo, la de la fila no cambia. */
  on?: string;
}

export interface IntakeDay {
  date: string;
  kcal: number;
  proteinG: number;
}

export interface NutriWeekData {
  /** Semana del plan que se revisa, desde 1. */
  week: number;
  today: string;
  startedOn: string;
  answers: NutriAnswers;
  state: PlanState;
  /** Metas vigentes: pueden haberse editado a mano. */
  targets: TargetsByDay;
  /** Días CON registro de los últimos 35. */
  intake: IntakeDay[];
  /** Pesajes de los últimos 35 días. */
  weights: { logDate: string; weightKg: number }[];
  previous: NutriWeekAnswers | null;
  /** Fecha de la revisión anterior; null en la primera. */
  lastOn: string | null;
  /** Promedio de agua al día en la semana y su meta; null o ausente si no la anota. */
  water?: { ml: number; goalMl: number } | null;
}

/** Cambio propuesto; nada se aplica sin que la persona lo acepte. */
export type NutriSuggestion = {
  id: string;
  title: string;
  reason: NutriReason;
} & (
  /** `recalculated`: viene de la ecuación afinada, no de haber medido su gasto. */
  | { kind: 'calories'; fromKcal: number; toKcal: number; maintenance: number; recalculated?: true }
  | { kind: 'pace'; pace: Pace; fromKcal: number; toKcal: number }
  | { kind: 'break'; weeks: 1 | 2; toKcal: number }
  | { kind: 'resume'; toKcal: number }
  /** `required`: por salud, se aplica aunque no se elija. */
  | { kind: 'maintain'; toKcal: number; required?: true }
  | { kind: 'tracking'; tracking: Tracking }
  | { kind: 'meals'; meals: NutriAnswers['meals']; hungry: NutriAnswers['hungry'] }
  | { kind: 'tip' }
  | { kind: 'consult' }
  | { kind: 'keep' }
);
