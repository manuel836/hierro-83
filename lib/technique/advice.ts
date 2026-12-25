/** De lo medido a, como mucho, tres cosas que mejorar. Puro. Las reglas, en docs/evidencia-tecnica.md. */
import { num } from '../format';
import type { TechniqueEvidenceId } from './evidence';
import { gradeDepth } from './notes';
import { longThigh, pullLean, squatLean } from './proportions';
import { overview } from './reps';
import type { Analysis, Athlete, Body, BodyRep, Lift, Rep } from './types';

export interface Tip {
  title: string;
  text: string;
  evidence: TechniqueEvidenceId[];
  /** Deja ver una molestia: no se escribe en el video, que se comparte. */
  personal?: boolean;
}

/** La espinilla que se supone al calcular la inclinación que le toca. */
const USUAL_SHIN = 30;
/** Dentro de estos grados, el error de la medida no deja opinar. */
const LEAN_MARGIN = 10;
/** Ir más derecho no es un problema: se puede decir con menos diferencia. */
const UPRIGHT_MARGIN = 5;
/** Kilos entre los que está casi cualquier serie: la barra sola y mucho peso. */
const KG_RANGE = [20, 250];
/** m/s de la última repetición al máximo (Helms 2017), más 0.03 de error. */
const MAX_EFFORT: Record<Lift, number> = { squat: 0.26, bench: 0.13, deadlift: 0.17 };

/** Una repetición que cuenta, con lo que hizo el cuerpo. */
interface Counted {
  number: number;
  rep: Rep;
  body: BodyRep | null;
}

interface Input {
  a: Analysis;
  body: Body | null;
  athlete: Athlete;
  kg: number | null;
  counted: Counted[];
}

type Rule = (input: Input) => Tip | null;

const tip = (title: string, text: string, ...evidence: TechniqueEvidenceId[]): Tip => ({ title, text, evidence });
const degrees = (value: number) => `${num(value, 0)}°`;
/** Hacia abajo: 0.28 s no debe leerse como los 0.3 que pide la regla. */
const seconds = (value: number) => `${num(Math.floor(value * 10) / 10, 1)} s`;

function countedReps(a: Analysis, body: Body | null): Counted[] {
  return a.reps.flatMap((rep, i) =>
    rep.doubt || rep.failed ? [] : [{ number: i + 1, rep, body: body?.reps[i] ?? null }],
  );
}

function measured(counted: Counted[], pick: (c: Counted) => number | null | undefined): number[] {
  return counted.flatMap((c) => pick(c) ?? []);
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const half = sorted.length / 2;
  return (sorted[Math.floor(half)] + sorted[Math.ceil(half) - 1]) / 2;
}

/** Las que cumplen, solo si son la mitad o más de las medidas. */
function mostly(values: number[], test: (value: number) => boolean): number[] | null {
  const hits = values.filter(test);
  return hits.length && hits.length * 2 >= values.length ? hits : null;
}

/** De cuánto a cuánto le toca inclinarse. Sin kilos es un rango: con más peso, menos. */
function expectedLean({ a, body, athlete, kg }: Omit<Input, 'counted'>): { least: number; most: number } | null {
  const build = body?.build;
  if (!build) return null;
  if (a.lift === 'squat') {
    const leans = (kg === null ? KG_RANGE : [kg]).map((kilos) =>
      squatLean(build, { shin: USUAL_SHIN, kg: kilos, heightCm: athlete.heightCm }),
    );
    return { least: Math.min(...leans), most: Math.max(...leans) };
  }
  if (a.lift === 'deadlift' && athlete.style === 'conventional') {
    const lean = pullLean(build, athlete.heightCm);
    return { least: lean, most: lean };
  }
  return null;
}

interface Lean {
  seen: number;
  /** Lo que le toca, para leerse: «cerca de 41°» o «entre 38° y 45°, según el peso». */
  expected: string;
  /** Grados de más; negativos, de menos. 0 si está en el rango. */
  off: number;
}

/** Las que se comparan. En sentadilla se calcula para el paralelo: las que no llegaron ahí, no. */
function comparable({ a, counted }: Pick<Input, 'a' | 'counted'>): Counted[] {
  if (a.lift !== 'squat') return counted;
  return counted.filter(({ body }) => body && body.depth !== null && gradeDepth(body.depth) !== 'high');
}

