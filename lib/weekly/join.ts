/**
 * El árbitro: junta lo que proponen los dos motores, quita lo que se estorba y dice
 * por qué. Puro. Qué se estorba con qué es criterio nuestro; lo que lo sostiene está
 * en docs/evidencia-rutinas.md.
 */
import type { NutriSuggestion } from '../nutriplan/types';
import type { Suggestion } from '../planner/types';
import type { WeekAnswers, WeekSuggestion } from './types';

export interface JoinInput {
  answers: WeekAnswers;
  /** null si no toca revisar el entreno. */
  training: Suggestion[] | null;
  /** null si no toca revisar la comida. */
  nutrition: {
    suggestions: NutriSuggestion[];
    /** Come menos de lo que gasta. */
    deficit: boolean;
    /** Su plan de comida ya cuenta con la competencia. */
    knowsMeet: boolean;
  } | null;
  /** Lo que su rutina ya trae para los próximos días, toque o no revisarla. */
  coming: { light: boolean; more: boolean; taper: boolean };
  /** Lo que dejó su última revisión de comida, si ahora no toca. */
  lately: { consult: boolean; less: boolean };
}

export interface Joined {
  training: Suggestion[];
  nutrition: NutriSuggestion[];
}

/** Las que se enseñan entre las dos; la salud no cuenta para el tope. */
export const MOST = 6;

const raises = (s: Suggestion): boolean =>
  (s.kind === 'max' && s.toKg > s.fromKg) ||
  (s.kind === 'load' && s.percent > 0) ||
  (s.kind === 'sets' && s.delta > 0);
const addsSets = (s: Suggestion) => s.kind === 'sets' && s.delta > 0;
/** Comer menos: por lo medido o porque acabó su descanso. Parar al llegar a su peso no es recortar. */
export const cuts = (s: NutriSuggestion): boolean =>
  s.kind === 'resume' || (s.kind === 'calories' && s.toKcal < s.fromKcal);
const feeds = (s: NutriSuggestion) =>
  s.kind === 'pace' || s.kind === 'break' || (s.kind === 'calories' && s.toKcal > s.fromKcal);

const HOLD = 'keep:hold';
/** No es de entreno ni de comida: la pantalla le pone su etiqueta. */
export const SLEEP = 'keep:sleep';
const holdTraining = (
  title: string,
  why: string,
  text: string,
  evidence: Suggestion['reason']['evidence'] = [],
): Suggestion => ({ id: HOLD, kind: 'keep', title, reason: { title: why, text, evidence } });

/** Por qué comer menos puede esperar una semana. */
type Wait = 'light' | 'peak' | 'more' | 'sleep';
export const WAITS: Record<Wait, { title: string; why: string; evidence: NutriSuggestion['reason']['evidence'] }> = {
  light: {
    title: 'Es semana de recuperarte',
    why: 'pero esta semana bajas la carga para recuperarte. Lo vemos en la siguiente.',
    evidence: ['reds-2023'],
  },
  peak: {
    title: 'Vienen tus pesos más altos',
    why: 'pero estás por llegar a tus pesos más altos: llega con energía. Lo vemos después.',
    evidence: ['reds-2023'],
  },
  more: {
    title: 'Esta semana sumas series',
    why: 'pero esta semana haces más series: con menos comida cuesta más recuperarse. Lo vemos en la siguiente.',
    evidence: ['reds-2023'],
  },
  sleep: {
    title: 'Primero, dormir',
    why: 'pero dormiste mal y se nota: a dieta y sin dormir se pierde menos grasa. Lo vemos en la siguiente.',
    evidence: ['wang-2018', 'nedeltcheva-2010'],
  },
};

/** Lo que iba a comer menos y espera, con su motivo. */
function holdFood(was: NutriSuggestion, wait: Wait): NutriSuggestion {
  const back = was.kind === 'resume';
  const { title, why, evidence } = WAITS[wait];
  return {
    id: HOLD,
    kind: 'keep',
    title: back ? 'Sigue en tu descanso' : 'Come igual por ahora',
    reason: {
      title,
      text: `${back ? 'Tocaba volver a tu dieta' : was.kind === 'calories' && was.recalculated ? 'La cuenta afinada pedía comer un poco menos' : 'Tus datos pedían comer un poco menos'}, ${why}`,
      evidence,
    },
  };
}

/** Agrega una frase al porqué. */
const also = <T extends { reason: { text: string } }>(s: T, text: string): T => ({
  ...s,
  reason: { ...s.reason, text: `${s.reason.text} ${text}` },
});

const groupsOf = (list: Suggestion[]) =>
  new Intl.ListFormat('es').format(list.flatMap((s) => (s.kind === 'sets' ? [s.group] : [])));

