/**
 * Revisión semanal: propone ajustes con las respuestas y las series.
 * Puro, sin red; nada se aplica sin que la persona lo acepte.
 * La evidencia de cada regla está en docs/evidencia-rutinas.md; los
 * umbrales son criterio práctico.
 */
import type { MuscleGroup } from '../exercises/muscles';
import { LIFT_INCREMENT, LIFT_LABELS } from '../programs/catalog';
import type { MainLift } from '../programs/types';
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

/** Las dos últimas sesiones con RIR, y su diferencia media. */
function lastTwo(trend: ExerciseTrend | undefined) {
  const sessions = trend?.sessions.slice(-2) ?? [];
  if (sessions.length < 2) return null;
  const [a, b] = sessions;
  const gap =
    a.rirGap === null || b.rirGap === null ? null : (a.rirGap + b.rirGap) / 2;
  return { sessions, gap };
}

/** Puesta a punto: las dos últimas semanas antes de competir. */
function isTaper({ goal, data, plan, today }: ReviewInput): boolean {
  if (goal !== 'powerlifting') return false;
  if (data.week >= data.weeksTotal - 2) return true;
  const meet = plan.powerlifting?.meetDate;
  if (!meet || !today) return false;
  const days = (Date.parse(meet) - Date.parse(today)) / 86_400_000;
  return days >= 0 && days <= 14;
}

function deloadSignals({ answers, data }: ReviewInput) {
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
  const notes: string[] = [];
  const exercises = uniqueBySlug(nextWeek);
  const trendOf = (slug: string) => data.trends.find((t) => t.slug === slug);
  const taper = isTaper(input);
  const groups = [...new Set(exercises.flatMap((e) => e.directGroups))];

  // Dolor
  const pains = painAreas(input);
  const painful = new Set(pains.map((p) => p.area));
  const severe = new Set(pains.filter((p) => p.consult).map((p) => p.area));
  const hurts = (e: NextExercise) => e.loads.some((a) => painful.has(a));
  const swapped = new Set<string>();
  const taken = new Set(exercises.map((e) => e.slug));
  const unsolved: string[] = [];
  for (const exercise of exercises.filter(hurts)) {
    const zones = exercise.loads
      .filter((a) => painful.has(a))
      .map((a) => AREA_LABELS[a])
      .join(' y ');
    const other = exercise.alternatives.find(
      (a) => !taken.has(a.slug) && !a.loads.some((l) => painful.has(l)),
    );
    if (!other) {
      unsolved.push(`${exercise.name} (${zones})`);
      continue;
    }
    taken.add(other.slug);
    swapped.add(exercise.slug);
    add(exercise.loads.some((a) => severe.has(a)) ? 1 : 3, {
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
    const skip = unsolved.length
      ? ` Sin alternativa: sáltate ${unsolved.join(', ')}.`
      : '';
    add(0, {
      id: 'consult',
      kind: 'consult',
      title: 'Consulta a un profesional de salud',
      reason: reason(
        'Molestia alta o repetida',
        `Marcaste ${detail}. La app no diagnostica: que te revisen antes de cargar la zona.${skip}`,
      ),
    });
  } else if (unsolved.length) {
    notes.push(
      `Sin alternativa para ${unsolved.join(', ')}: baja el peso o sáltalo si molesta.`,
    );
  }

  // Descarga
  const signals = deloadSignals(input);
  const deload =
    signals.score >= 2 &&
    !taper &&
    !input.nextWeekReduced &&
    data.week < data.weeksTotal;
  if (deload) {
    const load =
      data.weeksSinceDeload === 0 ? 'con 10 % menos de peso' : 'con el mismo peso';
    add(2, {
      id: 'deload',
      kind: 'deload',
      title: 'Haz una semana de descarga',
      reason: reason(
        'Señales de fatiga',
        `Porque ${signals.found.join(', ')}: la mitad de series, ${load} y 2 repeticiones más en reserva. Se hace cuando hace falta: los ensayos no ven ventaja en programarla siempre.`,
        ['coleman-2024', 'deload-2026'],
      ),
    });
  }
  const canRaise = !deload && !taper;

  // Máximos en powerlifting
  if (goal === 'powerlifting') {
    const lifts = [
      ...new Set(nextWeek.flatMap((e) => (e.lift ? [e.lift] : []))),
    ];
    for (const lift of lifts) {
      const from = trainingMax[lift];
      const recent = lastTwo(trendOf(lift));
      if (!from || !recent || swapped.has(lift)) continue;
      const { gap, sessions } = recent;
      const missed = sessions.every((s) => s.completedSets < s.plannedSets);
      const heavy = gap !== null && gap <= -1.5 + EPS;
      const name = LIFT_LABELS[lift];
      if (heavy || missed) {
        const percent =
          (heavy && missed) || (gap !== null && gap <= -2.5) ? 5 : 2.5;
        const to = from - Math.round((from * percent) / 100 / 0.5) * 0.5;
        const why = missed
          ? 'No completaste las series en tus 2 últimas sesiones'
          : `En 2 sesiones tu reserva quedó ${fmt(-gap!)} repeticiones abajo de lo previsto`;
        add(4, {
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
      const complete = sessions.every((s) => s.completedSets >= s.plannedSets);
      const loadsPain = exercises.some((e) => e.lift === lift && hurts(e));
      if (!canRaise || loadsPain || !complete) continue;
      if (gap === null || gap < 1.5 - EPS) continue;
      const step =
        Math.floor(
          Math.min(LIFT_INCREMENT[lift], from * 0.025) / 0.5 + EPS,
        ) * 0.5;
      if (step <= 0) continue;
      const to = from + step;
      add(8, {
        id: `max:${lift}`,
        kind: 'max',
        lift,
        fromKg: from,
        toKg: to,
        title: `Sube el máximo de ${name} a ${fmt(to)} kg`,
        reason: reason(
          'Te está sobrando',
          `Completaste todo y te sobraron ${fmt(gap)} repeticiones más de lo previsto en 2 sesiones: de ${fmt(from)} a ${fmt(to)} kg.`,
          ['hickmott-2022', 'halperin-2022'],
        ),
      });
    }
  }

  // Carga en hipertrofia
  if (goal === 'hypertrophy') {
    for (const exercise of exercises) {
      if (swapped.has(exercise.slug)) continue;
      const gap = lastTwo(trendOf(exercise.slug))?.gap ?? null;
      if (gap === null || Math.abs(gap) < 1.5 - EPS) continue;
      const up = gap > 0;
      if (up && (deload || hurts(exercise))) continue;
      const percent = up ? (gap >= 2.5 ? 5 : 2.5) : -5;
      add(up ? 9 : 5, {
        id: `load:${exercise.slug}`,
        kind: 'load',
        slug: exercise.slug,
        percent,
        title: `${up ? 'Sube' : 'Baja'} ${fmt(Math.abs(percent))} % en ${exercise.name}`,
        reason: reason(
          up ? 'Te está sobrando' : 'Vas muy al límite',
          `En 2 sesiones tu reserva quedó ${fmt(Math.abs(gap))} repeticiones ${up ? 'arriba' : 'abajo'} de lo previsto.`,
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
      add(7, {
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
      add(7, {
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
    add(7, {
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
      add(10, {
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
    add(11, {
      id: 'keep',
      kind: 'keep',
      title: 'Sigue con el plan',
      reason: reason('Sin cambios', [...good, ...notes].join(' ')),
    });
  }

  return drafts
    .sort((a, b) => a.rank - b.rank)
    .slice(0, MAX_SUGGESTIONS)
    .map((d) => d.suggestion);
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
