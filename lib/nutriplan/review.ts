/**
 * Revisión semanal: qué ajustar según el peso, el registro y lo que cuenta. Puro.
 * Se comparan promedios de peso, las calorías cambian como mucho 200 kcal y
 * nada se aplica sin que la persona lo acepte. Los umbrales son criterio práctico.
 */
import { count, num } from '../format';
import { addDays } from '../stats/calendar';
import { atWeight, neverCut, noCutFor, tooThinToLose } from './body';
import {
  activityOf,
  blend,
  energyOf,
  formulaMaintenance,
  KCAL_PER_KG,
  measureMaintenance,
  MIN_DAYS,
} from './energy';
import { bmiOf, caloriesFor, KCAL_FLOOR, marginIn, safePace, shiftTargets, weeklyChange } from './plan';
import { obstacleTip } from './reasons';
import type {
  Allergen,
  Diet,
  IntakeDay,
  NutriEvidenceId,
  NutriSuggestion,
  NutriWeekAnswers,
  NutriWeekData,
  Pace,
  WarningSign,
} from './types';

/** Los datos de la semana más lo que la persona contestó en esta revisión. */
export type NutriReviewData = NutriWeekData & { current: NutriWeekAnswers };

const MAX_SUGGESTIONS = 4;
const MAX_STEP = 200;
const MIN_WEIGH_INS = 6;
const MIN_LOGGED = 10;
const SETTLE_DAYS = 21;
/** Desde aquí se propone un descanso, y otra vez cada cuatro semanas si lo rechaza. */
const BREAK_WEEKS = 12;

