/**
 * Segunda mirada a una serie: unas imágenes y las medidas de la app → lo que se ve y la barra no dice.
 * Cómo se midió: docs/superpowers/specs/2026-12-31-ia-video-design.md. Puro.
 *
 * Del modelo solo se cree qué punto y en qué repetición: cada frase es de la app. El resumen sí lo
 * escribe él, y si trae un número que no salió de las medidas, no se enseña.
 */
import type { Lift } from '../technique/types';

/** En banca no: con los codos a medio doblar decía que terminaba extendido (0 de 3). */
export type SeenLift = Exclude<Lift, 'bench'>;
export const canLook = (lift: Lift): lift is SeenLift => lift !== 'bench';

/** Los tres momentos de una repetición que se le enseñan. */
export type Moment = 'low' | 'mid' | 'top';
export interface Shot {
  /** De 1 en adelante, como en la tabla. */
  rep: number;
  moment: Moment;
}

/** Lo que ya midió la app de cada repetición. */
export interface SetRep {
  cm: number;
  /** m/s de la subida. */
  up: number;
  /** Punto donde se frena, en porcentaje de la subida. */
  stick: number | null;
}

interface Point {
  /** Lo que se le pide revisar, dicho como debe ser. */
  should: string;
  /** Lo que dice la app si no fue así; `en la 3` va aparte. */
  fix: string;
  /** Lo que dice si no se alcanza a ver. */
  hidden: string;
  /** Se comprobó que nota cuando está mal: entonces también se dice que está bien. */
  good?: string;
}

export const POINTS = {
  squat: {
    arriba: {
      should: 'Entre repeticiones termina de pie, con cadera y rodillas extendidas.',
      fix: 'no terminas de extender cadera y rodillas arriba.',
      hidden: 'si terminas extendido arriba',
      good: 'Terminas extendido arriba.',
    },
    talones: {
      should: 'Abajo, los talones siguen en el piso.',
      fix: 'se te levantan los talones abajo.',
      hidden: 'tus talones',
    },
    rodillas: {
      should: 'Las rodillas van hacia donde apuntan los pies; no se meten.',
      fix: 'se te meten las rodillas.',
      hidden: 'si se te meten las rodillas',
    },
  },
  deadlift: {
    arriba: {
      should: 'Arriba termina de pie, con cadera y rodillas extendidas.',
      fix: 'no terminas de extender cadera y rodillas arriba.',
      hidden: 'si terminas extendido arriba',
      good: 'Terminas extendido arriba.',
    },
    brazos: {
      should: 'Los brazos van estirados, sin jalar doblando los codos.',
      fix: 'jalas con los codos doblados.',
      hidden: 'tus brazos',
    },
    atras: {
      should: 'Arriba no se echa hacia atrás de más.',
      fix: 'te echas hacia atrás de más al terminar.',
      hidden: 'si te echas hacia atrás',
    },
  },
} as const satisfies Record<SeenLift, Record<string, Point>>;

const LIFTS: Record<SeenLift, string> = { squat: 'sentadilla', deadlift: 'peso muerto' };
const MOMENTS: Record<Moment, string> = {
  low: 'abajo, justo antes de subir',
  mid: 'a media subida',
  top: 'arriba, al terminar',
};

const pointsOf = (lift: SeenLift): [string, Point][] => Object.entries(POINTS[lift]);

export function setPrompt(lift: SeenLift): string {
  return `Eres la segunda mirada de una app que mide la técnica de ${LIFTS[lift]} en video. La app ya midió la barra; tú solo dices lo que se ve en las imágenes y ella no puede medir.

Contesta solo este JSON:
{"puntos":[{"id":"...","estado":"bien|mejorar|no_se_ve","rep":número o null}],"resumen":"dos frases, máximo 45 palabras"}

Un renglón por cada punto, con estos id y no otros:
${pointsOf(lift).map(([id, { should }]) => `- ${id}: ${should}`).join('\n')}

Reglas:
- «mejorar» solo si se ve con claridad en una imagen; di en cuál repetición. Si dudas, algo lo tapa o el ángulo no deja ver, «no_se_ve».
- Mira cada imagen por su cuenta: su rótulo dice en qué momento es, no que esté bien hecho.
- Si hay más de una persona, la que importa es quien mueve la barra.
- No hables de la forma de la espalda, de lesiones, dolor ni salud.
- El resumen dice qué cuentan las MEDIDAS de esta serie, lo que marcaste «mejorar» si lo hay, y termina con una sola cosa que probar en la próxima. No menciones los puntos que están bien ni los que no se ven. No calcules ni inventes números: copia los de MEDIDAS. Tutea, español de México, sin halagos.`;
}

