/**
 * El peso del día en el entreno: qué video dice cómo viene, cuánto cambiarían las series que faltan y
 * qué eligió. Solo cambia lo que se le sugiere hoy; lo elegido se queda en el teléfono.
 */
import { num } from '../format';
import { estimateOneRepMax } from '../prs/brzycki';
import { speedText } from '../technique/compare';
import type { TechniqueEvidenceId } from '../technique/evidence';
import { techniqueLift } from '../technique/lift';
import type { LoggedSet } from '../technique/log';
import { howToday, type TodayState } from '../technique/today';
import type { Lift } from '../technique/types';
import type { SessionDetail, SetRow } from './store';

/** 5 % menos (Orange 2020). Hacia arriba, la mitad: equivocarse subiendo cuesta más. */
const CHANGE: Partial<Record<Reading['kind'], number>> = { slower: -0.05, faster: 0.025 };
/** Desde la tercera serie manda el cansancio de hoy, no cómo venía. */
const FRESH = 2;
/** Los tres levantamientos son con barra. */
const STEP_KG = 2.5;
/** Con pesos ligeros un escalón cambia de más. */
const MOST_DOWN = 0.07;
const MOST_UP = 0.05;
/** Con más repeticiones la fórmula del máximo ya falla. */
const MOST_REPS = 10;
/** Entre los videos ya vistos: que subir le costó de más y aun así prefirió seguir. */
const OVERDONE = 'le-costo';
/** Y que ya volvió a su peso: si borra una serie, otra pasa a contar como de las primeras. */
const BACK = 'ya-volvio';

export interface Reading extends Omit<TodayState, 'kind'> {
  /**
   * `tired`: la serie que grabó ya no era de las primeras. `hard`: subió rápido, pero alguna de hoy le
   * costó más de lo que pide su plan.
   */
  kind: TodayState['kind'] | 'tired' | 'hard';
  analysisId: string;
  lift: Lift;
  kg: number | null;
  /** Qué serie de trabajo fue de ese levantamiento: 1, 2, 3… */
  number: number;
  /** Lo que dice la pura medida, para saber si cambió. */
  said: string;
  /** −0.05, 0.025 o 0. */
  change: number;
}

/** Lo que eligió para un ejercicio. `change` 0: dejarlo igual o volver a su peso. */
export interface Choice {
  /** El video con el que se le preguntó: uno nuevo vuelve a preguntar. */
  analysisId: string;
  /** Lo que decía ese video: si al corregirlo dice otra cosa, lo elegido ya no vale. */
  said: string;
  change: number;
  /** El peso que sigue cuando su plan no lo marca; null, el de la última serie. */
  kg: number | null;
  /** Series que ya estaban hechas: por su nombre y no por la hora, que cada reloj lleva la suya. */
  done: string[];
  /** Videos que ya se habían tomado en cuenta. */
  seen: string[];
  /** El peso que dejó por uno menor; null si no dejó ninguno. */
  left: number | null;
}
export type Choices = Record<string, Choice>;

export interface Offer {
  /** «Bajar a 132.5 kg»; «Bajar 5 %» si lo que falta lleva pesos distintos. */
  label: string;
  take: Choice;
  /** Seguir como iba. */
  leave: Choice;
  /** Lo que falta lleva peso marcado en su programa, que cuenta lo que haga. */
  planned: boolean;
}

export interface Today {
  /** null: hoy no grabó ese ejercicio, o es semana de descarga. */
  reading: Reading | null;
  /** Lo que eligió y sigue valiendo. */
  choice: Choice | null;
  /** Había cambiado el peso y el video, ya corregido, no lo pide. */
  dropped: boolean;
  offer: Offer | null;
}

type Workout = Pick<SessionDetail, 'sets' | 'exercises' | 'previous'>;

const exerciseOf = (session: Workout, exerciseId: string) =>
  session.exercises.find((row) => row.exercise_id === exerciseId);

/** Las series de trabajo de ese ejercicio, en orden. */
const workSets = (session: Workout, exerciseId: string): SetRow[] =>
  session.sets
    .filter((set) => set.exercise_id === exerciseId && !set.is_warmup)
    .sort((a, b) => a.set_index - b.set_index);

/** El máximo que se deduce de su programa y de la vez anterior; 0 si de nada. */
function knownMax(session: Workout, exerciseId: string): number {
  const planned = exerciseOf(session, exerciseId)?.planned_sets ?? [];
  const before = session.previous?.[exerciseId] ?? [];
  return Math.max(
    0,
    ...planned.flatMap(({ weightKg, pct }) => (weightKg && pct ? (weightKg / pct) * 100 : [])),
    ...before.flatMap(
      ({ weightKg, reps, rir }) => estimateOneRepMax(weightKg, Math.min(MOST_REPS, reps + (rir ?? 0))) ?? [],
    ),
  );
}

