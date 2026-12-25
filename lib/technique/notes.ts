/** Lo que se le dice a la persona sobre su serie. Puro. */
import { num } from '../format';
import { overview } from './reps';
import type { Analysis, Rep } from './types';

/** Movimiento de cámara que vale la pena mencionar. */
const SHAKY_CM = 3;

/** Grados del paralelo dentro de los que no se afirma nada: es lo que puede fallar la medida. */
const DEPTH_DOUBT = 5;

/** `degrees`: cuánto pasó del paralelo; negativo, le faltó. */
export function gradeDepth(degrees: number): 'good' | 'close' | 'high' {
  if (degrees >= DEPTH_DOUBT) return 'good';
  return degrees > -DEPTH_DOUBT ? 'close' : 'high';
}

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

function longNote(long: number[]): Note {
  const [grew, measure] =
    long.length === 1
      ? ['salió más larga', 'su medida puede']
      : ['salieron más largas', 'sus medidas pueden'];
  return { tone: 'info', text: `${capital(list(long))} ${grew} que las demás: ${measure} fallar.` };
}

function rangeNote(a: Analysis, bestCm: number, short: number[], long: number[]): Note {
  if (!short.length) {
    // «Completas» sería prometer de más: se comparan con la mejor, y esa pudo quedarse alta.
    const apart = long.length > 0 || a.reps.some((rep) => rep.doubt || rep.failed);
    const who = apart ? 'demás' : a.reps.length;
    return { tone: 'good', text: `Recorrido parejo en las ${who}.` };
  }
  if (short.length === 1) {
    // Hacia abajo: una corta nunca debe leerse como «95 %».
    const pct = Math.floor((a.reps[short[0]].rangeCm / bestCm) * 100);
    const best = long.length ? 'las demás' : 'tu mejor repetición';
    const text = `${capital(list(short))} se quedó corta: ${num(pct)} % de ${best}.`;
    return { tone: 'warn', text };
  }
  if (short.length === 2) return { tone: 'warn', text: `${capital(list(short))} se quedaron cortas.` };
  return { tone: 'warn', text: `${short.length} de ${a.reps.length} se quedaron cortas: ${list(short)}.` };
}

/** Lo que explica por qué una repetición no se juzga como las demás. */
function troubleNotes(a: Analysis): Note[] {
  const which = (test: (rep: Rep) => boolean) => a.reps.flatMap((rep, i) => (test(rep) ? [i] : []));
  const out: Note[] = [];
  const add = (text: string) => out.push({ tone: 'warn', text });
  const failed = which((rep) => rep.failed);
  if (failed.length) add(`${capital(list(failed))} no ${failed.length === 1 ? 'llegó' : 'llegaron'} arriba.`);
  if (a.missed) add('Después hubo un intento más que no subió.');
  const doubt = (indexes: number[]) =>
    indexes.length === 1 ? 'su medida puede fallar' : 'sus medidas pueden fallar';
  const hidden = which((rep) => rep.doubt === 'hidden');
  if (hidden.length) add(`En ${list(hidden)} algo tapó el disco: ${doubt(hidden)}.`);
  const cut = which((rep) => rep.doubt === 'cut');
  if (cut.length) add(`El recorte deja a medias ${list(cut)}: ${doubt(cut)}.`);
  return out;
}

function speedNote(lossPct: number, last: string): Note {
  const pct = Math.round(lossPct);
  if (pct < 10) return { tone: 'good', text: 'Velocidad pareja de principio a fin.' };
  const text = `${last} subió ${num(pct)} % más lenta que la mejor`;
  return pct < 20 ? { tone: 'info', text: `${text}.` } : { tone: 'warn', text: `${text}: ya había cansancio.` };
}

function pauseNote(a: Analysis): Note | null {
  const pauses = a.reps.flatMap((rep) => (rep.pauseS === null || rep.doubt || rep.failed ? [] : [rep.pauseS]));
  // Menos que esto es rebotar o tocar y subir: no es una pausa.
  if (Math.max(0, ...pauses) < 0.2) return null;
  const least = num(Math.min(...pauses), 1);
  const most = num(Math.max(...pauses), 1);
  const range = least === most ? `${most} s` : `de ${least} a ${most} s`;
  return { tone: 'info', text: `Pausa en el pecho: ${range}.` };
}

export function notes(a: Analysis): Note[] {
  const { bestCm, short, long, lossPct } = overview(a);
  const out = troubleNotes(a);
  const judged = a.reps.filter((rep) => !rep.doubt && !rep.failed);
  if (long.length) out.push(longNote(long));
  if (judged.length > 1) out.push(rangeNote(a, bestCm, short, long));
  const gaveOut = a.missed || a.reps.some((rep) => rep.failed);
  if (lossPct !== null) out.push(speedNote(lossPct, gaveOut ? 'La última completa' : 'La última'));
  const last = a.reps.at(-1);
  if (last && !last.doubt && !last.failed && last.stickPct !== null) {
    out.push({ tone: 'info', text: `En la última te frenaste al ${num(last.stickPct)} % de la subida.` });
  }
  const pause = a.lift === 'bench' ? pauseNote(a) : null;
  if (pause) out.push(pause);
  if (a.cameraCm >= SHAKY_CM) {
    out.push({ tone: 'info', text: 'La cámara se movió y ya está descontado; con el teléfono fijo sale más exacto.' });
  }
  return out;
}