/** Lo medido contra lo que le toca. */
function compareLean(input: Input): Lean | null {
  const range = expectedLean(input);
  const seen = median(measured(comparable(input), (c) => c.body?.lean));
  if (range === null || seen === null) return null;
  const [least, most] = [degrees(range.least), degrees(range.most)];
  return {
    seen,
    expected: least === most ? `cerca de ${most}` : `entre ${least} y ${most}, según el peso`,
    off: seen > range.most ? seen - range.most : Math.min(0, seen - range.least),
  };
}

const depthRule: Rule = ({ a, athlete, counted }) => {
  // Con molestia de rodilla no se le pide bajar más.
  if (a.lift !== 'squat' || athlete.soreKnee) return null;
  const depths = measured(counted, (c) => c.body?.depth);
  const high = mostly(depths, (depth) => gradeDepth(depth) === 'high');
  if (!high) return null;
  let where = 'Te';
  if (depths.length > 1) {
    where = high.length === depths.length ? `En las ${high.length} te` : `En ${high.length} de ${depths.length} te`;
  }
  const rule = athlete.competes ? ' En competencia la cadera debe quedar abajo de la rodilla.' : '';
  const text = `${where} faltó para romper el paralelo. Prueba con menos peso y una pausa de 2 segundos abajo.`;
  return tip('Baja un poco más', text + rule, 'pallares-2021');
};

const shinOf = (counted: Counted[]) => median(measured(counted, (c) => c.body?.shin));

/** Rodillas que avanzan mucho, o una espalda acostada porque avanzan poco. */
const kneeRule: Rule = (input) => {
  if (input.a.lift !== 'squat') return null;
  if (input.athlete.soreKnee) {
    const shin = shinOf(input.counted);
    // Con molestia no se le pide que las avance más.
    if (shin === null || shin < 35) return null;
    const text = `Tus rodillas avanzan: la espinilla se inclina ${degrees(shin)}. Si te molesta, prueba con menos peso o siéntate un poco más atrás; si sigue, consulta a un profesional.`;
    return { ...tip('Cuida la rodilla', text, 'pereira-2022'), personal: true };
  }
  const lean = compareLean(input);
  const shin = shinOf(comparable(input));
  if (!lean || lean.off <= LEAN_MARGIN || shin === null || shin >= 25) return null;
  return tip(
    'Deja que las rodillas avancen',
    `Tu espalda se inclina ${degrees(lean.seen)} y a tu cuerpo le tocan ${lean.expected}; tu espinilla, solo ${degrees(shin)}. Deja que las rodillas vayan hacia la punta del pie. Prueba tu tobillo contra la pared (la rodilla debe tocarla con el pie a unos 10 cm) o usa zapato con tacón.`,
    'fry-2003',
    'gomes-2022',
    'lee-2019',
    'pangan-2021',
  );
};

const chestRule: Rule = (input) => {
  // Con molestia de rodilla, enderezarse la carga más.
  if (input.a.lift !== 'squat' || input.athlete.soreKnee) return null;
  const lean = compareLean(input);
  if (!lean || lean.off <= LEAN_MARGIN) return null;
  const shin = shinOf(comparable(input));
  // Con la rodilla atrás, lo que hay que decir es lo de la regla anterior.
  if (shin !== null && shin < 25) return null;
  return tip(
    'Mantén el pecho arriba',
    `Tu espalda se inclina ${degrees(lean.seen)} y a tu cuerpo le tocan ${lean.expected}. Aprieta la espalda alta y empuja con todo el pie.`,
  );
};

const hipStartRule: Rule = (input) => {
  if (input.a.lift !== 'deadlift') return null;
  const lean = compareLean(input);
  if (!lean || Math.abs(lean.off) <= LEAN_MARGIN) return null;
  const numbers = `Al arrancar, tu espalda se inclina ${degrees(lean.seen)} y a tu cuerpo le tocan ${lean.expected}.`;
  const cue = 'Pon la espinilla en la barra y los hombros apenas adelante de ella.';
  if (lean.off > 0) return tip('Arranca con la cadera más abajo', `${numbers} ${cue}`);
  return tip(
    'Arranca con la cadera más arriba',
    `${numbers} Desde tan abajo, la cadera suele subir antes que la barra. ${cue}`,
  );
};