/** «0.30», como en la tabla. */
const speed = (value: number) => value.toFixed(2);

export const setAsk = (reps: SetRep[]): string =>
  `MEDIDAS por repetición:\n${reps
    .map(
      ({ cm, up, stick }, i) =>
        `${i + 1}: recorrido ${Math.round(cm)} cm, subida ${speed(up)} m/s${stick === null ? '' : `, se frena al ${Math.round(stick)} % de la subida`}`,
    )
    .join('\n')}`;

/** El rótulo de cada imagen, en el orden en que van. */
export const shotLabels = (shots: Shot[]): string =>
  `Las imágenes, en orden:\n${shots.map(({ rep, moment }, i) => `${i + 1}. Repetición ${rep}, ${MOMENTS[moment]}`).join('\n')}`;

export interface SetNote {
  tone: 'good' | 'warn' | 'unseen';
  text: string;
}
export interface SetLook {
  notes: SetNote[];
  summary: string | null;
}

/** Números que el resumen puede decir: los de las medidas y los de contar repeticiones. */
function known(reps: SetRep[]): Set<number> {
  const all = reps.flatMap(({ cm, up, stick }) => [Math.round(cm), Number(speed(up)), stick === null ? 0 : Math.round(stick)]);
  return new Set([...all, ...reps.map((_, i) => i + 1)]);
}

/** Ni salud ni la espalda: de eso no opina, y con una frase así se quita el resumen entero. */
const FORBIDDEN =
  /(^|[^\p{L}])(dolor|duel|lesi[oó]n|lesion|lastim|m[eé]dic|hernia|columna|lumbar|espalda|encorv|jorob|redonde|salud|molesti|riesgo|peligr|da[ñn]o|da[ñn]a|inflam)/iu;
/** Cantidades que la app no le dio: kilos, tiempos y series, con número o con letra. */
const INVENTED = /(^|[^\p{L}])(kg|kilos?|libras?|lbs?|segundos?|minutos?|rpe|rir)(?!\p{L})|(\d+|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\s+series(?!\p{L})/iu;
const LONGEST = 420;

function summaryOf(value: unknown, reps: SetRep[]): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim().replace(/\s+/g, ' ');
  if (!text || text.length > LONGEST || FORBIDDEN.test(text) || INVENTED.test(text)) return null;
  const numbers = (text.match(/\d+(?:[.,]\d+)?/g) ?? []).map((one) => Number(one.replace(',', '.')));
  const allowed = known(reps);
  return numbers.every((one) => allowed.has(one)) ? text : null;
}

/** Lo que contestó, dicho por la app; null si no trae la forma pedida. `seen`: las repeticiones que vio. */
export function readSet(text: string, lift: SeenLift, reps: SetRep[], seen: number[]): SetLook | null {
  let raw: { puntos?: unknown; resumen?: unknown };
  try {
    raw = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')) as typeof raw;
  } catch {
    return null;
  }
  if (!raw || !Array.isArray(raw.puntos)) return null;
  const said = new Map<string, { estado?: unknown; rep?: unknown }>();
  for (const one of raw.puntos as { id?: unknown; estado?: unknown; rep?: unknown }[]) {
    if (!one || typeof one.id !== 'string') continue;
    // Si repite un punto, bien en una y mal en otra, vale la queja.
    if (!said.has(one.id) || (one.estado === 'mejorar' && said.get(one.id)?.estado !== 'mejorar')) said.set(one.id, one);
  }
  const warn: SetNote[] = [];
  const good: SetNote[] = [];
  const unseen: string[] = [];
  for (const [id, point] of pointsOf(lift)) {
    const { estado, rep } = said.get(id) ?? {};
    if (estado === 'mejorar') {
      const which = seen.includes(rep as number) ? `En la ${rep} ` : '';
      warn.push({ tone: 'warn', text: which ? which + point.fix : point.fix[0].toUpperCase() + point.fix.slice(1) });
    } else if (estado === 'bien') {
      if (point.good) good.push({ tone: 'good', text: point.good });
    } else unseen.push(point.hidden);
  }
  const notes = [...warn, ...good];
  if (unseen.length) {
    const list = unseen.length > 1 ? `${unseen.slice(0, -1).join(', ')} ni ${unseen.at(-1)}` : unseen[0];
    notes.push({ tone: 'unseen', text: `No se alcanza a ver ${list}.` });
  }
  return { notes, summary: summaryOf(raw.resumen, reps) };
}
