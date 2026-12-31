/** Un análisis contra los de otros días: con cuáles se compara y qué se puede afirmar. Puro. */
import { num } from '../format';
import { shortDate } from '../stats/calendar';
import type { Tip } from './advice';
import type { TechniqueEvidenceId } from './evidence';
import type { LoggedRep, LoggedSet } from './log';

/** Hasta esta diferencia, el peso es parecido: 5 %, o el salto de disco más chico. */
const SIMILAR = 0.05;
const SMALLEST_JUMP_KG = 2.5;
/** En banca y peso muerto, con otro recorrido es otra variante (agarre, sumo). */
export const SAME_RANGE = 0.12;
const MOST = 3;
/** m/s desde los que el cambio no es error de la medida; cerca de 5 % del máximo (Martínez-Cava 2020). */
const SPEED_CHANGE = 0.07;
/** Grados: lo que pueden fallar dos videos juntos. */
export const DEPTH_CHANGE = 8;

export interface Summary {
  /** Repeticiones que llegaron arriba. */
  count: number;
  /** m/s de la mejor; lo demás, la mediana. */
  up: number | null;
  depth: number | null;
  lean: number | null;
  down: number | null;
  pause: number | null;
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const half = sorted.length / 2;
  return (sorted[Math.floor(half)] + sorted[Math.ceil(half) - 1]) / 2;
}

const trusted = ({ reps }: LoggedSet) => reps.filter(({ mark }) => mark === null || mark === 'short');

export function summary(set: LoggedSet): Summary {
  const reps = trusted(set);
  const middle = (pick: (rep: LoggedRep) => number | null) => median(reps.flatMap((rep) => pick(rep) ?? []));
  return {
    count: set.reps.filter(({ mark }) => mark !== 'failed').length,
    up: reps.length ? Math.max(...reps.map(({ up }) => up)) : null,
    depth: middle((rep) => rep.depth),
    lean: middle((rep) => rep.lean),
    down: middle((rep) => rep.down),
    pause: middle((rep) => rep.pause),
  };
}

export const range = (set: LoggedSet) => median(trusted(set).map(({ cm }) => cm));

/** Antes de este día el anillo podía quedar chico sin avisar, y eso alargaba los centímetros. */
const RING_FIXED = '2027-01-01';

function comparable(now: LoggedSet, set: LoggedSet): boolean {
  if (now.kg === null || set.kg === null) return false;
  if (set.lift !== now.lift || set.day >= now.day || set.clientId === now.clientId) return false;
  if (Math.abs(set.kg - now.kg) > Math.max(now.kg * SIMILAR, SMALLEST_JUMP_KG)) return false;
  // En sentadilla, bajar más es justo lo que se quiere ver; salvo contra una serie que pudo salir inflada.
  if (now.lift === 'squat' && set.day >= RING_FIXED) return true;
  const [mine, other] = [range(now), range(set)];
  return mine === null || other === null || Math.abs(other - mine) <= mine * SAME_RANGE;
}

/** Hasta tres series parecidas de días anteriores, una por día, de la más vieja a la más nueva. */
export function similarSets(now: LoggedSet, log: LoggedSet[]): LoggedSet[] {
  const off = (set: LoggedSet) => Math.abs(set.kg! - now.kg!);
  const byDay = new Map<string, LoggedSet>();
  for (const set of log.filter((one) => comparable(now, one))) {
    const best = byDay.get(set.day);
    const faster = best && off(set) === off(best) && (summary(set).up ?? 0) > (summary(best).up ?? 0);
    if (!best || off(set) < off(best) || faster) byDay.set(set.day, set);
  }
  return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day)).slice(-MOST);
}

/** `since`: las que hubo entre esa y hoy. Lo que empeoró no se dice si desde entonces ya venía mejorando. */
type Change = (now: LoggedSet, before: LoggedSet, since: LoggedSet[]) => Tip | null;
const stillWorse = (now: LoggedSet, since: LoggedSet[], pick: (s: Summary) => number | null) =>
  since.every((set) => (pick(summary(set)) ?? Infinity) >= (pick(summary(now)) ?? Infinity));
