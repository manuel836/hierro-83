/** La competencia se queda en el teléfono: ahí no suele haber señal, y dura un día. */
import type { ActiveProgram } from '../programs/store';
import { findProgram } from '../programs/catalog';
import { LIFT_SLUGS } from '../stats/powerlifting';
import { nearest } from './attempts';
import { freshDay, tally } from './day';
import { LIFTS, type Meet } from './types';

const KEY = 'h83-competencia';

export function readMeet(): Meet | null {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Meet | null;
    return kept?.id && kept.lifts && kept.clock ? kept : null;
  } catch {
    return null;
  }
}

/** false: no cupo, y se perdería al cerrar la app. */
export function keepMeet(meet: Meet | null): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(meet));
    return true;
  } catch {
    return false;
  }
}

/** Un resultado con marcas que todavía no pasa al historial: al salir de la cuenta se perdería. */
export function hasUnsavedResult(): boolean {
  const meet = readMeet();
  return Boolean(meet?.started && !meet.saved && Object.keys(tally(meet).best).length);
}

/** Con la fecha y los máximos de su programa, si tiene. */
export function firstMeet(id: string, program: ActiveProgram | null, today: string): Meet {
  const config = program?.config;
  const factor = findProgram(program?.slug ?? null)?.maxFactor ?? 1;
  const date = config?.planner?.powerlifting?.meetDate ?? null;
  const lifts: Meet['lifts'] = {};
  for (const lift of LIFTS) {
    const max = config?.trainingMax?.[LIFT_SLUGS[lift]];
    if (max) lifts[lift] = freshDay(nearest(max / factor), 'normal');
  }
  return {
    id,
    date: date && date >= today ? date : null,
    style: 'normal',
    lifts,
    clock: { startsAt: '09:00', lifters: 12, groups: 1, group: 1, before: 6, late: 0 },
    started: false,
    saved: false,
  };
}