export function joinReviews({ answers, training, nutrition, coming, lately }: JoinInput): Joined {
  let ours = training ?? [];
  let food = nutrition?.suggestions ?? [];
  const deload = ours.some((s) => s.kind === 'deload');
  /** Durmió mal y trae cansancio o hambre. */
  const sleepless = answers.sleep === 'poor' && (answers.energy === 'poor' || answers.hunger === 'high');

  // 1. Con algo que consultar, no se sube nada. El texto no dice qué: esto se guarda.
  if ((lately.consult || food.some((s) => s.kind === 'consult')) && ours.some(raises)) {
    ours = [
      ...ours.filter((s) => !raises(s)),
      holdTraining(
        'Por ahora, el mismo peso y las mismas series',
        'Primero, consultar',
        'Hay algo que conviene consultar antes. Hasta entonces no subo nada en tu entreno.',
      ),
    ];
  }

  // 2. Comer menos espera a que se recupere, a que pasen sus pesos más altos, a que no sume
  // series o a que duerma. Si tiene que dar el peso para competir, solo espera la descarga.
  const wait: Wait | null =
    deload || coming.light
      ? 'light'
      : nutrition?.knowsMeet
        ? null
        : coming.taper
          ? 'peak'
          : coming.more
            ? 'more'
            : sleepless
              ? 'sleep'
              : null;
  if (wait) food = food.map((s) => (cuts(s) ? holdFood(s, wait) : s));

  // 3. Más series piden comida: ni la semana que baja, ni con la proteína corta.
  const adding = ours.filter(addsSets);
  const less = lately.less || food.some(cuts);
  if (adding.length > 0 && (less || food.some((s) => s.id === 'protein'))) {
    ours = [
      ...ours.filter((s) => !addsSets(s)),
      holdTraining(
        'Las mismas series por ahora',
        less ? 'Esta semana comes menos' : 'Primero, tu proteína',
        `Ibas a sumar series de ${groupsOf(adding)}. ${
          less
            ? 'Con menos comida cuesta más recuperarse: lo vemos en la siguiente.'
            : 'Completa antes tu proteína: sin ella, esas series rinden menos.'
        }`,
        ['dejong-2025'],
      ),
    ];
  } else if (nutrition?.deficit) {
    ours = ours.map((s) =>
      addsSets(s) ? also(s, 'Comes menos de lo que gastas: avanzar más lento es normal.') : s,
    );
  }

  // 4. Las dos para recuperarse: que se note que van juntas.
  if (deload) {
    food = food.map((s) =>
      feeds(s) ? also(s, 'Va junto con tu semana de descarga: menos carga y más comida.') : s,
    );
  }

  // 5. Sin dormir, sumar rinde poco. Con descarga ya se dijo.
  if (training && sleepless && !deload) {
    const more = ours.filter(addsSets);
    ours = [
      ...ours.filter((s) => !addsSets(s)),
      {
        id: SLEEP,
        kind: 'keep',
        title: 'Duerme un poco más',
        reason: {
          title: 'Dormiste mal y se nota',
          text: `Dormir poco baja el rendimiento. Esta semana acuéstate media hora antes: es lo que más te puede ayudar.${
            more.length > 0 ? ` Sumar series de ${groupsOf(more)} puede esperar.` : ''
          }`,
          evidence: ['craven-2022'],
        },
      },
    ];
  }

  return shorten({ training: ours, nutrition: food });
}

/** Hasta seis entre las dos: la salud siempre, y de cada parte al menos la más importante. */
function shorten(joined: Joined): Joined {
  const all = orderOf(joined);
  const consult = needsConsult(joined.nutrition);
  const urgent = all.filter((one) => rankOf(one, consult) <= 1);
  const rest = all.filter((one) => !urgent.includes(one));
  const first = (['training', 'nutrition'] as const).flatMap((area) =>
    urgent.some((one) => one.area === area) ? [] : rest.filter((one) => one.area === area).slice(0, 1),
  );
  const room = Math.max(first.length, MOST - urgent.length);
  const kept = new Set([...urgent, ...[...new Set([...first, ...rest])].slice(0, room)]);
  return {
    training: all.flatMap((one) => (one.area === 'training' && kept.has(one) ? [one.suggestion] : [])),
    nutrition: all.flatMap((one) => (one.area === 'nutrition' && kept.has(one) ? [one.suggestion] : [])),
  };
}

const needsConsult = (food: NutriSuggestion[]) => food.some((s) => s.kind === 'consult');

/** 0 y 1, salud; luego recuperarse, corregir, subir, consejos y «sigue igual». */
function rankOf({ area, suggestion: s }: WeekSuggestion, consult: boolean): number {
  if (area === 'training') {
    if (s.kind === 'consult') return 0;
    if (s.kind === 'swap' || s.id.startsWith('keep:pain:')) return 1;
    if (s.kind === 'deload' || s.id === SLEEP) return 2;
    if (s.kind === 'keep') return s.id === 'keep' ? 6 : 5;
    return raises(s) ? 4 : 3;
  }
  if (s.kind === 'consult') return 0;
  // Pausar la dieta y dejar de contar, cuando salen por una señal de salud.
  if (s.id === 'stop' || (s.kind === 'tracking' && consult)) return 1;
  if (s.kind === 'keep') return s.id === 'keep' ? 6 : 5;
  if (s.kind === 'tip') return 5;
  if (s.kind === 'tracking' || s.kind === 'meals') return 4;
  return s.kind === 'calories' && s.toKcal < s.fromKcal ? 3 : 2;
}

/** Las dos listas en el orden en que se leen. */
export function orderOf({ training, nutrition }: Joined): WeekSuggestion[] {
  const consult = needsConsult(nutrition);
  return [
    ...training.map((suggestion) => ({ area: 'training' as const, suggestion })),
    ...nutrition.map((suggestion) => ({ area: 'nutrition' as const, suggestion })),
  ].sort((a, b) => rankOf(a, consult) - rankOf(b, consult));
}

/** Las que se pueden elegir; las demás solo se leen. */
export const isDecidable = ({ suggestion: s }: WeekSuggestion): boolean =>
  !['keep', 'consult', 'tip', 'days'].includes(s.kind);