const videoOf = (set: SetRow, log: LoggedSet[]) => log.find((one) => one.setClientId === set.client_id);

/** Alguna serie de hoy le costó más de lo que pide su plan: por rápido que subiera, no le toca más peso. */
function tooHard(session: Workout, exerciseId: string, log: LoggedSet[]): boolean {
  const exercise = exerciseOf(session, exerciseId);
  return workSets(session, exerciseId).some((set, i) => {
    // Un dropset llega al fallo a propósito.
    if (set.set_type === 'drop') return false;
    const want = exercise?.planned_sets?.[i];
    return (
      set.set_type === 'failure' ||
      set.reps < (want?.reps ?? exercise?.target_rep_min ?? 0) ||
      (set.rir != null && set.rir < Math.max(1, want?.rir ?? exercise?.target_rir ?? 1)) ||
      videoOf(set, log)?.reps.some(({ mark }) => mark === 'failed')
    );
  });
}

/** Series de ese levantamiento que ya llevaba en otro ejercicio: también cansan. */
const doneElsewhere = (session: Workout, set: SetRow, lift: Lift) =>
  session.sets.filter(
    (other) =>
      !other.is_warmup &&
      other.exercise_id !== set.exercise_id &&
      (other.created_at ?? '') < (set.created_at ?? '') &&
      techniqueLift(exerciseOf(session, other.exercise_id)?.exercise_name ?? '')?.lift === lift,
  ).length;

/** Lo que dice cada serie de hoy que se analizó, en orden. */
function readings(session: Workout, exerciseId: string, log: LoggedSet[]): Reading[] {
  if (exerciseOf(session, exerciseId)?.planned_sets?.some((set) => set.deload)) return [];
  const known = knownMax(session, exerciseId);
  return workSets(session, exerciseId).flatMap((set, i): Reading[] => {
    const video = set.set_type === 'drop' ? null : videoOf(set, log);
    if (!video) return [];
    const { lift, kg } = video;
    const number = i + 1 + doneElsewhere(session, set, lift);
    const about = { analysisId: video.clientId, lift, kg, number };
    if (number > FRESH) return [{ ...about, kind: 'tired', diff: null, days: 0, said: 'tired', change: 0 }];
    const state = howToday(video, log, known);
    return [{ ...about, ...state, said: `${state.kind} ${kg}`, change: CHANGE[state.kind] ?? 0 }];
  });
}

/** La más pesada de las que se pudieron comparar; con el mismo peso, la última. */
function telling(list: Reading[]): Reading | null {
  const compared = list.filter(({ diff }) => diff !== null);
  const early = list.filter(({ kind }) => kind !== 'tired');
  const from = compared.length ? compared : early.length ? early : list.slice(0, 1);
  return from.reduce<Reading | null>((best, one) => (best && (best.kg ?? 0) > (one.kg ?? 0) ? best : one), null);
}

/** El peso cambiado, en discos que existan. El mismo, si hasta el escalón más chico es demasiado. */
export function tuneLoad(kg: number, change: number): number {
  if (!change) return kg;
  const [least, most] =
    change < 0
      ? [Math.ceil((kg * (1 - MOST_DOWN)) / STEP_KG), Math.ceil(kg / STEP_KG) - 1]
      : [Math.floor(kg / STEP_KG) + 1, Math.floor((kg * (1 + MOST_UP)) / STEP_KG)];
  if (least > most) return kg;
  return Math.min(most, Math.max(least, Math.round((kg * (1 + change)) / STEP_KG))) * STEP_KG;
}

/**
 * Lo que se puede proponer con esa serie; null, nada. Un solo cambio al día, porque su fuerza no varía
 * más que eso: después, si la siguiente sale al revés o subir le costó de más, lo único que se ofrece
 * es volver a su peso.
 */
