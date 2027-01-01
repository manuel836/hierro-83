/** La rutina mientras el coach la arma en su teléfono. Sin red y sin React. */
import {
  fillWeeks,
  MAX_DAY_EXERCISES,
  resizeWeeks,
  tooHeavy,
  type Cell,
  type RoutineDay,
  type RoutineExercise,
} from '../../lib/coach/routine';
import type { RoutineDesk, RoutineSend, RoutineSource } from '../../lib/coach/types';
import { num } from '../../lib/format';
import { WEEKDAY_LABELS } from '../../lib/planner/focus';

export const MAX_NAME = 80;
/** Los topes que acepta el servidor. */
export const MAX_SETS = 12;
export const MAX_KG = 600;
export const DEFAULT_REST = 120;

export interface BuilderExercise extends RoutineExercise {
  /** Kg que sube cada semana. */
  step: number;
  deload: boolean;
}
export interface BuilderDay {
  weekday: number;
  title: string;
  exercises: BuilderExercise[];
}
export interface Draft {
  id: string;
  name: string;
  note: string;
  weeks: number;
  days: BuilderDay[];
  /** Ya se intentó mandar: si cambia algo, es otro envío. */
  tried?: boolean;
}

type Current = NonNullable<RoutineDesk['current']>;
type First = Pick<Cell, 'sets' | 'reps' | 'repsMax' | 'kg' | 'rir'>;

/** Las semanas desde `from`, llenas a partir de `first`; las de antes no se tocan. */
function fill(first: Cell, cells: Cell[], weeks: number, from: number, step: number, deload: boolean): Cell[] {
  const left = weeks - from;
  const tail = left === 1 ? [{ ...first }] : fillWeeks(first, left, { step, deload });
  return [...cells.slice(0, from), ...tail];
}

const same = (a: Cell, b: Cell) =>
  a.sets === b.sets && a.reps === b.reps && a.repsMax === b.repsMax && a.kg === b.kg && a.rir === b.rir && a.deload === b.deload;

/** ¿Hay semanas corregidas a mano? Entonces ya no salen solas de la primera. */
export function isEdited(e: BuilderExercise, from: number): boolean {
  const filled = fill(e.cells[from], e.cells, e.cells.length, from, e.step, e.deload);
  return filled.some((cell, i) => !same(cell, e.cells[i]));
}

/** Cambia la primera semana, la subida o la descarga y vuelve a llenar la tabla. */
export function refill(
  e: BuilderExercise,
  from: number,
  change: Partial<First> & { step?: number; deload?: boolean },
): BuilderExercise {
  const { step = e.step, deload = e.deload, ...first } = change;
  return { ...e, step, deload, cells: fill({ ...e.cells[from], ...first }, e.cells, e.cells.length, from, step, deload) };
}

export function resize(e: BuilderExercise, weeks: number, from: number): BuilderExercise {
  const cells = resizeWeeks(e.cells, weeks);
  // Con semanas corregidas a mano, o si solo falta la de descarga, no se vuelve a llenar: se alarga o se corta.
  if (isEdited(e, from) || e.cells[from].deload) return { ...e, cells, deload: weeks - from > 1 && cells[weeks - 1].deload };
  return { ...e, cells: fill(e.cells[from], cells, weeks, from, e.step, e.deload) };
}

export function newExercise(
  base: { exerciseId: string; name: string; restS?: number | null; notes?: string },
  weeks: number,
  first: Partial<First> = {},
): BuilderExercise {
  const cell: Cell = { sets: 3, reps: 8, repsMax: 12, kg: null, rir: null, deload: false, ...first };
  return {
    exerciseId: base.exerciseId,
    name: base.name,
    restS: base.restS ?? DEFAULT_REST,
    notes: base.notes ?? '',
    cells: fill(cell, [], weeks, 0, 0, false),
    step: 0,
    deload: false,
  };
}

export function fromSource(source: RoutineSource, weeks: number): BuilderExercise[] {
  // Una rutina guardada puede traer cifras fuera de lo que se puede mandar.
  const within = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
  return source.exercises.slice(0, MAX_DAY_EXERCISES).map((e) => {
    const reps = e.repMin ?? e.repMax;
    return newExercise({ ...e, restS: e.restS === null ? null : within(e.restS, 0, 900) }, weeks, {
      sets: within(e.sets ?? 3, 1, MAX_SETS),
      reps: within(reps ?? 8, 1, 50),
      repsMax: reps === null ? 12 : e.repMax !== null && e.repMax > reps ? within(e.repMax, 1, 60) : null,
      rir: e.rir === null ? null : within(e.rir, 0, 10),
    });
  });
}

/** Lo que ya mandó, con la subida y la descarga leídas de sus semanas. */
function readExercise(e: RoutineExercise, from: number): BuilderExercise {
  const [first, second] = e.cells.slice(from);
  const deload = e.cells.length - from > 1 && e.cells[e.cells.length - 1].deload;
  const step =
    second && !second.deload && first?.kg != null && second.kg !== null ? Math.max(0, second.kg - first.kg) : 0;
  return { ...e, step, deload };
}

export const emptyDraft = (): Draft => ({ id: crypto.randomUUID(), name: '', note: '', weeks: 4, days: [] });

