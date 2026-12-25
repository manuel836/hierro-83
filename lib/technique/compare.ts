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
const SAME_RANGE = 0.12;
const MOST = 3;
/** m/s desde los que el cambio no es error de la medida; cerca de 5 % del máximo (Martínez-Cava 2020). */
const SPEED_CHANGE = 0.07;
/** Grados: lo que pueden fallar dos videos juntos. */
const DEPTH_CHANGE = 8;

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

const range = (set: LoggedSet) => median(trusted(set).map(({ cm }) => cm));

function comparable(now: LoggedSet, set: LoggedSet): boolean {
  if (now.kg === null || set.kg === null) return false;
  if (set.lift !== now.lift || set.day >= now.day || set.clientId === now.clientId) return false;
  if (Math.abs(set.kg - now.kg) > Math.max(now.kg * SIMILAR, SMALLEST_JUMP_KG)) return false;
  if (now.lift === 'squat') return true;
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

type Change = (now: LoggedSet, before: LoggedSet) => Tip | null;
const tip = (title: string, text: string, ...evidence: TechniqueEvidenceId[]): Tip => ({ title, text, evidence });
/** «0.10», como en las tablas. */
export const speedText = (value: number) => value.toFixed(2);
/** Con los decimales que se leen: 0.5 menos 0.43 no debe quedar en 0.0699. */
const minus = (a: number, b: number, decimals: number) => Number((a - b).toFixed(decimals));

const speedChange: Change = (now, before) => {
  const [mine, other] = [summary(now).up, summary(before).up];
  if (mine === null || other === null) return null;
  const faster = minus(mine, other, 2);
  const kilos = minus(now.kg ?? 0, before.kg ?? 0, 2);
  const when = shortDate(before.day, now.day);
  const weight = kilos === 0 ? 'el mismo peso' : `${num(Math.abs(kilos))} kg ${kilos > 0 ? 'más' : 'menos'}`;
  // Con más peso se sube más lento, y con menos, más rápido: eso solo no dice nada.
  if (faster >= SPEED_CHANGE && kilos >= 0) {
    const text = `Subes ${speedText(faster)} m/s más rápido que el ${when} con ${weight}.`;
    return tip('Vas más fuerte', text, 'gonzalez-badillo-2010', 'martinez-cava-2020');
  }
  if (faster <= -SPEED_CHANGE && kilos <= 0) {
    const text = `Subes ${speedText(-faster)} m/s más lento que el ${when} con ${weight}. Puede ser cansancio o un mal día; si se repite, baja la carga una semana.`;
    return tip('Subes más lento', text, 'gonzalez-badillo-2010', 'martinez-cava-2020');
  }
  return null;
};

const depthChange: Change = (now, before) => {
  const [mine, other] = [summary(now).depth, summary(before).depth];
  if (now.lift !== 'squat' || mine === null || other === null) return null;
  const deeper = minus(mine, other, 0);
  if (Math.abs(deeper) < DEPTH_CHANGE) return null;
  const when = shortDate(before.day, now.day);
  return deeper > 0
    ? tip('Bajas más que antes', `Tu muslo queda ${num(deeper)}° más abajo que el ${when}.`)
    : tip('Bajas menos que antes', `Tu muslo queda ${num(-deeper)}° más arriba que el ${when}.`);
};

/** Qué cambió, contra la más nueva que ya lo muestre. `past`: de la más vieja a la más nueva. */
export function progress(now: LoggedSet, past: LoggedSet[]): Tip[] {
  return [speedChange, depthChange].flatMap((change) => {
    for (const before of [...past].reverse()) {
      const found = change(now, before);
      if (found) return [found];
    }
    return [];
  });
}