const DAY = 86_400_000;
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
const mean = (list: number[]) => list.reduce((sum, n) => sum + n, 0) / list.length;
const round10 = (n: number) => Math.round(n / 10) * 10;
const round50 = (n: number) => Math.sign(n) * Math.round(Math.abs(n) / 50) * 50;
const kcal = (n: number) => `${num(n, 0)} kcal`;
const kilos = (n: number) => `${num(Math.abs(n), 2)} kg`;
const longDate = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('es-MX', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
const why = (title: string, text: string, evidence: NutriEvidenceId[] = []) => ({
  title,
  text,
  evidence,
});

/** Media de los pesajes de los últimos 7 días; si no hay, el último. */
export function currentWeight(data: NutriWeekData): number {
  const past = data.weights
    .filter((w) => w.logDate <= data.today)
    .sort((a, b) => a.logDate.localeCompare(b.logDate));
  const recent = past.filter((w) => w.logDate > addDays(data.today, -7));
  if (recent.length) return Math.round(mean(recent.map((w) => w.weightKg)) * 10) / 10;
  return past.at(-1)?.weightKg ?? data.answers.weightKg;
}

/** Kilos por semana según la línea de los pesajes; null si aún no dicen nada. */
function trendOf(data: NutriWeekData, from: string): number | null {
  const points = data.weights
    .filter((w) => w.logDate >= from && w.logDate <= data.today)
    .map((w) => ({ x: daysBetween(from, w.logDate), y: w.weightKg }));
  if (points.length < MIN_WEIGH_INS) return null;
  const xs = points.map((p) => p.x);
  if (Math.max(...xs) - Math.min(...xs) + 1 < MIN_DAYS) return null;
  const meanX = mean(xs);
  const meanY = mean(points.map((p) => p.y));
  const spread = points.reduce((sum, p) => sum + (p.x - meanX) ** 2, 0);
  return (points.reduce((sum, p) => sum + (p.x - meanX) * (p.y - meanY), 0) / spread) * 7;
}

/** Semanas que llevaba a dieta ese día, sin contar un descanso en curso. */
function dietedOn({ answers, state }: NutriWeekData, day: string): number {
  const losing = answers.goal === 'lose' || answers.goal === 'recomp';
  const weeks = Math.floor(Math.max(0, daysBetween(state.dietSince, day)) / 7);
  return answers.dietedWeeks + (losing && !state.break ? weeks : 0);
}

/** Lo que se calcula una vez y usan las reglas. */
function factsOf(data: NutriReviewData) {
  const { today, startedOn, answers, state, targets } = data;
  const age = daysBetween(startedOn, today);
  // La primera semana mueve sobre todo agua: se deja fuera en cuanto se puede.
  const month = addDays(today, -28);
  const settled = addDays(startedOn, 7);
  const from = age >= 21 && settled > month ? settled : month;
  const to = addDays(today, -1);
  const targetKcal = mean([targets.default.kcal, targets.training.kcal, targets.rest.kcal]);
  // Un día sin registro no es cero; uno muy bajo está a medias.
  const logged = data.intake.filter(
    (d) => d.date >= from && d.date <= to && d.kcal >= 0.6 * targetKcal,
  );
  const weight = currentWeight(data);
  const measured = measureMaintenance({
    intake: data.intake,
    weights: data.weights,
    from,
    to,
    targetKcal,
  });
  const now = atWeight(answers, weight);
  const losing = answers.goal === 'lose' || answers.goal === 'recomp';
  /** El ritmo al que apunta el plan. */
  const expected =
    answers.goal === 'maintain'
      ? 0
      : weeklyChange(caloriesFor(now, state.maintenance).kcal, state.maintenance);
  return {
    age,
    from,
    to,
    logged,
    weight,
    now,
    losing,
    expected,
    measured,
    rate: measured?.weeklyChangeKg ?? trendOf(data, from),
    from_kcal: targets.default.kcal,
    dieted: dietedOn(data, today),
  };
}
type Facts = ReturnType<typeof factsOf>;

/**
 * Lo que de verdad quedaría al mover las metas: sin pasar de 200 kcal y sin
 * dejar ningún día bajo el mínimo. null si no queda nada que mover.
 */
function moveBy(data: NutriWeekData, delta: number): number | null {
  const floor = KCAL_FLOOR[data.answers.sex];
  const from = data.targets.default.kcal;
  for (let step = Math.round(delta); step * delta > 0; step -= Math.sign(delta) * 10) {
    const moved = shiftTargets(data.targets, step, data.answers.method);
    const to = moved.default.kcal;
    if (Math.abs(to - from) > MAX_STEP || (to - from) * delta <= 0) continue;
    if (delta < 0 && Object.values(moved).some((t) => t.kcal < floor)) continue;
    return to;
  }
  return null;
}

function calories(
  data: NutriWeekData,
  to: number,
  maintenance: number,
  reason: NutriSuggestion['reason'],
): NutriSuggestion {
  const from = data.targets.default.kcal;
  return {
    id: 'calories',
    kind: 'calories',
    fromKcal: from,
    toKcal: to,
    maintenance,
    title: `${to < from ? 'Baja' : 'Sube'} a ${kcal(to)}`,
    reason,
  };
}

// ------------------------------------------------------------------ Salud

const SIGN_TEXT: Record<WarningSign, string> = {
  dizzy: 'Con mareos, come con horarios regulares, sin saltarte comidas, y consulta a tu médico.',
  binge: 'Si hay atracones, deja de contar y habla con un profesional de salud mental.',
  anxiety: 'Si la comida te angustia, deja de contar y habla con un profesional de salud mental.',
  'no-period': 'Si tu regla no llega, consulta a tu médico antes de seguir a dieta.',
};

const underweight = (data: NutriWeekData, f: Facts) =>
  data.answers.goal !== 'gain' && bmiOf(f.weight, data.answers.heightCm) < 18.5;

function consultOf(data: NutriReviewData, f: Facts): NutriSuggestion | null {
  const texts = [...new Set(data.current.signs)].map((sign) => SIGN_TEXT[sign]);
  if (underweight(data, f)) {
    texts.push('Tu peso ya está por debajo de lo saludable para tu estatura: consulta antes de seguir.');
  }
  const limit = data.answers.goal === 'lose' ? 0.01 : 0.005;
  // Las primeras semanas de un plan se va agua: aún no es una alarma.
  const water = data.current.waterShift || f.age < SETTLE_DAYS;
  if (!water && f.rate !== null && -f.rate > limit * f.weight) {
    texts.push(
      `Estás bajando ${kilos(f.rate)} por semana, más de lo que conviene: consulta, sobre todo si no lo buscabas.`,
    );
  }
  if (!texts.length) return null;
  return {
    id: 'consult',
    kind: 'consult',
    title: 'Habla con un profesional de salud',
    reason: why('Tu salud va primero', `${texts.join(' ')} La app no diagnostica.`, [
      'reds-2023',
      'roth-2024',
    ]),
  };
}

/** Solo se dice en pantalla: guardado, delataría cuál fue la señal. */
export const REQUIRED_TEXT = 'La app no te ayuda a bajar de peso en esta situación. ';

/**
 * Con una señal o ya en bajo peso, se acaba el recorte: para volver a bajar hay
 * que rehacer el plan y pasar otra vez por las preguntas de salud. Lo que al
 * inicio impide el plan (sin regla, bajo peso) no queda a elección.
 */
function stopRule(data: NutriReviewData, f: Facts): NutriSuggestion | null {
  const { signs } = data.current;
  const thin = underweight(data, f);
  if (!f.losing || (!signs.length && !thin)) return null;
  const to = Math.max(round10(data.state.maintenance), f.from_kcal, KCAL_FLOOR[data.answers.sex]);
  const required = thin || signs.includes('no-period');
  return {
    id: 'stop',
    kind: 'maintain',
    toKcal: to,
    ...(required && { required }),
    title: `Pausa la dieta: ${kcal(to)}`,
    reason: why(
      'Come lo que gastas',
      `${required ? REQUIRED_TEXT : ''}Son ${kcal(to)}, hasta que lo consultes. Cuando quieras volver a bajar, haz tu plan de nuevo.`,
      ['reds-2023'],
    ),
  };
}

// --------------------------------------------------------------- Calorías

function resumeRule(data: NutriReviewData, f: Facts): NutriSuggestion | null {
  const pause = data.state.break;
  if (!pause || data.today < pause.until) return null;
  const to = pause.resume.default.kcal;
  return {
    id: 'resume',
    kind: 'resume',
    toKcal: to,
    title: `Vuelve a ${kcal(to)}`,
    reason: why(
      'Terminó tu descanso',
      `Comiste lo que gastas, unas ${kcal(f.from_kcal)}. Ahora regresas a las metas que tenías.`,
      ['peos-2021'],
    ),
  };
}

/**
 * Al bajar, el freno: ya muy delgada, se propone quedarse ahí. Decide la persona; si sigue, va
 * después de lo que sube comida y antes de lo que podría quitarla.
 */
function thinRule(data: NutriReviewData, f: Facts): NutriSuggestion | null {
  if (!f.losing || !tooThinToLose(f.now)) return null;
  // Recomponer estando delgada va sin recorte: solo se dice si el plan aún lo trae. En un descanso
  // ya come lo que gasta; cuenta a lo que volvería.
  const planned = data.state.break?.resume.default.kcal ?? f.from_kcal;
  if (data.answers.goal === 'recomp' && planned > data.state.maintenance - 75) return null;
  const to = Math.max(round10(data.state.maintenance), KCAL_FLOOR[data.answers.sex]);
  return {
    id: 'thin',
    kind: 'maintain',
    toKcal: to,
    title: `Mantente con ${kcal(to)}`,
    reason: why(
      'Hasta aquí conviene bajar',
      `Con ${num(f.weight, 1)} kg ya no conviene bajar más. Ahora toca comer lo que gastas.`,
      ['reds-2023'],
    ),
  };
}

function maintainRule(data: NutriReviewData, f: Facts): NutriSuggestion | null {
  const { goal, goalWeightKg } = data.answers;
  if (goalWeightKg === null || !data.weights.length) return null;
  const reached =
    (goal === 'lose' && f.weight <= goalWeightKg + 0.2) ||
    (goal === 'gain' && f.weight >= goalWeightKg - 0.2);
  if (!reached) return null;
  const to = Math.max(round10(data.state.maintenance), KCAL_FLOOR[data.answers.sex]);
  return {
    id: 'maintain',
    kind: 'maintain',
    toKcal: to,
    title: `Mantente con ${kcal(to)}`,
    reason: why(
      'Llegaste a tu meta',
      `Tu promedio es de ${num(f.weight, 1)} kg y tu meta era ${num(goalWeightKg, 1)} kg. Ahora toca comer lo que gastas.`,
      ['dri-2023', 'hall-2011'],
    ),
  };
}

/**
 * ¿Ya pasó tiempo para volver a juzgar la báscula? Dos semanas; tras un ajuste
 * por medición, tres: así no oscila.
 */
function settled({ state, today }: NutriWeekData): boolean {
  const wait = state.source === 'measured' ? SETTLE_DAYS : MIN_DAYS;
  return daysBetween(state.caloriesSince, today) >= wait;
}

/** Al bajar, si cae la fuerza o el peso se va demasiado rápido, se sube. */
function raiseRule(data: NutriReviewData, f: Facts): NutriSuggestion | null {
  const { current, previous, state } = data;
  if (!f.losing || f.age < MIN_DAYS) return null;
  const weak =
    current.strength === 'down' && (current.energy === 'poor' || previous?.strength === 'down');
  const fast =
    settled(data) &&
    !current.waterShift &&
    f.rate !== null &&
    -f.rate > 1.5 * -f.expected &&
    -f.rate > 0.008 * f.weight;
  if (!weak && !fast) return null;
  const gap = state.maintenance - f.from_kcal;
  const to = moveBy(data, Math.min(MAX_STEP, gap));
  if (to === null || to - f.from_kcal < 50 || to > state.maintenance + 5) return null;
  const cause = weak
    ? `Bajó tu fuerza${current.energy === 'poor' ? ' y que andas con poca energía' : ' dos semanas seguidas'}.`
    : `Estás bajando ${kilos(f.rate!)} por semana y lo previsto eran ${kilos(f.expected)}.`;
  return calories(
    data,
    to,
    state.maintenance,
    why('Comer un poco más', `${cause} Subo ${kcal(to - f.from_kcal)} para cuidar tu músculo.`, [
      'murphy-2022',
      'garthe-2011',
    ]),
  );
}

function breakRule(data: NutriReviewData, f: Facts): NutriSuggestion | null {
  const { current, previous, state } = data;
  if (!f.losing) return null;
  const twice = current.hunger === 'high' && previous?.hunger === 'high';
  // A las 12 semanas y luego cada 4, si se cumplieron desde la revisión anterior: pueden pasar
  // hasta trece días entre dos.
  const turn = (weeks: number) => Math.floor((weeks - BREAK_WEEKS) / 4);
  const due =
    f.dieted >= BREAK_WEEKS &&
    turn(f.dieted) > turn(dietedOn(data, data.lastOn ?? data.startedOn)) &&
    current.hunger !== 'low';
  if (!due && !(f.dieted >= 8 && twice)) return null;
  const to = round10(state.maintenance);
  if (to <= f.from_kcal) return null;
  const weeks = f.dieted >= 16 ? 2 : 1;
  return {
    id: 'break',
    kind: 'break',
    weeks,
    toKcal: to,
    title: `Descansa de la dieta ${count(weeks, 'semana', 'semanas')}`,
    reason: why(
      `Llevas ${f.dieted} semanas a dieta`,
      `Come ${kcal(to)}, lo que gastas, durante ${count(weeks, 'semana', 'semanas')}. Esto no baja más grasa: es para el hambre y para que puedas seguir.`,
      ['poon-2025', 'peos-2021', 'issn-diets-2026'],
    ),
  };
}

const PACE_NAMES: Record<Pace, string> = { slow: 'tranquilo', normal: 'normal', fast: 'rápido' };

function paceRule(data: NutriReviewData, f: Facts): NutriSuggestion | null {
  const { current, previous, state } = data;
  if (data.answers.goal !== 'lose' || f.age < MIN_DAYS || current.hunger !== 'high') return null;
  if (previous?.hunger !== 'high' && current.energy !== 'poor') return null;
  const used = safePace(f.now);
  if (used === 'slow') return null;
  const pace: Pace = used === 'fast' ? 'normal' : 'slow';
  // Lo que separa un ritmo del otro, tenga o no margen la meta de hoy.
  const at = (p: Pace) => caloriesFor({ ...f.now, pace: p }, state.maintenance).kcal;
  const relief = Math.min(MAX_STEP, at(pace) - at(used), state.maintenance - f.from_kcal);
  const to = moveBy(data, relief);
  if (to === null || to - f.from_kcal < 50) return null;
  return {
    id: 'pace',
    kind: 'pace',
    pace,
    fromKcal: f.from_kcal,
    toKcal: to,
    title: `Ve a ritmo ${PACE_NAMES[pace]}: ${kcal(to)}`,
    reason: why(
      'Mucha hambre',
      `${previous?.hunger === 'high' ? 'Van dos semanas con mucha hambre' : 'Traes mucha hambre y poca energía'}. Con ${kcal(to - f.from_kcal)} más bajas más despacio y es más fácil seguir.`,
      ['murphy-2022', 'garthe-2011'],
    ),
  };
}

/** Ajuste por lo que de verdad pasó con el peso. */
function measureRule(data: NutriReviewData, f: Facts): NutriSuggestion | null {
  const { current, state, answers } = data;
  if (!settled(data)) return null;
  if (current.adherence === 'little' || current.waterShift || current.signs.length) return null;

  const noLog = answers.tracking === 'portions' || f.logged.length < MIN_LOGGED;
  let delta: number;
  let maintenance: number | null = null;
  let basis: string;
  if (noLog) {
    if (f.rate === null) return null;
    // Sin registro se sabe menos: se corrige la mitad.
    delta = (((f.expected - f.rate) * KCAL_PER_KG) / 7) * 0.5;
    basis = `Según tus pesajes, tu peso cambia ${num(f.rate, 2)} kg por semana y lo previsto eran ${num(f.expected, 2)} kg.`;
  } else {
    const { measured } = f;
    if (!measured) return null;
    const formula = formulaMaintenance(f.now, activityOf(answers).pal);
    // Muy lejos de la ecuación es más probable un error de registro.
    if (measured.maintenance < formula * 0.6 || measured.maintenance > formula * 1.5) return null;
    maintenance = blend({ kcal: state.maintenance, source: state.source }, measured);
    delta = caloriesFor(f.now, maintenance).kcal - f.from_kcal;
    basis = `Tu gasto medido fue de ${kcal(measured.maintenance)} con ${measured.days} días de datos (${measured.loggedDays} anotados); junto con lo que ya sabía, calculo ${kcal(maintenance)}.`;
  }
  delta = round50(Math.max(-MAX_STEP, Math.min(MAX_STEP, delta)));
  if (Math.abs(delta) < 100) return null;

  // Coherencia: si la báscula ya va como debe (25 % de margen), no se mueve en contra.
  if (delta < 0 && f.losing && current.strength === 'down') return null;
  if (f.rate !== null) {
    const slack = 0.25 * Math.abs(f.expected);
    // Más comida pide ir por debajo del margen; menos comida, por encima.
    if (delta > 0 ? f.rate > f.expected - slack : f.rate < f.expected + slack) return null;
  }
  const eaten = f.logged.length ? mean(f.logged.map((d) => d.kcal)) : 0;
  if (delta < 0 && !noLog && eaten > f.from_kcal * 1.1) {
    return {
      id: 'follow-target',
      kind: 'tip',
      title: 'Primero sigue tu meta',
      reason: why(
        'Antes de bajarla',
        `Anotaste ${kcal(eaten)} de promedio y tu meta es ${kcal(f.from_kcal)}. Acércate a ella dos semanas y vemos.`,
        ['burke-2011'],
      ),
    };
  }
  const to = moveBy(data, delta);
  if (to === null || Math.abs(to - f.from_kcal) < 90) return null;
  return calories(
    data,
    to,
    // Sin registro no se midió el gasto: se mueve lo mismo que la meta, ya sin el margen que traía.
    maintenance ?? round10(state.maintenance + to - f.from_kcal - marginIn(f.now, state, f.from_kcal)),
    why('Ajuste con tus datos', basis, ['hall-2011', 'burrows-2019']),
  );
}

/** Desde este día los planes nacen con la cuenta afinada. */
const REFINED_ON = '2027-01-01';
/** Se propone en la primera revisión desde entonces y, por si se aplazó, en la que sigue. */
const LAST_OFFER = '2027-01-08';

/**
 * Un plan de antes de afinar la cuenta puede traer calorías de más. Se propone en sus
 * primeras revisiones desde entonces, y si ni su registro ni su báscula dicen ya cómo va.
 */
function recalcRule(data: NutriReviewData, f: Facts): NutriSuggestion | null {
  const { current, state } = data;
  if (!f.losing || state.source !== 'formula' || data.startedOn >= REFINED_ON) return null;
  if (data.lastOn !== null && data.lastOn >= LAST_OFFER) return null;
  if (f.measured || current.waterShift || (f.age >= MIN_DAYS && !settled(data))) return null;
  if (current.adherence === 'little' || current.signs.length || current.strength === 'down') return null;
  if (current.hunger === 'high' || current.energy === 'poor') return null;
  if (f.rate !== null && f.rate < 0.75 * f.expected) return null;
  const now = energyOf({ ...f.now, knownMaintenance: null }).maintenance;
  const delta = caloriesFor(f.now, now, 'formula').kcal - f.from_kcal;
  if (delta > -100) return null;
  const to = moveBy(data, Math.max(-MAX_STEP, delta));
  if (to === null || f.from_kcal - to < 90) return null;
  return {
    ...calories(
      data,
      to,
      now,
      why(
        'Afiné la cuenta de tu gasto',
        `Hoy calculo que gastas ${kcal(now)} al día, y tu meta para bajar ahora deja un margen, porque casi todos anotamos menos de lo que comemos. Tu peso dirá si hay que moverla.`,
        ['dri-2023', 'bajunaid-2025', 'burrows-2019'],
      ),
    ),
    recalculated: true,
  } as NutriSuggestion;
}

// ---------------------------------------------------------------- Consejos

/** Con la proteína aproximada de cada porción. */
const PROTEIN_FOODS: { slug: string; text: string; diet: Diet; allergens: Allergen[] }[] = [
  { slug: 'pollo-pechuga-sin-piel-asada', text: '100 g de pechuga de pollo (unos 31 g)', diet: 'omnivore', allergens: [] },
  { slug: 'atun-agua-lata', text: 'una lata de atún en agua (unos 25 g)', diet: 'pescatarian', allergens: ['fish'] },
  { slug: 'yogur-griego-descremado', text: 'un yogur griego sin grasa de 170 g (unos 17 g)', diet: 'vegetarian', allergens: ['milk', 'lactose'] },
  { slug: 'huevo-entero-crudo', text: 'dos huevos (unos 12 g)', diet: 'vegetarian', allergens: ['egg'] },
  { slug: 'tofu-firme', text: '150 g de tofu firme (unos 25 g)', diet: 'vegan', allergens: ['soy'] },
  { slug: 'lenteja-cocida', text: 'una taza de lentejas (unos 18 g)', diet: 'vegan', allergens: [] },
  { slug: 'frijol-negro-cocido', text: 'una taza de frijoles (unos 15 g)', diet: 'vegan', allergens: [] },
];
const DIETS: Diet[] = ['vegan', 'vegetarian', 'pescatarian', 'omnivore'];

/** Los días de la última semana anotados completos: uno muy bajo está a medias. Hoy no cuenta. */
export const loggedDays = ({ intake, targets, today }: NutriWeekData): IntakeDay[] =>
  intake.filter(
    (d) => d.date >= addDays(today, -7) && d.date < today && d.kcal >= 0.6 * targets.default.kcal,
  );

function proteinTip(data: NutriReviewData): NutriSuggestion | null {
  const { answers, targets } = data;
  const goal = targets.default.proteinG;
  // Con porciones no se le habla en gramos.
  if (answers.tracking === 'portions') return null;
  const days = loggedDays(data);
  if (days.length < 4) return null;
  const average = mean(days.map((d) => d.proteinG));
  if (average >= 0.85 * goal) return null;
  const foods = PROTEIN_FOODS.filter(
    (f) =>
      !answers.noMenu &&
      DIETS.indexOf(f.diet) <= DIETS.indexOf(answers.diet) &&
      !f.allergens.some((a) => answers.allergens.includes(a)) &&
      !answers.excluded.includes(f.slug) &&
      !answers.unavailable.includes(f.slug),
  )
    .slice(0, 2)
    .map((f) => f.text);
  return {
    id: 'protein',
    kind: 'tip',
    title: 'Sube tu proteína',
    reason: why(
      `Te faltan unos ${num(goal - average, 0)} g al día`,
      `En ${days.length} días anotados promediaste ${num(average, 0)} g y tu meta es ${num(goal, 0)} g: faltan ${num(goal - average, 0)} g.${foods.length ? ` Suma ${foods.join(' o ')}.` : ''}`,
      ['morton-2018', 'refalo-2026'],
    ),
  };
}

function dataTip(data: NutriReviewData, f: Facts): NutriSuggestion | null {
  if (f.age < MIN_DAYS) return null;
  const points = data.weights.filter((w) => w.logDate >= f.from && w.logDate <= data.today);
  const missing: string[] = [];
  if (points.length < MIN_WEIGH_INS) {
    missing.push(count(MIN_WEIGH_INS - points.length, 'pesaje', 'pesajes'));
  }
  const days = daysBetween(f.from, f.to) + 1;
  const needed = Math.max(MIN_LOGGED, Math.ceil(days * 0.5)) - f.logged.length;
  if (data.answers.tracking !== 'portions' && needed > 0) {
    missing.push(`${count(needed, 'día', 'días')} de comida anotada completa`);
  }
  if (!missing.length && f.rate !== null) return null;
  const what = missing.length
    ? `Me faltan ${missing.join(' y ')}.`
    : 'Me faltan pesajes repartidos en dos semanas.';
  return {
    id: 'data',
    kind: 'tip',
    title: 'Me faltan datos para ajustar',
    reason: why('Para medir tu gasto', `${what} Con eso puedo comparar lo que comes con tu peso.`),
  };
}

function habitsOf(data: NutriReviewData, f: Facts): NutriSuggestion[] {
  const { current, answers } = data;
  const list: NutriSuggestion[] = [];
  // Si pidió dejar de contar, no se le pide anotar ni sumar gramos.
  const stopCounting = current.signs.some((s) => s === 'binge' || s === 'anxiety');
  const obstacle = current.obstacle === 'none' ? null : current.obstacle;
  const simplify = current.adherence === 'little';
  const quiet = stopCounting || answers.tracking === 'portions';
  /** Si hoy deja de contar, los consejos ya van sin números. */
  const asked = { noMenu: answers.noMenu, tracking: quiet ? ('portions' as const) : answers.tracking };

  if (simplify) {
    const main = obstacle ?? answers.obstacles[0];
    const tip = main && obstacleTip(main, asked);
    const reason = why(
      'Hazlo más fácil',
      tip ? `${tip.title}. ${tip.text}` : 'Elige dos o tres comidas fáciles y repítelas esta semana.',
      tip?.evidence ?? [],
    );
    list.push(
      answers.tracking === 'macros' && !stopCounting
        ? {
            id: 'tracking',
            kind: 'tracking',
            tracking: 'protein',
            title: 'Cuenta solo calorías y proteína',
            reason,
          }
        : { id: 'simplify', kind: 'tip', title: 'Simplifica esta semana', reason },
    );
  }
  if (
    obstacle === 'hunger' &&
    current.hunger === 'high' &&
    answers.meals < 5 &&
    answers.method !== 'time-restricted'
  ) {
    const meals = (answers.meals + 1) as 4 | 5;
    list.push({
      id: 'meals',
      kind: 'meals',
      meals,
      hungry: answers.hungry,
      title: `Reparte en ${meals} comidas`,
      reason: why(
        'Menos tiempo entre comidas',
        `Comiendo lo mismo en el día, pasa de ${answers.meals} a ${meals} comidas para llegar con menos hambre.`,
      ),
    });
  }
  if (!stopCounting) {
    for (const tip of [proteinTip(data), dataTip(data, f)]) if (tip) list.push(tip);
  }
  if (obstacle && !simplify) {
    const { title, text, evidence } = obstacleTip(obstacle, asked);
    list.push({ id: 'obstacle', kind: 'tip', title, reason: why(title, text, evidence) });
  }
  return list;
}

export const WATER_REASON = why(
  'Agua antes de comer',
  'Tomas menos de tu meta y traes mucha hambre. Prueba un vaso o dos (hasta medio litro) antes de tus comidas: a unos les ayuda y a otros no les cambia nada. Si tu médico te limitó los líquidos, sigue su indicación.',
  ['dennis-2010', 'chen-2024'],
);

/** Opcional y solo con mucha hambre: tomar más agua no mueve calorías ni peso por sí solo. */
function waterTip(data: NutriReviewData, f: Facts): NutriSuggestion | null {
  const { answers, current, state, water } = data;
  if (answers.goal !== 'lose' || f.from_kcal > state.maintenance - 100) return null;
  if (current.hunger !== 'high' || !water || water.ml >= 0.7 * water.goalMl) return null;
  // Llenarse de agua para no comer es una señal de riesgo.
  // Con el peso de hoy, no con el que empezó.
  if (noCutFor(f.now) || current.signs.length) return null;
  return { id: 'water', kind: 'tip', title: WATER_REASON.title, reason: WATER_REASON };
}

function keepOf(data: NutriReviewData, f: Facts): NutriSuggestion {
  const facts: string[] = [];
  if (data.state.break) {
    facts.push(
      `Sigue comiendo lo que gastas, unas ${kcal(f.from_kcal)}, hasta el ${longDate(data.state.break.until)}.`,
    );
  } else {
    if (f.rate !== null) {
      facts.push(
        Math.abs(f.rate) < 0.05
          ? 'Tu peso casi no cambió.'
          : `Tu peso ${f.rate < 0 ? 'bajó' : 'subió'} ${kilos(f.rate)} por semana.`,
      );
    } else if (data.weights.length) {
      facts.push(`Tu peso promedio va en ${num(f.weight, 1)} kg.`);
    }
    if (f.logged.length) {
      facts.push(`Anotaste ${kcal(mean(f.logged.map((d) => d.kcal)))} de promedio.`);
    }
    facts.push(`Seguimos con ${kcal(f.from_kcal)}.`);
  }
  return {
    id: 'keep',
    kind: 'keep',
    title: data.state.break ? 'Sigue en tu descanso' : 'Sigue con el plan',
    reason: why('Sin cambios', facts.join(' ')),
  };
}

// ------------------------------------------------------------ Sin números

/** La misma sugerencia para quien no cuenta: en porciones de mano, sin calorías. */
function inPortions(s: NutriSuggestion, data: NutriReviewData, f: Facts): NutriSuggestion {
  if (s.kind === 'keep') {
    const text = data.state.break
      ? `Sigue comiendo así hasta el ${longDate(data.state.break.until)}.`
      : `${f.rate === null ? '' : Math.abs(f.rate) < 0.05 ? 'Tu peso casi no cambió. ' : `Tu peso ${f.rate < 0 ? 'bajó' : 'subió'} ${kilos(f.rate)} por semana. `}Sigue con las mismas porciones.`;
    return { ...s, reason: { ...s.reason, text } };
  }
  if (!('toKcal' in s)) return s;
  const delta = s.toKcal - f.from_kcal;
  const fat = data.answers.method === 'keto' || data.answers.method === 'low-carb';
  const amount = Math.max(1, Math.round(Math.abs(delta) / (fat ? 90 : 120)));
  const portions = fat
    ? `${count(amount, 'pulgar', 'pulgares')} de grasa`
    : `${count(amount, 'puño', 'puños')} de carbohidrato`;
  const step = `${delta < 0 ? 'Quita' : 'Agrega'} ${portions} al día`;
  if (s.id === 'stop') {
    const text = `${delta > 0 ? `${step}. ` : ''}Comes lo que gastas hasta que lo consultes. Cuando quieras volver a bajar, haz tu plan de nuevo.`;
    return { ...s, title: 'Pausa la dieta', reason: { ...s.reason, text } };
  }
  const rate = f.rate === null ? '' : ` Tu peso cambia ${num(f.rate, 2)} kg por semana.`;
  const text = {
    calories:
      s.kind === 'calories' && s.recalculated
        ? `${step}. Afiné la cuenta y ahora dejo un margen, porque casi todos comemos un poco más de lo que creemos. Tu peso dirá si hay que moverlo.`
        : `${step}.${rate} Lo previsto eran ${num(f.expected, 2)} kg por semana.`,
    pace: `${step}: bajas más despacio y con menos hambre.`,
    break: `${step} durante ${count(s.kind === 'break' ? s.weeks : 1, 'semana', 'semanas')}. Esto no baja más grasa: es para el hambre y para que puedas seguir.`,
    resume: 'Terminó tu descanso: vuelve a las porciones que tenías.',
    maintain:
      Math.abs(delta) < 50
        ? 'Sigue con las porciones de hoy para quedarte en tu peso.'
        : `${step} para quedarte en tu peso.`,
  }[s.kind];
  const title = {
    calories: step,
    pace: step,
    break: 'Descansa de la dieta',
    resume: 'Vuelve a tus porciones de antes',
    maintain: s.id === 'thin' ? 'Ahora mantente' : 'Llegaste: ahora mantente',
  }[s.kind];
  return { ...s, title, reason: { ...s.reason, text } };
}

/** De 1 a 4 sugerencias, la más importante primero. */
export function reviewNutrition(data: NutriReviewData): NutriSuggestion[] {
  const f = factsOf(data);
  const list = suggestionsFor(data, f);
  const silent =
    data.answers.tracking === 'portions' || list.some((s) => s.kind === 'tracking' && s.tracking === 'portions');
  return silent ? list.map((s) => inPortions(s, data, f)) : list;
}

function suggestionsFor(data: NutriReviewData, f: Facts): NutriSuggestion[] {
  const consult = consultOf(data, f);
  const list: NutriSuggestion[] = consult ? [consult] : [];
  const { signs } = data.current;
  if (
    signs.some((s) => s === 'binge' || s === 'anxiety') &&
    data.answers.tracking !== 'portions'
  ) {
    list.push({
      id: 'tracking',
      kind: 'tracking',
      tracking: 'portions',
      title: 'Deja de contar por ahora',
      reason: why('Sin números', 'Guíate con porciones de tu mano.', ['roth-2024', 'moody-2025']),
    });
  }

  // Como mucho un cambio de calorías: el primero que aplique.
  const onBreak = data.state.break !== null;
  const rules = onBreak
    ? [stopRule, thinRule, resumeRule]
    : [stopRule, maintainRule, raiseRule, breakRule, paceRule, thinRule, measureRule, recalcRule];
  for (const rule of rules) {
    const found = rule(data, f);
    if (!found) continue;
    // Anotar de menos se confunde con gastar menos: a quien no se le recorta, tampoco por eso.
    // Terminar un descanso o llegar a su peso meta sí: vuelve a comer lo que gasta.
    const settling = found.kind === 'resume' || found.kind === 'maintain';
    if (neverCut(data.answers) && !settling && 'toKcal' in found && found.toKcal < f.from_kcal) continue;
    // Con algo que consultar, nada que sea comer menos.
    if (consult && ('toKcal' in found ? found.toKcal < f.from_kcal : true)) continue;
    list.push(found);
    break;
  }

  const habits = habitsOf(data, f);
  if (onBreak) {
    const stopped = list.some((s) => s.kind === 'maintain');
    if (data.today < data.state.break!.until && !stopped) list.push(keepOf(data, f));
    // En el descanso solo van consejos.
    list.push(...habits.filter((s) => s.kind === 'tip'));
  } else {
    list.push(...habits.filter((s) => !list.some((other) => other.id === s.id)));
  }
  if (!list.length) list.push(keepOf(data, f));
  // Al final: es el primero que cae si no caben.
  const water = consult ? null : waterTip(data, f);
  if (water) list.push(water);
  return list.slice(0, MAX_SUGGESTIONS);
}
