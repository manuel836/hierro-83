/**
 * El plan de comida en corto: la app da los datos, el modelo solo los dice más fácil. Una frase con una
 * cantidad que no venga de ahí, o que hable de salud, no se enseña. Puro.
 */
import { count, num } from '../format';
import { METHODS } from '../nutriplan/methods';
import { aboutKg, describePlan } from '../nutriplan/plan';
import type { NutriPlanView } from '../nutriplan/store';
import type { NutriGoal } from '../nutriplan/types';

const GOALS: Record<NutriGoal, string> = {
  lose: 'bajar grasa sin perder músculo',
  gain: 'ganar músculo con poca grasa',
  recomp: 'bajar grasa y ganar músculo a la vez',
  maintain: 'quedarse en su peso mientras come mejor',
};

export interface PlanBrief {
  /** De aquí sale todo lo que se puede decir. Nada del cuerpo, la edad, la salud ni las alergias. */
  lines: string[];
  /** Lo que gasta: solo se dice como gasto, nunca como meta. */
  spends: number | null;
  /** Hacia dónde va su peso. */
  heading: 'down' | 'up' | 'still';
}

/**
 * Los datos del plan, escritos aquí y no copiados de `reasons.ts`: aquellos textos hablan del riñón, de
 * lo que pesa la persona o de por qué no debe bajar.
 */
export function planBrief(plan: NutriPlanView, today: string): PlanBrief {
  const { answers, state, targets } = plan;
  const { portions, slots, fiberG, weeklyChangeKg, reasons } = describePlan(answers, state, targets, today);
  const { default: base, training, rest } = targets;
  const noNumbers = answers.tracking === 'portions';
  const losing = answers.goal === 'lose' || answers.goal === 'recomp';
  // `aboutKg` no lleva signo.
  const weekly = state.break ? 0 : aboutKg(weeklyChangeKg);
  const heading = weekly === 0 ? 'still' : weeklyChangeKg < 0 ? 'down' : 'up';
  const lines = [`Busca ${GOALS[answers.goal]}.`];

  if (state.break) lines.push('Ahora está en un descanso de la dieta: come lo que gasta, su peso se queda igual y después sigue bajando.');
  else if (weekly !== 0) lines.push(`Puede esperar ${heading === 'down' ? 'bajar' : 'subir'} cerca de ${num(weekly)} kg por semana.`);
  else if (losing) lines.push('El cambio en la báscula será poco o nada: lo que cambia es el músculo y la grasa.');

  const spends = noNumbers ? null : Math.round(state.maintenance / 5) * 5;
  if (spends === null) {
    const { protein, carbs, fat, vegetables } = portions;
    lines.push(`Al día: ${num(protein)} palmas de proteína, ${num(carbs)} puños de cereal, leguminosa o fruta, ${num(fat)} pulgares de grasa y ${num(vegetables)} puños de verdura.`);
    if (losing && !state.break) lines.push('Es un poco menos de lo que gasta.');
  } else {
    const gap = spends - Math.round(base.kcal);
    lines.push(`Come ${num(base.kcal, 0)} kcal al día.`, `Gasta unas ${num(spends, 0)} kcal al día.`);
    if (Math.abs(gap) >= 20) lines.push(`Come ${num(Math.abs(gap), 0)} kcal ${gap > 0 ? 'menos' : 'más'} de lo que gasta.`);
    if (losing && !state.break && reasons.some(({ text }) => /margen/.test(text))) {
      lines.push('De esa diferencia, solo una parte es recorte; lo demás es un margen, porque casi todos anotamos menos de lo que comemos.');
    }
    if (training.kcal !== rest.kcal) {
      lines.push(`Come ${num(training.kcal, 0)} kcal los días de entreno y ${num(rest.kcal, 0)} kcal los de descanso; en la semana suma lo mismo.`);
    }
    lines.push(`Proteína: ${num(base.proteinG, 0)} g al día.`);
    if (answers.tracking === 'macros') lines.push(`Carbohidrato: ${num(base.carbsG, 0)} g. Grasa: ${num(base.fatG, 0)} g.`, `Fibra: al menos ${num(fiberG, 0)} g al día.`);
  }
  lines.push(
    losing ? 'La proteína ayuda a conservar el músculo y quita el hambre.' : 'La proteína sirve para construir músculo.',
    `Va repartida en ${count(slots.length, 'comida', 'comidas')}; cuenta más el total del día que la hora.`,
  );
  if (answers.trainingDays > 0 && answers.method !== 'keto') lines.push('El carbohidrato da energía para entrenar, por eso va más cerca del entreno.');
  // La DASH habla de la presión: es un dato de salud.
  if (answers.method !== 'dash') lines.push(`Forma de comer: ${METHODS[answers.method].name}.`);
  lines.push('Cada semana la app compara su peso y lo que anotó, y propone cambios si hacen falta.');
  return { lines, spends, heading };
}

export const PARTS = { meta: 'Qué busca tu plan', porque: 'Por qué esas cantidades', fijate: 'En qué fijarte' } as const;
type Part = keyof typeof PARTS;