const tip = (title: string, text: string, ...evidence: TechniqueEvidenceId[]): Tip => ({ title, text, evidence });
/** «0.10», como en las tablas. */
export const speedText = (value: number) => value.toFixed(2);
/** Se restan como se leen: que 0.50 y 0.44 nunca den «0.07». */
export const minus = (a: number, b: number, decimals: number) =>
  Number((Number(a.toFixed(decimals)) - Number(b.toFixed(decimals))).toFixed(decimals));

/** Cuánto más rápido subió y con cuántos kilos más; null si una de las dos no se midió. */
function against(now: LoggedSet, before: LoggedSet): { faster: number; kilos: number } | null {
  const [mine, other] = [summary(now).up, summary(before).up];
  if (mine === null || other === null || now.kg === null || before.kg === null) return null;
  return { faster: minus(mine, other, 2), kilos: minus(now.kg, before.kg, 2) };
}

const speedChange: Change = (now, before, since) => {
  const found = against(now, before);
  if (!found) return null;
  const { faster, kilos } = found;
  const when = shortDate(before.day, now.day);
  const weight = kilos === 0 ? 'el mismo peso' : `${num(Math.abs(kilos))} kg ${kilos > 0 ? 'más' : 'menos'}`;
  // Con más peso se sube más lento, y con menos, más rápido: eso solo no dice nada.
  if (faster >= SPEED_CHANGE && kilos >= 0) {
    const text = `Subes ${speedText(faster)} m/s más rápido que el ${when} con ${weight}.`;
    return tip('Vas más fuerte', text, 'gonzalez-badillo-2010', 'martinez-cava-2020');
  }
  if (faster <= -SPEED_CHANGE && kilos <= 0 && stillWorse(now, since, ({ up }) => up)) {
    const text = `Subes ${speedText(-faster)} m/s más lento que el ${when} con ${weight}. Puede ser cansancio o un mal día; si se repite, baja la carga una semana.`;
    return tip('Subes más lento', text, 'gonzalez-badillo-2010', 'martinez-cava-2020');
  }
  return null;
};

const depthChange: Change = (now, before, since) => {
  const [mine, other] = [summary(now).depth, summary(before).depth];
  if (now.lift !== 'squat' || mine === null || other === null) return null;
  const deeper = minus(mine, other, 0);
  if (Math.abs(deeper) < DEPTH_CHANGE) return null;
  const when = shortDate(before.day, now.day);
  if (deeper > 0) return tip('Bajas más que antes', `Tu muslo queda ${num(deeper)}° más abajo que el ${when}.`);
  if (!stillWorse(now, since, ({ depth }) => depth)) return null;
  return tip('Bajas menos que antes', `Tu muslo queda ${num(-deeper)}° más arriba que el ${when}.`);
};

/** Cuando `progress` no da nada: por qué. `past`: con una al menos. */
export function noProgress(now: LoggedSet, past: LoggedSet[]): string {
  const found = against(now, past[past.length - 1]);
  if (!found) return 'La velocidad no se pudo medir bien: no hay con qué comparar.';
  if (Math.abs(found.faster) < SPEED_CHANGE) return 'Vas parejo con la última vez: el cambio no pasa del error de medir.';
  return found.kilos > 0
    ? 'Subes más lento, pero con más peso es lo normal.'
    : 'Subes más rápido, pero con menos peso es lo normal.';
}

/** Qué cambió, contra la más nueva que ya lo muestre. `past`: de la más vieja a la más nueva. */
export function progress(now: LoggedSet, past: LoggedSet[]): Tip[] {
  return [speedChange, depthChange].flatMap((change) => {
    for (let i = past.length - 1; i >= 0; i--) {
      const found = change(now, past[i], past.slice(i + 1));
      if (found) return [found];
    }
    return [];
  });
}
