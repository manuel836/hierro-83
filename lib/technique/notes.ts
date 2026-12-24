/** Lo que se le dice a la persona sobre su serie. Puro. */
import { num } from '../format';
import { overview } from './reps';
import type { Analysis } from './types';

type Note = { tone: 'good' | 'warn' | 'info'; text: string };

/** «la 6, la 7 y la 8». */
function list(indexes: number[]): string {
  const names = indexes.map((i) => `la ${i + 1}`);
  const last = names.pop();
  return names.length ? `${names.join(', ')} y ${last}` : `${last}`;
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function rangeNote(a: Analysis, bestCm: number, short: number[]): Note {
  if (!short.length) {
    const who = a.reps.some((rep) => rep.hidden) ? 'demás' : a.reps.length;
    return { tone: 'good', text: `Las ${who} llegaron completas.` };
  }
  if (short.length === 1) {
    // Hacia abajo: una corta nunca debe leerse como «95 %».
    const pct = Math.floor((a.reps[short[0]].rangeCm / bestCm) * 100);
    const text = `${capital(list(short))} se quedó corta: ${num(pct)} % de tu mejor repetición.`;
    return { tone: 'warn', text };
  }
  if (short.length === 2) return { tone: 'warn', text: `${capital(list(short))} se quedaron cortas.` };
  return { tone: 'warn', text: `${short.length} de ${a.reps.length} se quedaron cortas: ${list(short)}.` };
}

function hiddenNote(hidden: number[]): Note {
  const doubt = hidden.length === 1 ? 'su medida puede fallar' : 'sus medidas pueden fallar';
  return { tone: 'warn', text: `En ${list(hidden)} algo tapó el disco: ${doubt}.` };
}

function speedNote(lossPct: number): Note {
  const pct = Math.round(lossPct);
  if (pct < 10) return { tone: 'good', text: 'Velocidad pareja de principio a fin.' };
  const text = `La última subió ${num(pct)} % más lenta que la mejor`;
  return pct < 20 ? { tone: 'info', text: `${text}.` } : { tone: 'warn', text: `${text}: ya había cansancio.` };
}

function pauseNote(a: Analysis): Note | null {
  const pauses = a.reps.flatMap((rep) => (rep.pauseS === null || rep.hidden ? [] : [rep.pauseS]));
  if (!pauses.length) return null;
  const least = num(Math.min(...pauses), 1);
  const most = num(Math.max(...pauses), 1);
  if (most === '0') return null;
  const range = least === most ? `${most} s` : `de ${least} a ${most} s`;
  return { tone: 'info', text: `Pausa en el pecho: ${range}.` };
}

export function notes(a: Analysis): Note[] {
  const { bestCm, short, lossPct } = overview(a);
  const out: Note[] = [];
  const hidden = a.reps.flatMap((rep, i) => (rep.hidden ? [i] : []));
  if (hidden.length) out.push(hiddenNote(hidden));
  if (a.reps.length - hidden.length > 1) out.push(rangeNote(a, bestCm, short));
  if (lossPct !== null) out.push(speedNote(lossPct));
  const last = a.reps.at(-1);
  if (last && !last.hidden && last.stickPct !== null) {
    out.push({ tone: 'info', text: `En la última te frenaste al ${num(last.stickPct)} % de la subida.` });
  }
  const pause = a.lift === 'bench' ? pauseNote(a) : null;
  if (pause) out.push(pause);
  return out;
}
