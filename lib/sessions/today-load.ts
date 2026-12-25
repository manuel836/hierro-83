/**
 * El peso del día en el entreno: qué video dice cómo viene y cuánto cambiarían las series que
 * faltan. Lo que la persona elige se queda en el teléfono y solo cambia lo que se le sugiere hoy: ni
 * su programa ni lo guardado se tocan.
 */
import { num } from '../format';
import { speedText } from '../technique/compare';
import type { TechniqueEvidenceId } from '../technique/evidence';
import type { LoggedSet } from '../technique/log';
import { howToday, type TodayState } from '../technique/today';
import type { SessionDetail, SetRow } from './store';

/** 5 % menos (Orange 2020). Hacia arriba, la mitad: equivocarse subiendo cuesta más. */
const CHANGE: Partial<Record<Reading['kind'], number>> = { slower: -0.05, faster: 0.025 };
/** Desde la tercera serie manda el cansancio de hoy, no cómo venía. */
const FRESH = 2;
/** Los tres levantamientos son con barra. */
const STEP_KG = 2.5;
/** Con pesos ligeros un escalón cambia de más. */
const MOST = 0.1;

export interface Reading extends Omit<TodayState, 'kind'> {
  /** `tired`: la serie que grabó ya no era de las primeras. */
  kind: TodayState['kind'] | 'tired';
  analysisId: string;
  /** Qué serie de trabajo fue: 1, 2, 3… */
  number: number;
  /** −0.05, 0.025 o 0. */
  change: number;
}

type Workout = Pick<SessionDetail, 'sets' | 'exercises'>;

const plannedSets = (session: Workout, exerciseId: string) =>
  session.exercises.find((row) => row.exercise_id === exerciseId);

/** Las series de trabajo de ese ejercicio, en orden. */
const workSets = (session: Workout, exerciseId: string): SetRow[] =>
  session.sets
    .filter((set) => set.exercise_id === exerciseId && !set.is_warmup)
    .sort((a, b) => a.set_index - b.set_index);

/** null: hoy no grabó ese ejercicio, o es semana de descarga. */
export function readToday(session: Workout, exerciseId: string, log: LoggedSet[]): Reading | null {
  if (plannedSets(session, exerciseId)?.planned_sets?.some((set) => set.deload)) return null;
  const filmed = workSets(session, exerciseId).flatMap((set, i) => {
    const analysis = set.set_type === 'drop' ? null : log.find((one) => one.setClientId === set.client_id);
    return analysis ? [{ analysis, number: i + 1 }] : [];
  });
  if (!filmed.length) return null;
  const fresh = filmed.filter(({ number }) => number <= FRESH);
  if (!fresh.length) {
    const { analysis, number } = filmed[0];
    return { kind: 'tired', diff: null, days: 0, analysisId: analysis.clientId, number, change: 0 };
  }
  // La más pesada; con el mismo peso, la última.
  const { analysis, number } = fresh.reduce((best, one) =>
    (one.analysis.kg ?? 0) >= (best.analysis.kg ?? 0) ? one : best,
  );
  const state = howToday(analysis, log);
  return { ...state, analysisId: analysis.clientId, number, change: CHANGE[state.kind] ?? 0 };
}

/** El peso cambiado, en discos que existan: siempre se mueve al menos un escalón. */
export function tuneLoad(kg: number, change: number): number {
  if (!change) return kg;
  const near = Math.round((kg * (1 + change)) / STEP_KG) * STEP_KG;
  const moved = change < 0 ? Math.min(near, kg - STEP_KG) : Math.max(near, kg + STEP_KG);
  return Math.abs(moved - kg) > kg * MOST ? kg : moved;
}

/**
 * «Bajar a 132.5 kg», o «Bajar 5 %» si lo que falta lleva pesos distintos. null: no queda qué cambiar
 * o ya se cambió hoy, porque su fuerza no varía más que eso de un día a otro.
 */
