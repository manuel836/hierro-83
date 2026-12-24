import { dayStatus, macroPercent, type MacroTotals } from '../lib/nutrition/totals';
import type { NutritionTarget } from '../lib/foods/store';

interface MacroBarProps {
  totals: MacroTotals;
  target: NutritionTarget;
  /** Si no se pasa, se calcula con dayStatus. */
  status?: ReturnType<typeof dayStatus>;
  /** Nombre del objetivo en uso (Normal, Entreno, Descanso). */
  targetLabel?: string;
  /** false al ver otro día: el texto vacío no dice «hoy». */
  isToday?: boolean;
}

const STATUS_TEXT: Record<ReturnType<typeof dayStatus>, string> = {
  empty: 'Sin registros hoy',
  under: 'por debajo',
  'on-target': 'en objetivo',
  over: 'por encima',
};

/**
 * MacroBar — totales del día frente al objetivo (S09, S14, T6).
 * Barra por macro + texto "172 g / 200 g" + estado con texto.
 * El estado es texto, no solo color (DESIGN.md): un día sin
 * registros dice "Sin registros hoy", nunca "0 kcal".
 * Solo clases de tokens de DESIGN.md, sin valores crudos.
 */
export default function MacroBar({
  totals,
  target,
  status,
  targetLabel,
  isToday = true,
}: MacroBarProps) {
  const state = status ?? dayStatus(totals, target);
  const emptyText = isToday ? STATUS_TEXT.empty : 'Sin registros este día';
  const stateText = state === 'empty' ? emptyText : STATUS_TEXT[state];
  const rows = [
    { label: 'Proteína', value: totals.proteinG, goal: target.proteinG },
    { label: 'Carbohidratos', value: totals.carbsG, goal: target.carbsG },
    { label: 'Grasa', value: totals.fatG, goal: target.fatG },
  ];

  return (
    <div
      role="status"
      aria-label={`Nutrición del día: ${stateText}`}
      className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-xl font-bold text-text">
          {totals.kcal} de {target.kcal} kcal
        </span>
        <span className="text-sm font-semibold text-text">
          {stateText}
        </span>
      </div>
      {targetLabel && (
        <p className="text-sm text-muted">Objetivo en uso: {targetLabel}</p>
      )}

      {rows.map((row) => (
        <div key={row.label} className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-sm font-semibold text-text">{row.label}</span>
            <span className="text-sm text-muted">
              {row.value} g / {row.goal} g
            </span>
          </div>
          <div
            className="h-2 w-full overflow-hidden rounded-full bg-surface-muted"
            role="progressbar"
            aria-label={`${row.label}: ${row.value} de ${row.goal} gramos`}
            aria-valuenow={row.value}
            aria-valuemin={0}
            aria-valuemax={row.goal}
          >
            <div
              className={
                state === 'on-target' ? 'h-full bg-success' : 'h-full bg-accent'
              }
              style={{ width: `${macroPercent(row.value, row.goal)}%` }}
            />
          </div>
        </div>
      ))}

      {state === 'empty' && (
        <p className="text-sm text-muted">
          {emptyText} — añade tu primera comida para ver tus macros.
        </p>
      )}
    </div>
  );
}