export const draftFrom = (current: Current): Draft => ({
  id: crypto.randomUUID(),
  name: current.name,
  note: '',
  weeks: current.weeks,
  days: current.days.map((day) => ({
    ...day,
    exercises: day.exercises.map((e) => readExercise(e, (current.fromWeek ?? 1) - 1)),
  })),
});

/** Un borrador del cambio puede ser de antes de que avanzara: lo ya empezado vuelve a como está. */
export function catchUp(draft: Draft, current: Current): Draft | null {
  const weekdays = (days: { weekday: number }[]) => days.map((d) => d.weekday).sort().join();
  if (weekdays(draft.days) !== weekdays(current.days)) return null;
  const from = (current.fromWeek ?? 1) - 1;
  const weeks = Math.max(draft.weeks, from + 1);
  return {
    ...draft,
    weeks,
    days: draft.days.map((day) => ({
      ...day,
      exercises: day.exercises.map((e) => {
        const past = current.days
          .find((d) => d.weekday === day.weekday)
          ?.exercises.find((x) => x.exerciseId === e.exerciseId);
        const cells = resizeWeeks(e.cells, weeks);
        return { ...e, cells: past ? [...past.cells.slice(0, from), ...cells.slice(from)] : cells };
      }),
    })),
  };
}

/** Un rango al revés no es rango, y el peso va a centésimas. */
const tidy = (cell: Cell): Cell => ({
  ...cell,
  repsMax: cell.repsMax !== null && cell.repsMax > cell.reps ? cell.repsMax : null,
  kg: cell.kg === null ? null : Math.min(MAX_KG, Math.round(cell.kg * 100) / 100),
});

export const titleOf = (day: BuilderDay, index: number): string => day.title.trim() || `Día ${index + 1}`;

/** Los días como viajan: de lunes a domingo y sin lo que solo sirve para armar. */
export const routineDays = (draft: Draft): RoutineDay[] =>
  [...draft.days]
    .sort((a, b) => a.weekday - b.weekday)
    .map((day, i) => ({
      weekday: day.weekday,
      title: titleOf(day, i),
      exercises: day.exercises.map(({ exerciseId, name, restS, notes, cells }) => ({
        exerciseId,
        name,
        restS,
        notes: notes.trim(),
        cells: cells.map(tidy),
      })),
    }));

export const toSend = (draft: Draft, current: Current | null): RoutineSend => ({
  id: draft.id,
  name: draft.name.trim(),
  note: draft.note.trim(),
  weeks: draft.weeks,
  days: routineDays(draft),
  update: current ? { programId: current.programId, fromWeek: current.fromWeek! } : null,
});

export interface Problems {
  name?: string;
  days?: string;
  day: Record<number, string>;
}

export function problemsOf(draft: Draft): Problems | null {
  const problems: Problems = { day: {} };
  if (!draft.name.trim()) problems.name = 'Ponle un nombre a la rutina.';
  if (draft.days.length === 0) problems.days = 'Elige al menos un día.';
  for (const day of draft.days) {
    if (day.exercises.length === 0) {
      problems.day[day.weekday] = `El ${WEEKDAY_LABELS[day.weekday].toLowerCase()} no tiene ejercicios.`;
    }
  }
  return problems.name || problems.days || Object.keys(problems.day).length ? problems : null;
}

/** «4 × 5 · 100 → 107.5 kg · RIR 2» */
export function summary(e: BuilderExercise, from: number): string {
  const first = e.cells[from];
  const top = [...e.cells.slice(from)].reverse().find((cell) => !cell.deload) ?? first;
  const reps = first.repsMax !== null && first.repsMax > first.reps ? `${first.reps}–${first.repsMax}` : `${first.reps}`;
  const kg =
    first.kg === null
      ? 'peso sugerido'
      : top.kg !== null && top.kg !== first.kg
        ? `${num(first.kg)} → ${num(top.kg)} kg`
        : `${num(first.kg)} kg`;
  const last = e.cells[e.cells.length - 1];
  return [`${first.sets} × ${reps}`, kg, first.rir !== null && `RIR ${first.rir}`, last.deload && 'con descarga']
    .filter(Boolean)
    .join(' · ');
}

export function heavyWarning(e: BuilderExercise, from: number, maxKg: number | null): string | null {
  for (let i = from; i < e.cells.length; i++) {
    const needs = tooHeavy(e.cells[i], maxKg);
    if (needs !== null) {
      return `La semana ${i + 1} pide un máximo de ${needs} kg y el suyo estimado es de ${Math.round(maxKg!)}. Revísalo.`;
    }
  }
  return null;
}

export const draftKey = (clientId: string, update: boolean) => `h83-rutina-${clientId}${update ? '-cambio' : ''}`;

export interface Saved {
  draft: Draft;
  programId: string | null;
}

/** Sin almacenamiento (modo privado) solo se pierde el borrador. */
export function readSaved(key: string): Saved | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as Saved | null;
    return saved && Array.isArray(saved.draft?.days) ? saved : null;
  } catch {
    return null;
  }
}

export function writeSaved(key: string, saved: Saved | null): void {
  try {
    if (saved) localStorage.setItem(key, JSON.stringify(saved));
    else localStorage.removeItem(key);
  } catch {
    // Lleno o bloqueado.
  }
}
