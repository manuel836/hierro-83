/**
 * Fechas del historial (puro). Una fecha es siempre `AAAA-MM-DD`
 * local de America/Mexico_City; las semanas van de lunes a domingo.
 * La aritmética se hace en UTC para que no dependa del dispositivo.
 */
export function toLocalDate(instant: string | Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(instant));
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Días de una fecha a otra; negativo, si ya pasó. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** La fecha que trae un enlace, si es AAAA-MM-DD y existe; si no, null. */
export function dateParam(value: string | null | undefined): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(value))) return null;
  return addDays(value, 0) === value ? value : null;
}

/** Una parte de la fecha en palabras, sin el punto de las abreviaturas. */
export const datePart = (date: string, options: Intl.DateTimeFormatOptions): string =>
  new Intl.DateTimeFormat('es-MX', { timeZone: 'UTC', ...options })
    .format(new Date(`${date}T12:00:00Z`))
    .replace('.', '');

/** «22 dic»; si es de otro año que `today`, «22 dic 2026». */
export function shortDate(date: string, today = date): string {
  const year = date.slice(0, 4) === today.slice(0, 4) ? '' : ` ${date.slice(0, 4)}`;
  return `${datePart(date, { day: 'numeric' })} ${datePart(date, { month: 'short' })}${year}`;
}

/** Lunes de la semana de una fecha. */
export function weekStartOf(date: string): string {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addDays(date, -((day + 6) % 7));
}

/** `AAAA-MM` desplazado `delta` meses. */
export function shiftMonth(month: string, delta: number): string {
  const [year, m] = month.split('-').map(Number);
  return new Date(Date.UTC(year, m - 1 + delta, 1)).toISOString().slice(0, 7);
}

/** Semanas del mes, lunes a domingo; null en los huecos de otros meses. */
export function monthGrid(month: string): (string | null)[][] {
  const first = `${month}-01`;
  const last = addDays(`${shiftMonth(month, 1)}-01`, -1);
  const weeks: (string | null)[][] = [];
  for (let start = weekStartOf(first); start <= last; start = addDays(start, 7)) {
    weeks.push(
      Array.from({ length: 7 }, (_, i) => {
        const date = addDays(start, i);
        return date.startsWith(month) ? date : null;
      }),
    );
  }
  return weeks;
}

/**
 * Semanas seguidas con al menos un entreno, hasta la de `today`.
 * La semana en curso sin entreno aún no rompe la racha.
 */
export function weekStreak(dates: readonly string[], today: string): number {
  const trained = new Set(dates.map(weekStartOf));
  let week = weekStartOf(today);
  if (!trained.has(week)) week = addDays(week, -7);
  let streak = 0;
  while (trained.has(week)) {
    streak += 1;
    week = addDays(week, -7);
  }
  return streak;
}
