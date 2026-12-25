/**
 * Revisión semanal: propone ajustes con las respuestas y las series.
 * Puro, sin red; nada se aplica sin que la persona lo acepte.
 * La evidencia de cada regla está en docs/evidencia-rutinas.md; los
 * umbrales son criterio práctico.
 */
import type { MuscleGroup } from '../exercises/muscles';
import { LIFT_INCREMENT, LIFT_LABELS } from '../programs/catalog';
import type { MainLift } from '../programs/types';
import { findExercise, liftOf } from './pool';
import type { TrendSession } from './trends';
import type {
  EvidenceId,
  ExerciseTrend,
  Goal,
  PlannerAnswers,
  SessionFeedback,
  SoreArea,
  Suggestion,
  WeeklyAnswers,
  WeeklyData,
} from './types';

export interface NextExercise {
  slug: string;
  name: string;
  lift?: MainLift;
  directGroups: MuscleGroup[];
  alternatives: { slug: string; name: string; loads: SoreArea[] }[];
  loads: SoreArea[];
}

export interface ReviewInput {
  goal: Goal;
  answers: WeeklyAnswers;
  data: WeeklyData;
  plan: PlannerAnswers;
  nextWeek: NextExercise[];
  trainingMax: Partial<Record<MainLift, number>>;
  roundTo: number;
  /** La semana que viene ya baja el volumen en el programa. */
  nextWeekReduced?: boolean;
  /** Fecha local (AAAA-MM-DD), para contar los días hasta la competencia. */
  today?: string;
  /** Días de la semana anterior; sin esto se usa su respuesta de tiempo. */
  previousDays?: { done: number; planned: number };
  /** Slug o levantamiento → semana en que se aceptó su último ajuste. */
  lastAdjusted?: Record<string, number>;
  /** Levantamientos cuya barra subió más lento de lo normal en los videos de la semana. */
  slower?: MainLift[];
}

export const MAX_SUGGESTIONS = 6;

const AREA_LABELS: Record<SoreArea, string> = {
  shoulder: 'hombro',
  elbow: 'codo',
  wrist: 'muñeca',
  'lower-back': 'espalda baja',
  hip: 'cadera',
  knee: 'rodilla',
};

const EPS = 1e-9;

type Draft = { rank: number; suggestion: Suggestion };
type Session = ExerciseTrend['sessions'][number];

const reason = (title: string, text: string, evidence: EvidenceId[] = []) => ({
  title,
  text,
  evidence,
});

const fmt = (value: number) => String(Math.round(value * 100) / 100);

/** Dos sesiones se comparan si ambas tienen 1RM y repeticiones parecidas. */
const comparable = (a: Session, b: Session) =>
  a.estimatedMax !== null &&
  b.estimatedMax !== null &&
  Math.abs(a.reps - b.reps) <= 2;

/** Cambio relativo del 1RM entre las dos últimas sesiones; null si no se puede. */
function lastChange(trend: ExerciseTrend): number | null {
  const [a, b] = trend.sessions.slice(-2);
  if (!b || !comparable(a, b)) return null;
  return b.estimatedMax! / a.estimatedMax! - 1;
}

/** Sin moverse más de 1 % en las tres últimas; null si faltan datos. */
function stalled(trend: ExerciseTrend): boolean | null {
  const last = trend.sessions.slice(-3);
  if (last.length < 3 || !last.every((s) => comparable(last[0], s))) return null;
  return last.every(
    (s) => Math.abs(s.estimatedMax! / last[0].estimatedMax! - 1) <= 0.01 + EPS,
  );
}

/**
 * Las dos últimas sesiones posteriores al último ajuste. `high` y `low` son
 * la menor y la mayor diferencia de RIR: así cada sesión pasa el umbral.
 * Sin los datos de lo previsto no se da por cumplido nada.
 */