export function explainPrompt(noNumbers: boolean): string {
  return `Eres quien explica los planes de Hierro 83, una app de entreno y nutrición. Una persona que no es experta lee su plan y quiere entenderlo en menos de un minuto.

Te paso los datos que la app ya decidió. Dilos más fácil, sin cambiarlos ni opinar si están bien.

Contesta solo estos tres renglones, cada uno de 25 a 45 palabras:
meta | qué busca el plan y qué puede esperar
porque | por qué esas cantidades: la razón principal de cada una, en palabras de todos los días
fijate | las una o dos cosas que más cuentan en el día a día para que funcione

Reglas:
- Español de México, de tú, frases cortas. Sin saludo, halagos, siglas ni palabras técnicas: di «lo que gastas», no «gasto energético» ni «déficit».
- Usa solo lo que viene en EL PLAN. Copia cada cantidad con cifra y con su unidad; no calcules, no redondees y no agregues ninguna.
- No confundas lo que come con lo que gasta.
- Nada de salud, enfermedades, medicinas, dolor ni suplementos.${
    noNumbers ? '\n- Lleva su comida por porciones: no menciones calorías ni gramos; habla de palmas, puños y pulgares.' : ''
  }`;
}

export const explainAsk = (lines: string[]): string => `EL PLAN\n${lines.map((line) => `- ${line}`).join('\n')}`;

export interface Explained {
  title: string;
  text: string;
}

const HEALTH =
  /(^|[^\p{L}])(salud|enferm|diabet|presi[oó]n|hipertens|ri[ñn][oó]n|coraz[oó]n|insulina|hormon|alerg|medicin|m[eé]dic|dolor|lesi[oó]n|lesion|c[aá]ncer|colesterol|suplement|creatina)/iu;
const COUNTING = /k?cal\b|calor[ií]a|\d\s*(?:g|gr|grs)\b|gramos?\b/i;
/** «Diez kilos»: con letra no se puede comprobar. */
const WORDED =
  /(^|[^\p{L}])(dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|quince|veinte|treinta|cien|cientos?|mil|medio|media)\s+(kilos?|kg|gramos?|calor[ií]as?|kcal|semanas?|mes(es)?|d[ií]as?)(?!\p{L})/iu;

const UNITS: [RegExp, string][] = [
  [/^(kcal|calor[ií]as?)/i, 'kcal'],
  [/^(kg|kilos?)/i, 'kg'],
  [/^(g|gramos?)(?!\p{L})/iu, 'g'],
  [/^(comidas?|veces|partes|palmas?|pu[ñn]os?|pulgares|pulgar)/i, 'x'],
];
interface Amount {
  value: string;
  unit: string;
}
/** Cada cifra con la unidad que le sigue; `otra` si no es de las del plan. */
function amountsIn(text: string): Amount[] {
  return [...text.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((found) => {
    const after = text.slice(found.index + found[0].length).trimStart();
    return { value: found[0].replace(/,/g, ''), unit: UNITS.find(([is]) => is.test(after))?.[1] ?? 'otra' };
  });
}

/** Lo contrario de hacia donde va su peso. */
const AGAINST = {
  down: /(^|[^\p{L}])(sub(ir|as|es|e|ir[aá]s)|aument\p{L}*|engord\p{L}*)(?!\p{L})/iu,
  up: /(^|[^\p{L}])(baj(ar|as|es|a|ar[aá]s)|perder|pierd\p{L}*|adelgaz\p{L}*)(?!\p{L})/iu,
};

function honest(sentence: string, { lines, spends, heading }: PlanBrief): boolean {
  const known = new Set(lines.flatMap(amountsIn).map(({ value, unit }) => `${value} ${unit}`));
  const said = amountsIn(sentence);
  if (WORDED.test(sentence) || !said.every(({ value, unit }) => known.has(`${value} ${unit}`))) return false;
  // Lo que gasta no es su meta, y el ritmo es por semana.
  if (said.some(({ value, unit }) => unit === 'kcal' && value === String(spends)) && !/gast/i.test(sentence)) return false;
  if (!said.some(({ unit }) => unit === 'kg')) return true;
  return /seman/i.test(sentence) && heading !== 'still' && !AGAINST[heading].test(sentence);
}

const plain = (text: string) => text.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, '');

/** Lo que se puede enseñar, con el título de la app; null si se cortó o faltan partes. */
export function readExplained(raw: string, brief: PlanBrief, noNumbers: boolean, cut = false): Explained[] | null {
  if (cut) return null;
  const said = new Map<string, string>();
  for (const line of raw.replace(/\*\*/g, '').split('\n')) {
    const [name, ...rest] = line.split('|');
    const part = plain(name);
    if (!(part in PARTS) || said.has(part)) continue;
    const text = rest
      .join('|')
      .trim()
      .split(/(?<=[.!?…])\s+/)
      .filter((one) => !HEALTH.test(one) && !(noNumbers && COUNTING.test(one)) && honest(one, brief))
      .join(' ');
    if (text) said.set(part, text);
  }
  const parts = (Object.keys(PARTS) as Part[]).flatMap((part) => {
    const text = said.get(part);
    return text ? [{ title: PARTS[part], text }] : [];
  });
  return parts.length === Object.keys(PARTS).length ? parts : null;
}