function offerFor(session: Workout, exerciseId: string, reading: Reading, choice: Choice | null, seen: string[]): Offer | null {
  const { change } = reading;
  if (choice?.seen.includes(BACK)) return null;
  const overdone = reading.kind === 'hard' && (choice?.change ?? 0) > 0 && !choice!.seen.includes(OVERDONE);
  if (!overdone && (!change || choice?.analysisId === reading.analysisId)) return null;
  const exercise = exerciseOf(session, exerciseId);
  const plan = exercise?.planned_sets ?? [];
  const work = workSets(session, exerciseId);
  const target = plan.length || exercise?.target_sets || 0;
  if (target > 0 && work.length >= target) return null;

  const straight = work.filter((set) => set.set_type !== 'drop');
  const last = straight[straight.length - 1];
  const marked = [...new Set(plan.slice(work.length).flatMap(({ weightKg }) => weightKg ?? []))];
  const planned = marked.length > 0;
  const about = {
    analysisId: reading.analysisId, said: reading.said, done: work.map((set) => set.client_id), seen, left: null,
  };

  if (choice?.change) {
    if (choice.change * change > 0) return null;
    const before = straight.filter((set) => choice.done.includes(set.client_id)).at(-1)?.weight_kg ?? null;
    const next = (choice.done.includes(last.client_id) ? choice.kg : null) ?? last.weight_kg;
    if (!planned && (before === null || before === next)) return null;
    const back = planned ? marked : [before!];
    return {
      label: back.length === 1 ? `Volver a ${num(back[0])} kg` : 'Volver a tu plan',
      take: { ...about, change: 0, kg: before, seen: [...seen, BACK], left: choice.change > 0 ? last.weight_kg : null },
      leave: { ...choice, analysisId: about.analysisId, said: about.said, seen: overdone ? [...seen, OVERDONE] : seen },
      planned,
    };
  }

  const verb = change < 0 ? 'Bajar' : 'Subir';
  const leave = { ...about, change: 0, kg: null };
  const left = change < 0 ? last.weight_kg : null;
  if (planned) {
    // Si en la última no siguió su plan, el peso de hoy ya lo está decidiendo la persona.
    const asked = plan[work.indexOf(last)]?.weightKg;
    if (asked != null && Math.abs(last.weight_kg - asked) > STEP_KG) return null;
    const moved = marked.filter((kg) => tuneLoad(kg, change) !== kg);
    if (!moved.length) return null;
    const label =
      moved.length === 1 ? `${verb} a ${num(tuneLoad(moved[0], change))} kg` : `${verb} ${num(Math.abs(change) * 100)} %`;
    return { label, take: { ...about, change, kg: null, left }, leave, planned };
  }
  // Desde ese video ya lo cambió por su cuenta.
  if (Math.abs(last.weight_kg - reading.kg!) > STEP_KG) return null;
  const kg = tuneLoad(reading.kg!, change);
  if (change < 0 ? last.weight_kg <= kg : last.weight_kg >= kg) return null;
  return { label: `${verb} a ${num(kg)} kg`, take: { ...about, change, kg, left }, leave, planned };
}

/** Todo lo de hoy para un ejercicio. `saved`: lo que había elegido. */
export function todayFor(session: Workout, exerciseId: string, log: LoggedSet[], saved?: Choice): Today {
  const all = readings(session, exerciseId, log);
  const own = all.find(({ analysisId }) => analysisId === saved?.analysisId) ?? null;
  // Mientras su video no carga, o si lo borró a él o a su serie, se respeta lo elegido.
  const choice = saved && (!own || own.said === saved.said) ? saved : null;
  const later = all.filter(({ analysisId, diff }) => diff !== null && !choice?.seen.includes(analysisId));
  const told = choice ? (telling(later) ?? own) : telling(all);
  const reading: Reading | null =
    told && told.change > 0 && tooHard(session, exerciseId, log) ? { ...told, kind: 'hard', change: 0 } : told;
  const seen = all.map(({ analysisId }) => analysisId);
  return {
    reading,
    choice,
    dropped: Boolean(saved?.change) && !choice,
    offer: reading && offerFor(session, exerciseId, reading, choice, seen),
  };
}

interface Said {
  title: string;
  text: string;
  evidence: TechniqueEvidenceId[];
}

const LIFT_NAME: Record<Lift, string> = { squat: 'sentadilla', bench: 'banca', deadlift: 'peso muerto' };
const STUDIES: TechniqueEvidenceId[] = ['orange-2022', 'orange-2020', 'banyard-2017', 'martinez-cava-2020'];