export function offerText(
  session: Workout,
  exerciseId: string,
  { change }: Pick<Reading, 'change'>,
  choice?: Choice,
): string | null {
  if (!change || choice?.change) return null;
  const work = workSets(session, exerciseId);
  const exercise = plannedSets(session, exerciseId);
  const planned = exercise?.planned_sets ?? [];
  const target = planned.length || exercise?.target_sets || 0;
  if (target > 0 && work.length >= target) return null;
  const marked = planned.slice(work.length).flatMap((set) => set.weightKg ?? []);
  const last = work.filter((set) => set.set_type !== 'drop').at(-1);
  const left = marked.length ? marked : last ? [last.weight_kg] : [];
  const moved = [...new Set(left)].filter((kg) => tuneLoad(kg, change) !== kg);
  if (!moved.length) return null;
  const verb = change < 0 ? 'Bajar' : 'Subir';
  return moved.length === 1
    ? `${verb} a ${num(tuneLoad(moved[0], change))} kg`
    : `${verb} ${num(Math.abs(change) * 100)} %`;
}

/** Lo que se le dice, con sus estudios. */
export function readingText({ kind, diff, days, number }: Reading): {
  title: string;
  text: string;
  evidence: TechniqueEvidenceId[];
} {
  const speed = `${speedText(Math.abs(diff ?? 0))} m/s`;
  const studies: TechniqueEvidenceId[] = ['orange-2022', 'orange-2020', 'banyard-2017', 'martinez-cava-2020'];
  switch (kind) {
    case 'slower':
      return {
        title: 'Hoy vienes más lento',
        text: `Subiste ${speed} más lento que lo normal en ti con este peso. Tu programa no cambia: solo lo que falta hoy.`,
        evidence: studies,
      };
    case 'faster':
      return {
        title: 'Hoy vienes más fuerte',
        text: `Subiste ${speed} más rápido que lo normal en ti con este peso. Si te sientes bien, sube un poco en lo que falta.`,
        evidence: studies,
      };
    case 'usual':
      return {
        title: 'Vienes como siempre',
        text: 'La diferencia no pasa del error de medir: sigue con tu plan.',
        evidence: studies,
      };
    case 'doubtful':
      return {
        title: 'Es demasiada diferencia',
        text: `Subiste ${speed} más rápido que lo normal en ti. En un solo día es más fácil que falle la medida: sigue con tu plan.`,
        evidence: ['banyard-2017'],
      };
    case 'unmeasured':
      return {
        title: 'No pude medir tu velocidad',
        text: 'Ninguna repetición se midió bien. Revisa que el disco se vea completo en toda la serie.',
        evidence: [],
      };
    case 'light':
      return {
        title: 'Con este peso no se sabe',
        text: 'Para decirte cómo vienes hace falta una serie más pesada.',
        evidence: [],
      };
    case 'tired':
      return {
        title: `Esta ya fue tu serie ${number}`,
        text: 'Para saber cómo vienes, graba una de las dos primeras: después manda el cansancio de hoy.',
        evidence: [],
      };
    case 'few':
      return {
        title: 'Todavía no sé cómo vienes',
        text:
          days === 0
            ? 'Es tu primer día grabado con un peso parecido. Al tercero te lo digo.'
            : 'Ya llevas dos días grabados con un peso parecido. A la próxima te lo digo.',
        evidence: [],
      };
  }
}

/** Lo que eligió para un ejercicio. `change` 0: prefirió dejarlo igual. */
export interface Choice {
  /** El video con el que se le preguntó: uno nuevo vuelve a preguntar. */
  analysisId: string;
  change: number;
  /** Las series de antes no llevan el cambio. */
  at: string;
}
export type Choices = Record<string, Choice>;

const KEY = 'h83-hoy';

/** Solo las del entreno en curso. */
export function readChoices(sessionId: string): Choices {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { sessionId?: string; choices?: Choices } | null;
    return kept?.sessionId === sessionId ? (kept.choices ?? {}) : {};
  } catch {
    return {};
  }
}

export function keepChoices(sessionId: string, choices: Choices): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ sessionId, choices }));
  } catch {
    // Sin almacenamiento dura lo que dure la pantalla.
  }
}