const risingHipRule: Rule = ({ a, counted }) => {
  if (a.lift === 'bench') return null;
  const tips = measured(counted, (c) => c.body?.tip);
  const early = (value: number) => value >= 10;
  const onlyAtEnd = tips.length >= 4 && tips.slice(-2).every(early) && !tips.slice(0, -2).some(early);
  const hits = onlyAtEnd ? tips.slice(-2) : mostly(tips, early);
  if (!hits) return null;
  const more = `tu espalda se inclina ${degrees(median(hits) ?? 0)} más al empezar a subir`;
  const text = onlyAtEnd
    ? `Solo al final ${more}: es cansancio. Termina la serie una repetición antes.`
    : `Se nota en que ${more}. Empuja el piso para que el pecho y la cadera suban juntos.`;
  // Ese estudio habla del cansancio; que pase desde el principio es criterio práctico.
  return onlyAtEnd
    ? tip('La cadera sube antes que la barra', text, 'bakhshinejad-2025')
    : tip('La cadera sube antes que la barra', text);
};

const forwardRule: Rule = ({ a, counted }) => {
  if (a.lift === 'bench') return null;
  const hits = mostly(measured(counted, (c) => c.body?.forwardCm), (cm) => cm > 5);
  if (!hits) return null;
  const seen = `La barra se te va ${num(median(hits) ?? 0, 0)} cm hacia adelante al subir.`;
  return a.lift === 'deadlift'
    ? tip('Pega la barra al cuerpo', `${seen} Llévala rozando las piernas todo el camino.`, 'kristiansen-2019')
    : tip('Lleva la barra sobre el medio pie', `${seen} Empuja con el medio pie para que suba derecha.`, 'kristiansen-2019');
};

const pauseRule: Rule = ({ a, athlete, counted }) => {
  // Con molestia de hombro no se le pide quedarse abajo.
  if (a.lift !== 'bench' || !athlete.competes || athlete.soreShoulder) return null;
  const hits = mostly(measured(counted, (c) => c.rep.pauseS), (s) => s < 0.3);
  if (!hits) return null;
  return tip(
    'Practica la pausa en el pecho',
    `Tu pausa en el pecho fue de ${seconds(median(hits) ?? 0)}. En competencia la barra tiene que quedarse quieta hasta la orden.`,
  );
};

const descentRule: Rule = ({ a, counted }) => {
  if (a.lift !== 'bench') return null;
  const hits = mostly(measured(counted, (c) => c.rep.downS), (s) => s < 1);
  if (!hits) return null;
  return tip(
    'Baja con más control',
    `Bajas la barra en ${seconds(median(hits) ?? 0)}. Tómate al menos 1 segundo para llevarla al pecho.`,
    'madsen-1984',
    'mausehund-2023',
  );
};

const gripRule: Rule = ({ a, athlete }) => {
  const { gripCm, shouldersCm, soreShoulder } = athlete;
  if (a.lift !== 'bench' || !soreShoulder || gripCm === null || !shouldersCm) return null;
  const times = gripCm / shouldersCm;
  if (times <= 1.5) return null;
  const text = `Tu agarre es de ${num(times)} veces el ancho de tus hombros y te molesta el hombro. Ciérralo a unos ${num(Math.floor(shouldersCm * 1.5))} cm de mano a mano.`;
  return { ...tip('Cierra un poco el agarre', text, 'noteboom-2024'), personal: true };
};

const offFloorRule: Rule = ({ a, counted }) => {
  const last = counted.at(-1);
  if (a.lift !== 'deadlift' || !last) return null;
  const { stickPct } = last.rep;
  if (stickPct === null || stickPct > 25) return null;
  return tip(
    'Trabaja el despegue',
    `En la ${last.number} te frenaste al ${num(stickPct)} % de la subida, recién despegada la barra. Prueba pausas a media espinilla o jala desde una tabla baja.`,
  );
};

