/** Texto de las series previstas. Puro. */
import type { PlannedSet } from './types';

function describe(set: PlannedSet): string {
  const reps =
    set.repsMax && set.repsMax > set.reps
      ? `${set.reps}–${set.repsMax}`
      : `${set.reps}`;
  const count = set.amrap ? `${reps}+` : reps;
  const rir = set.rir == null ? '' : ` · RIR ${set.rir}`;
  if (set.weightKg == null) return `${count} reps${rir}`;
  const pct = set.pct == null ? '' : ` (${set.pct}%)`;
  return `${count} × ${set.weightKg} kg${pct}${rir}`;
}

/** Junta las series iguales seguidas: «5 series: 10 × 72.5 kg (50%)». */
export function formatSets(sets: PlannedSet[]): string[] {
  const groups: Array<{ text: string; count: number }> = [];
  for (const set of sets) {
    const text = describe(set);
    const last = groups[groups.length - 1];
    if (last?.text === text) last.count += 1;
    else groups.push({ text, count: 1 });
  }
  return groups.map(({ text, count }) =>
    count > 1 ? `${count} series: ${text}` : text,
  );
}

/** YYYY-MM-DD de hoy en America/Mexico_City. */
export function todayLocal(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
  }).format(now);
}
