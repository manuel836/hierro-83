import { count, num } from '../../lib/format';
import type { AthleteWeek } from '../../lib/coach/types';
import { CARD } from './ui';

/** Los últimos 7 días. Sin dato no es cero: se dice. */
export default function AthleteWeekCard({ week }: { week: AthleteWeek }) {
  const change = week.weightChangeKg;
  const rows: [string, string | null][] = [
    ['Entrenos', num(week.workouts, 0)],
    [
      'Peso promedio',
      week.weightKg === null
        ? null
        : `${num(week.weightKg, 1)} kg${
            change === null ? '' : ` (${change > 0 ? '+' : change < 0 ? '−' : ''}${num(Math.abs(change), 1)} kg)`
          }`,
    ],
    ['Sueño por noche', week.sleepHours === null ? null : `${num(week.sleepHours, 1)} h`],
    ['Cardio', week.cardioMin === null ? null : `${num(week.cardioMin, 0)} min`],
    [
      'Comida anotada',
      week.foodDays === 0
        ? null
        : `${count(week.foodDays, 'día', 'días')}${week.kcal === null ? '' : ` · ${num(week.kcal, 0)} kcal`}${week.proteinG === null ? '' : ` y ${num(week.proteinG, 0)} g de proteína al día`}`,
    ],
  ];
  return (
    <section aria-label="Su semana" className={CARD}>
      <h2 className="text-lg font-bold text-text">Su semana</h2>
      <p className="-mt-2 text-xs text-muted">Últimos 7 días. El cambio de peso es contra los 7 anteriores.</p>
      <dl className="divide-y divide-border">
        {rows.map(([label, value]) => (
          <div key={label} className="flex flex-wrap justify-between gap-x-3 py-2 text-sm">
            <dt className="text-muted">{label}</dt>
            <dd className={value === null ? 'text-muted' : 'font-semibold text-text'}>{value ?? 'Sin datos'}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