function lastTwo(trend: ExerciseTrend | undefined, after: number | undefined) {
  const all = (trend?.sessions ?? []) as Array<Session & Partial<TrendSession>>;
  const sessions = all
    .filter((s) => after === undefined || (s.week ?? -Infinity) > after)
    .slice(-2);
  if (sessions.length < 2) return null;
  const [a, b] = sessions;
  const known = a.rirGap !== null && b.rirGap !== null;
  const unfinished = (s: (typeof sessions)[number]) =>
    s.completedSets < s.plannedSets || s.repsShort === true;
  return {
    high: known ? Math.min(a.rirGap!, b.rirGap!) : null,
    low: known ? Math.max(a.rirGap!, b.rirGap!) : null,
    met: sessions.every(
      (s) =>
        s.completedSets >= s.plannedSets &&
        s.repsShort === false &&
        s.lighter === false,
    ),
    missed: sessions.every(unfinished),
    lighter: sessions.every((s) => s.lighter === true),
    kgShort: Math.min(...sessions.map((s) => s.kgShort ?? Infinity)),
  };
}

/** Puesta a punto: las dos últimas semanas antes de competir. */
export function isTaper({
  goal,
  data,
  plan,
  today,
}: Pick<ReviewInput, 'goal' | 'plan' | 'today'> & {
  data: Pick<WeeklyData, 'week' | 'weeksTotal'>;
}): boolean {
  if (goal !== 'powerlifting') return false;
  if (data.week >= data.weeksTotal - 2) return true;
  const meet = plan.powerlifting?.meetDate;
  if (!meet || !today) return false;
  const days = (Date.parse(meet) - Date.parse(today)) / 86_400_000;
  return days >= 0 && days <= 14;
}

function deloadSignals({ answers, data, slower = [] }: ReviewInput) {
  const found: string[] = [];
  if (answers.recovery === 'poor') found.push('te recuperas mal');
  if (answers.sleep === 'poor') found.push('duermes mal');
  if (answers.motivation === 'low') found.push('traes poca motivación');
  if (new Set(answers.stillSore).size >= 2) {
    found.push(`${new Set(answers.stillSore).size} músculos siguen adoloridos`);
  }
  const drops = data.trends.filter((t) => {
    const change = lastChange(t);
    return change !== null && change <= -0.02 + EPS;
  }).length;
  if (drops >= 2) found.push(`bajó tu 1RM estimado en ${drops} ejercicios`);
  if (slower.length > 0) {
    const lifts = slower.map((lift) => LIFT_LABELS[lift].toLowerCase()).join(' y ');
    found.push(`en tus videos la barra subió más lento en ${lifts}`);
  }
  let score = found.length;
  if (data.weeksSinceDeload >= 6) {
    score += 0.5;
    found.push(`llevas ${data.weeksSinceDeload} semanas sin descargar`);
  }
  return { score, found };
}

/** Zonas con molestia de 3 o más, y si ameritan consulta. */
function painAreas({ answers, data }: ReviewInput) {
  const levels = new Map<SoreArea, number>();
  for (const { area, level } of answers.pain) {
    levels.set(area, Math.max(level, levels.get(area) ?? 0));
  }
  return [...levels]
    .filter(([, level]) => level >= 3)
    .map(([area, level]) => {
      const repeated =
        level >= 4 &&
        (data.previous?.pain.some((p) => p.area === area && p.level >= 4) ??
          false);
      return { area, level, consult: level >= 7 || repeated };
    });
}

function uniqueBySlug(exercises: NextExercise[]): NextExercise[] {
  return [...new Map(exercises.map((e) => [e.slug, e])).values()];
}

/** Series directas semanales, según la última sesión de cada ejercicio. */
function weeklySets(input: ReviewInput, group: MuscleGroup): number {
  return input.nextWeek
    .filter((e) => e.directGroups.includes(group))
    .reduce((total, e) => {
      const trend = input.data.trends.find((t) => t.slug === e.slug);
      return total + (trend?.sessions.at(-1)?.completedSets ?? 0);
    }, 0);
}