/** Lo que dice una serie, sin contar lo que ya eligió. */
function readingText({ kind, diff, days, number, lift }: Reading): Said {
  const speed = `${speedText(Math.abs(diff ?? 0))} m/s`;
  switch (kind) {
    case 'slower':
      return {
        title: 'Hoy vienes más lento',
        text: `Subiste ${speed} más lento que lo normal en ti con este peso.`,
        evidence: STUDIES,
      };
    case 'faster':
      return {
        title: 'Hoy vienes más fuerte',
        text: `Subiste ${speed} más rápido que lo normal en ti con este peso.`,
        evidence: STUDIES,
      };
    case 'usual':
      return {
        title: 'Vienes como siempre',
        text: 'La diferencia no pasa del error de medir: sigue con tu plan.',
        evidence: STUDIES,
      };
    case 'hard':
      return {
        title: 'Subiste rápido, pero te costó',
        text: 'Una de tus series te exigió más de lo que pide tu plan: hoy no te propongo más peso.',
        evidence: [],
      };
    case 'doubtful':
      return {
        title: 'Es demasiada diferencia',
        text: `Subiste ${speed} más rápido que lo normal en ti. En un solo día es más fácil que falle la medida: sigue como ibas.`,
        evidence: ['banyard-2017'],
      };
    case 'unmeasured':
      return {
        title: 'No pude medir tu velocidad',
        text: 'Ninguna de tus dos primeras repeticiones quedó completa y bien medida. Revisa que el disco se vea entero en toda la serie.',
        evidence: [],
      };
    case 'light':
      return {
        title: 'Con este peso no se sabe',
        text: 'Para decirte cómo vienes hace falta una serie más pesada.',
        evidence: [],
      };
    case 'different':
      return {
        title: 'Hoy te moviste distinto',
        text: 'Tu recorrido, tu profundidad o tu pausa no se parecen a los de tus otros días, y eso cambia la velocidad: sigue con tu plan.',
        evidence: [],
      };
    case 'tired':
      return {
        title: `Esta ya fue tu serie ${number} de ${LIFT_NAME[lift]}`,
        text: 'Para saber cómo vienes, graba una de las dos primeras: después manda el cansancio de hoy.',
        evidence: [],
      };
    case 'few':
      return {
        title: 'Todavía no sé cómo vienes',
        text:
          days === 0
            ? 'Es tu primer día grabado con un peso y un recorrido parecidos. Al tercero te lo digo.'
            : 'Ya llevas dos días grabados con un peso y un recorrido parecidos. A la próxima te lo digo.',
        evidence: [],
      };
  }
}

/** Lo que se le dice, con sus estudios; null si hoy no grabó. */
export function todayText({ reading, choice, dropped, offer }: Today): Said | null {
  if (!reading) return null;
  const said = readingText(reading);
  const { change, kind, analysisId } = reading;
  const add = (more: string) => ({ ...said, text: `${said.text} ${more}` });
  if (choice?.change) {
    if (offer && kind === 'hard') {
      const text = 'Una de tus series te exigió más de lo que pide tu plan. Lo mejor es volver a tu peso.';
      return { title: 'Subir te costó de más', text, evidence: [] };
    }
    if (offer) {
      return change < 0
        ? { ...add('Lo mejor es volver al tuyo.'), title: 'Esta salió más lenta' }
        : { ...add('Si te sientes bien, vuelve al tuyo.'), title: 'Esta salió más rápida' };
    }
    if (analysisId === choice.analysisId || change * choice.change > 0) {
      return { ...said, text: 'Ya cambiaste el peso de lo que falta. Con un ajuste al día basta.' };
    }
    return kind === 'usual' ? { ...said, text: 'Con el cambio subiste como siempre: sigue así.' } : said;
  }
  if (dropped) return add('Quité el cambio de peso que habías aceptado.');
  if (!offer) return said;
  if (change > 0) return add('Si te sientes bien, sube un poco en lo que falta.');
  return add(
    offer.planned
      ? 'Solo cambia lo que falta hoy, pero tu programa cuenta el peso que hagas: con menos, tu máximo puede no subir.'
      : 'Solo cambia lo que falta hoy.',
  );
}

const KEY = 'h83-hoy';
const LEFT_KEY = 'h83-dejo';

/** Solo lo del entreno en curso. */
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

/** Por ejercicio, el peso que dejó por uno menor: la próxima vez no le toca subirlo (suggest.ts). */
export function readLeft(): Record<string, number> {
  try {
    return (JSON.parse(localStorage.getItem(LEFT_KEY) ?? 'null') as Record<string, number> | null) ?? {};
  } catch {
    return {};
  }
}

export function keepLeft(exerciseId: string, kg: number | null): void {
  try {
    const { [exerciseId]: _, ...others } = readLeft();
    localStorage.setItem(LEFT_KEY, JSON.stringify(kg === null ? others : { ...others, [exerciseId]: kg }));
  } catch {
    // Sin almacenamiento, la próxima vez se sugiere como siempre.
  }
}