/** «La 2», «La 2 y la 3», «La 2, la 3 y la 4». */
function which(indexes: number[]): string {
  const names = indexes.map((i) => `la ${i + 1}`);
  const last = names.pop();
  const text = names.length ? `${names.join(', ')} y ${last}` : `${last}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const shortRule: Rule = ({ a, counted }) => {
  const { short } = overview(a);
  if (!short.length) return null;
  const seen = `${which(short)} ${short.length === 1 ? 'se quedó corta' : 'se quedaron cortas'}.`;
  const last = counted.slice(-short.length).map((c) => c.number - 1);
  // Cortar la serie ahí solo ayuda si las cortas fueron las del final.
  if (short.length < counted.length && last.every((index, i) => index === short[i])) {
    return tip('Termina antes de acortar', `${seen} Baja el peso o corta la serie ahí.`, 'pallares-2021');
  }
  return tip('Hazlas todas completas', `${seen} Baja el peso hasta que todas lleguen igual.`, 'pallares-2021');
};

function repsLeft(lossPct: number): string {
  if (lossPct < 30) return 'te quedaban unas pocas repeticiones';
  return lossPct <= 40 ? 'te quedaban una o dos repeticiones' : 'estabas casi al fallo';
}

const effortRule: Rule = ({ a, counted }) => {
  const loss = overview(a).lossPct;
  const last = counted.at(-1);
  // Se juzga el número que se lee: de 1 a 0.8 m/s la cuenta da 19.999.
  const lossPct = Math.round(loss ?? 0);
  if (loss === null || lossPct < 20 || !last) return null;
  const gaveOut = a.missed || a.reps.some((rep) => rep.failed);
  const slower = `${gaveOut ? 'La última completa' : 'La última'} subió ${num(lossPct)} % más lenta que la mejor`;
  let text = `${slower}: ${repsLeft(lossPct)}.`;
  if (gaveOut) text = `${slower} y hubo un intento que no subió: llegaste a tu límite.`;
  else if (last.rep.speed <= MAX_EFFORT[a.lift]) text = `${slower}. Esa ya iba a velocidad de máximo.`;
  return tip('Qué tan cerca estuviste del límite', text, 'bakhshinejad-2025', 'helms-2017');
};

/** En orden de importancia. */
const RULES: Rule[] = [
  depthRule,
  kneeRule,
  chestRule,
  hipStartRule,
  risingHipRule,
  forwardRule,
  pauseRule,
  descentRule,
  gripRule,
  offFloorRule,
  shortRule,
  effortRule,
];

/** Hasta tres sugerencias, en orden de importancia. */
export function advice(a: Analysis, body: Body | null, athlete: Athlete, kg: number | null): Tip[] {
  const input = { a, body, athlete, kg, counted: countedReps(a, body) };
  return RULES.flatMap((rule) => rule(input) ?? []).slice(0, 3);
}

/** Por qué le toca inclinarse más o menos que a otros. */
function thighNote(body: Body): string {
  if (!body.build) return '';
  const longer = longThigh(body.build);
  // Nadie le gana a las 10 de cada 10.
  if (longer >= 7) {
    return ` Tu muslo es largo para tu torso, más que el de ${Math.min(9, longer)} de cada 10 personas: por eso te toca inclinarte más.`;
  }
  if (longer <= 3) {
    return ` Tu muslo es corto para tu torso, más que el de ${Math.min(9, 10 - longer)} de cada 10 personas: puedes ir más derecho.`;
  }
  return '';
}

/** Lo que le toca a su cuerpo y qué tan cerca estuvo; null si no se pudo medir. */
export function bodyNote(a: Analysis, body: Body | null, athlete: Athlete, kg: number | null): string | null {
  const lean = compareLean({ a, body, athlete, kg, counted: countedReps(a, body) });
  if (!body || !lean) return null;
  const start = a.lift === 'deadlift' ? 'Al arrancar, tu' : 'Tu';
  const text = `${start} espalda se inclina ${degrees(lean.seen)}. A tu cuerpo le tocan ${lean.expected}`;
  if (a.lift === 'squat' && lean.off < -UPRIGHT_MARGIN) return `${text}: vas más derecho, y está bien.`;
  if (Math.abs(lean.off) > LEAN_MARGIN) return `${text}.`;
  // Con molestia de rodilla no se le sugiere enderezarse.
  return `${text}: está dentro de lo normal para ti.${athlete.soreKnee ? '' : thighNote(body)}`;
}