export function reviewWeek(input: ReviewInput): Suggestion[] {
  const { goal, answers, data, plan, nextWeek, trainingMax } = input;
  const drafts: Draft[] = [];
  const add = (rank: number, suggestion: Suggestion) =>
    drafts.push({ rank, suggestion });
  const exercises = uniqueBySlug(nextWeek);
  const trendOf = (slug: string) => data.trends.find((t) => t.slug === slug);
  const taper = isTaper(input);
  const groups = [...new Set(exercises.flatMap((e) => e.directGroups))];

  // Dolor
  const pains = painAreas(input);
  const painful = new Set(pains.map((p) => p.area));
  const severe = new Set(pains.filter((p) => p.consult).map((p) => p.area));
  const hurts = (e: NextExercise) => e.loads.some((a) => painful.has(a));
  const unknown = (e: NextExercise) => !e.loads.length && !findExercise(e.slug);
  /** Con molestia no se sube lo que la carga ni lo que no se sabe qué carga. */
  const risky = (e: NextExercise) =>
    hurts(e) || (painful.size > 0 && unknown(e));
  const swapped = new Set<string>();
  const taken = new Set(exercises.map((e) => e.slug));
  const unsolved: NextExercise[] = [];
  for (const exercise of exercises.filter(hurts)) {
    const zones = exercise.loads
      .filter((a) => painful.has(a))
      .map((a) => AREA_LABELS[a])
      .join(' y ');
    const other = exercise.alternatives.find(
      (a) => !taken.has(a.slug) && !a.loads.some((l) => painful.has(l)),
    );
    if (!other) {
      unsolved.push(exercise);
      continue;
    }
    taken.add(other.slug);
    swapped.add(exercise.slug);
    add(exercise.loads.some((a) => severe.has(a)) ? 0.5 : 1, {
      id: `swap:${exercise.slug}`,
      kind: 'swap',
      slug: exercise.slug,
      toSlug: other.slug,
      toName: other.name,
      title: `Cambia ${exercise.name} por ${other.name}`,
      reason: reason(
        'Para no cargar la molestia',
        `${exercise.name} carga la zona: ${zones}. ${other.name} no.`,
      ),
    });
  }
  if (severe.size) {
    const detail = pains
      .filter((p) => p.consult)
      .map((p) => `${AREA_LABELS[p.area]} (${p.level}/10)`)
      .join(', ');
    const names = unsolved
      .filter((e) => e.loads.some((a) => severe.has(a)))
      .map((e) => e.name);
    const skip = names.length ? ` Sin alternativa: sáltate ${names.join(', ')}.` : '';
    add(0, {
      id: 'consult',
      kind: 'consult',
      title: 'Consulta a un profesional de salud',
      reason: reason(
        'Molestia alta o repetida',
        `Marcaste ${detail}. La app no diagnostica: que te revisen antes de cargar la zona.${skip}`,
      ),
    });
  }
  const unmapped = exercises.filter(unknown).map((e) => e.name);
  for (const { area, level } of pains.filter((p) => !p.consult)) {
    const stuck = unsolved.filter((e) => e.loads.includes(area)).map((e) => e.name);
    const covered = exercises.some(
      (e) => swapped.has(e.slug) && e.loads.includes(area),
    );
    if (covered && !stuck.length && !unmapped.length) continue;
    const names = [...stuck, ...unmapped];
    add(1, {
      id: `keep:pain:${area}`,
      kind: 'keep',
      title: `Cuida la molestia: ${AREA_LABELS[area]}`,
      reason: reason(
        `Molestia ${level}/10`,
        `${names.length ? `En ${names.join(', ')}: baja` : 'Si un ejercicio molesta, baja'} el peso, acorta el recorrido o sáltalo; si sigue la próxima semana, consulta.`,
      ),
    });
  }

  // Descarga
  const signals = deloadSignals(input);
  const deload =
    signals.score >= 2 &&
    !taper &&
    !input.nextWeekReduced &&
    data.week < data.weeksTotal;
  if (deload) {
    add(2, {
      id: 'deload',
      kind: 'deload',
      title: 'Haz una semana de descarga',
      reason: reason(
        'Señales de fatiga',
        `Porque ${signals.found.join(', ')}: la mitad de series, con 10 % menos de peso y más reserva; si no tienes peso previsto, el mismo de la semana pasada con 2 repeticiones menos. Se hace cuando hace falta: los ensayos no ven ventaja en programarla siempre.`,
        ['coleman-2024', 'deload-2026'],
      ),
    });
  }
  const canRaise = !deload && !taper;
  const slow = new Set(input.slower);

  // Máximos en powerlifting
  const adjusted = input.lastAdjusted ?? {};
  if (goal === 'powerlifting') {
    const liftFor = (e: NextExercise) => e.lift ?? liftOf(e.slug);
    const lifts = [
      ...new Set(exercises.flatMap((e) => liftFor(e) ?? [])),
    ];
    for (const lift of lifts) {
      const from = trainingMax[lift];
      const sumo = plan.powerlifting?.deadliftStyle === 'sumo';
      const main = lift === 'deadlift' && sumo ? 'sumo-deadlift' : lift;
      const own = exercises.filter((e) => liftFor(e) === lift);
      const slug =
        own.find((e) => e.slug === main)?.slug ??
        own.find((e) => liftOf(e.slug) === lift)?.slug;
      if (!from || !slug || swapped.has(slug)) continue;
      const recent = lastTwo(trendOf(slug), adjusted[lift]);
      if (!recent) continue;
      const { high, low, met, lighter } = recent;
      // Dejar una serie con reserva de sobra es falta de tiempo, no de fuerza.
      const missed = recent.missed && !(high !== null && high >= 1.5 - EPS);
      const name = LIFT_LABELS[lift];
      const heavy = low !== null && low <= -1.5 + EPS;
      // Un salto de discos de diferencia no es señal de nada.
      const behind =
        lighter && recent.kgShort > input.roundTo + EPS && low !== null && low <= EPS;
      if (heavy || missed || behind) {
        const percent =
          (heavy && missed) || (low !== null && low <= -2.5) ? 5 : 2.5;
        const to = from - Math.round((from * percent) / 100 / 0.5) * 0.5;
        const why = missed
          ? 'No completaste las series o repeticiones previstas en tus 2 últimas sesiones'
          : lighter
            ? 'Levantaste menos del peso previsto en tus 2 últimas sesiones y sin reserva de sobra'
            : 'En 2 sesiones tu reserva quedó abajo de lo previsto';
        add(3, {
          id: `max:${lift}`,
          kind: 'max',
          lift,
          fromKg: from,
          toKg: to,
          title: `Baja el máximo de ${name} a ${fmt(to)} kg`,
          reason: reason(
            'Carga por encima de tu nivel actual',
            `${why}: de ${fmt(from)} a ${fmt(to)} kg.`,
            ['hickmott-2022', 'halperin-2022'],
          ),
        });
        continue;
      }
      if (lighter) {
        add(3, {
          id: `keep:max:${lift}`,
          kind: 'keep',
          title: `Mantén el máximo de ${name}`,
          reason: reason(
            'Primero el peso previsto',
            `Levantaste menos del peso previsto en tus 2 últimas sesiones: seguimos en ${fmt(from)} kg.`,
          ),
        });
        continue;
      }
      // Separar las subidas 2 semanas deja el acumulado de 4 en 5 %.
      const soon =
        adjusted[lift] !== undefined && data.week - adjusted[lift] < 2;
      // El video manda: si la barra subió más lento, la reserva que anotó engaña.
      if (!canRaise || soon || own.some(risky) || !met || slow.has(lift)) continue;
      if (high === null || high < 1.5 - EPS) continue;
      const step =
        Math.floor(
          Math.min(LIFT_INCREMENT[lift], from * 0.025) / 0.5 + EPS,
        ) * 0.5;
      if (step <= 0) continue;
      const to = from + step;
      add(5, {
        id: `max:${lift}`,
        kind: 'max',
        lift,
        fromKg: from,
        toKg: to,
        title: `Sube el máximo de ${name} a ${fmt(to)} kg`,
        reason: reason(
          'Te está sobrando',
          `Cumpliste series, repeticiones y peso, y te sobraron ${fmt(high)} repeticiones o más de lo previsto en cada una de 2 sesiones: de ${fmt(from)} a ${fmt(to)} kg.`,
          ['hickmott-2022', 'halperin-2022'],
        ),
      });
    }
  }

  // Carga en hipertrofia
  if (goal === 'hypertrophy') {
    for (const exercise of exercises) {
      if (swapped.has(exercise.slug)) continue;
      const recent = lastTwo(trendOf(exercise.slug), adjusted[exercise.slug]);
      if (!recent) continue;
      const { high, low, met, lighter } = recent;
      const up = high !== null && high >= 1.5 - EPS;
      const down = low !== null && low <= -1.5 + EPS;
      if (up && lighter) {
        add(3, {
          id: `keep:load:${exercise.slug}`,
          kind: 'keep',
          title: `Mantén el peso en ${exercise.name}`,
          reason: reason(
            'Primero el peso previsto',
            'Levantaste menos del peso previsto en tus 2 últimas sesiones: llega a ese peso antes de subir.',
          ),
        });
        continue;
      }
      const lift = exercise.lift ?? liftOf(exercise.slug);
      if (!down && !(up && met && !deload && !risky(exercise) && !(lift && slow.has(lift)))) continue;
      const percent = down ? -5 : high! >= 2.5 ? 5 : 2.5;
      add(down ? 3 : 5, {
        id: `load:${exercise.slug}`,
        kind: 'load',
        slug: exercise.slug,
        percent,
        title: `${down ? 'Baja' : 'Sube'} ${fmt(Math.abs(percent))} % en ${exercise.name}`,
        reason: reason(
          down ? 'Vas muy al límite' : 'Te está sobrando',
          `En cada una de 2 sesiones tu reserva quedó ${fmt(Math.abs(down ? low! : high!))} repeticiones o más ${down ? 'abajo' : 'arriba'} de lo previsto.`,
          ['hickmott-2022', 'halperin-2022'],
        ),
      });
    }
  }

  // Menos series donde siguen adoloridos
  const lowered = new Set<MuscleGroup>();
  if (!deload && answers.recovery !== 'good') {
    for (const group of groups.filter((g) => answers.stillSore.includes(g))) {
      lowered.add(group);
      add(6, {
        id: `sets:${group}`,
        kind: 'sets',
        group,
        delta: -2,
        title: `Quita 2 series de ${group}`,
        reason: reason(
          'Aún no se recupera',
          `Llegaste con ${group} adolorido y tu recuperación no es buena: 2 series menos por semana.`,
        ),
      });
    }
  }

  // Tiempo
  if (!answers.timeOk && !deload) {
    const protect = new Set<MuscleGroup>(
      goal === 'hypertrophy'
        ? plan.priorities
        : exercises.flatMap((e) => (e.lift ? e.directGroups : [])),
    );
    // 0 = sin registro; con datos, no se baja de 4 series semanales.
    const target = groups
      .filter((g) => !protect.has(g) && !lowered.has(g))
      .map((group) => ({ group, sets: weeklySets(input, group) }))
      .filter((c) => c.sets === 0 || c.sets >= 6)
      .sort((a, b) => b.sets - a.sets)[0];
    const tip =
      'Haz superseries con músculos opuestos: ahorran tiempo con resultados similares, aunque se sienten más duras.';
    if (target) {
      add(4, {
        id: `sets:${target.group}`,
        kind: 'sets',
        group: target.group,
        delta: -2,
        title: `Quita 2 series de ${target.group}`,
        reason: reason(
          'No te alcanzó el tiempo',
          `${target.group} no es tu prioridad: 2 series menos por semana. ${tip}`,
          ['iversen-2021', 'superset-2025'],
        ),
      });
    } else {
      add(4, {
        id: 'keep:time',
        kind: 'keep',
        title: 'Ahorra tiempo con superseries',
        reason: reason('No te alcanzó el tiempo', tip, ['superset-2025']),
      });
    }
  }

  // Menos días
  const low = (done: number, planned: number) =>
    planned > 0 && done / planned < 0.6 - EPS;
  const lowBefore = input.previousDays
    ? low(input.previousDays.done, input.previousDays.planned)
    : data.previous?.timeOk === false;
  const fewDays = low(data.doneDays, data.plannedDays) && lowBefore;
  if (fewDays && plan.daysPerWeek > 2) {
    const days = (plan.daysPerWeek - 1) as PlannerAnswers['daysPerWeek'];
    add(4, {
      id: 'days',
      kind: 'days',
      daysPerWeek: days,
      title: `Pasa a ${days} días por semana`,
      reason: reason(
        'Un plan que sí puedas cumplir',
        `Hiciste ${data.doneDays} de ${data.plannedDays} días y la semana anterior también te quedaste corto. Prueba con ${days}.`,
        goal === 'hypertrophy' ? ['schoenfeld-2019'] : [],
      ),
    });
  }

  // Más series donde hay estancamiento
  if (
    canRaise &&
    !input.nextWeekReduced &&
    !fewDays &&
    answers.timeOk &&
    answers.recovery === 'good' &&
    pains.length === 0
  ) {
    const priority = (g: MuscleGroup) => (plan.priorities.includes(g) ? 0 : 1);
    const candidates = groups
      .filter((g) => !answers.stillSore.includes(g))
      .filter((group) => {
        const states = exercises
          .filter((e) => e.directGroups.includes(group))
          .map((e) => trendOf(e.slug))
          .flatMap((t) => (t ? [stalled(t)] : []))
          .filter((s) => s !== null);
        return states.length > 0 && states.every(Boolean);
      })
      .map((group) => {
        const current = weeklySets(input, group);
        return {
          group,
          current,
          delta: Math.min(2, Math.floor(current * 0.3 + EPS)),
        };
      })
      .filter((c) => c.delta > 0)
      .sort((a, b) => priority(a.group) - priority(b.group))
      .slice(0, 2);
    for (const { group, current, delta } of candidates) {
      add(6, {
        id: `sets:${group}`,
        kind: 'sets',
        group,
        delta,
        title: `Suma ${delta} ${delta === 1 ? 'serie' : 'series'} de ${group}`,
        reason: reason(
          'Llevas 3 sesiones sin avanzar',
          `Haces unas ${current} series de ${group} por semana; prueba con ${current + delta}. Más volumen no siempre es mejor: si no ayuda, regresa.`,
          ['pelland-2026', 'volume-increase-2025'],
        ),
      });
    }
  }

  if (drafts.length === 0) {
    const enough = data.trends.some((t) => t.sessions.length >= 2);
    const up = data.trends.filter((t) => (lastChange(t) ?? 0) > 0.01).length;
    const good = [`Hiciste ${data.doneDays} de ${data.plannedDays} días.`];
    if (!enough) good.push('Aún faltan sesiones para ajustar cargas.');
    else if (up) good.push(`Subió tu 1RM estimado en ${up} de tus ejercicios.`);
    else if (signals.score < 2) {
      good.push('Con tus registros no hace falta cambiar nada.');
    }
    if (signals.score >= 2) {
      good.push(
        `Hay fatiga (${signals.found.join(', ')}), pero no añado descarga tan cerca del final o de una semana ligera.`,
      );
    }
    add(7, {
      id: 'keep',
      kind: 'keep',
      title: 'Sigue con el plan',
      reason: reason('Sin cambios', good.join(' ')),
    });
  }

  // Lo de dolor (rango 1 o menor) sale completo aunque pase del máximo.
  const sorted = drafts.sort((a, b) => a.rank - b.rank);
  const pain = sorted.filter((d) => d.rank <= 1);
  const rest = sorted.filter((d) => d.rank > 1);
  return [...pain, ...rest.slice(0, Math.max(0, MAX_SUGGESTIONS - pain.length))].map(
    (d) => d.suggestion,
  );
}

/** Texto breve al terminar un entreno; null si no hay nada que decir. */
export function sessionFeedbackHint(feedback: SessionFeedback): string | null {
  const { effort, energy, pain } = feedback;
  if (pain && pain.level >= 7) {
    return `Molestia fuerte en ${AREA_LABELS[pain.area]} (${pain.level}/10): no la cargues y consulta a un profesional de salud.`;
  }
  if (pain && pain.level >= 3) {
    return `Anotado: ${AREA_LABELS[pain.area]} ${pain.level}/10. Si vuelve a molestar, cambia el ejercicio.`;
  }
  if (effort === 'hard' && energy === 'poor') {
    return 'Día pesado y con poca energía: cuida el sueño y la comida antes del siguiente.';
  }
  if (energy === 'poor') return 'Poca energía hoy: descansa bien antes del siguiente.';
  if (effort === 'hard') return 'Sesión dura: deja alguna repetición en reserva.';
  if (effort === 'easy') {
    return 'Se sintió ligero: si te sobraron 2 repeticiones o más, sube un poco la próxima.';
  }
  return null;
}
