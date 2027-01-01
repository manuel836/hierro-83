import { ChevronDown } from 'lucide-react';
import ProgressRing from './ProgressRing';
import { num } from '../lib/format';
import { dayStatus, macroPercent, macroState, type MacroTotals } from '../lib/nutrition/totals';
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
  /** Abre el panel del objetivo desde el renglón «Objetivo: …». */
  onTargetPress?: () => void;
  /** Para quien solo cuenta calorías y proteína. */
  onlyProtein?: boolean;
}

const STATUS_TEXT: Record<ReturnType<typeof dayStatus>, string> = {
  empty: 'Sin registros hoy',
  under: 'por debajo',
  'on-target': 'en objetivo, con 5\u00a0% de margen',
  over: 'por encima',
};

/**
 * MacroBar — totales del día frente al objetivo (S09, S14, T6).
 * Barra por macro + texto "172 g / 200 g" + estado con texto. Cada barra se pone verde por su
 * propia meta, no por las calorías (`macroState`).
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
  onTargetPress,
  onlyProtein = false,
}: MacroBarProps) {
  const state = status ?? dayStatus(totals, target);
  const emptyText = isToday ? STATUS_TEXT.empty : 'Sin registros este día';
  const stateText = state === 'empty' ? emptyText : STATUS_TEXT[state];
  const rows = [
    { macro: 'protein' as const, label: 'Proteína', value: totals.proteinG, goal: target.proteinG },
    { macro: 'carbs' as const, label: 'Carbohidratos', value: totals.carbsG, goal: target.carbsG },
    { macro: 'fat' as const, label: 'Grasa', value: totals.fatG, goal: target.fatG },
  ]
    .slice(0, onlyProtein ? 1 : 3)
    .map((row) => ({ ...row, state: macroState(row.macro, row.value, row.goal) }));

  const left = Math.round(target.kcal - totals.kcal);

  return (
    <div className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-4">
      <div className="flex items-center gap-4">
        <ProgressRing value={totals.kcal / target.kcal} label={`${num(totals.kcal, 0)} de ${num(target.kcal, 0)} kcal`}>
          <span className="numeric text-xl leading-none text-text">{num(Math.abs(left), 0)}</span>
          <span className="text-xs text-muted">{left >= 0 ? 'kcal faltan' : 'kcal de más'}</span>
        </ProgressRing>
        <div role="status" aria-label={`Nutrición del día: ${stateText}`} className="min-w-0 flex-1">
          <p className="text-sm text-muted">
            <span className="numeric text-2xl text-text">{num(totals.kcal, 0)}</span> de{' '}
            {num(target.kcal, 0)} kcal
          </p>
          {/* Por debajo o por encima ya lo dice el anillo: solo se anuncia. */}
          <p
            className={
              state === 'under' || state === 'over'
                ? 'sr-only'
                : 'text-sm font-semibold text-text first-letter:uppercase'
            }
          >
            {stateText}
          </p>
          {state === 'empty' && (
            <p className="text-sm text-muted">Añade tu primera comida para ver tus macros.</p>
          )}
        </div>
      </div>

      {rows.map((row) => (
        <div key={row.label} className="flex flex-col gap-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
            <span className="text-sm text-muted">{row.label}</span>
            <span className="text-sm font-semibold tabular-nums text-text">
              {num(row.value, 0)} g / {num(row.goal, 0)} g
            </span>
          </div>
          <div
            className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted"
            role="progressbar"
            aria-label={`${row.label}: ${num(row.value, 0)} de ${num(row.goal, 0)} gramos`}
            aria-valuenow={row.value}
            aria-valuemin={0}
            aria-valuemax={row.goal}
          >
            <div
              className={row.state === 'met' ? 'h-full bg-success' : 'h-full bg-accent'}
              style={{ width: `${macroPercent(row.value, row.goal)}%` }}
            />
          </div>
          {row.state === 'over' && <p className="text-xs text-muted">{num(row.value - row.goal, 0)} g de más</p>}
        </div>
      ))}

      {targetLabel && (
        <button
          type="button"
          onClick={onTargetPress}
          className="-mb-3 flex h-12 items-center justify-center gap-1 border-t border-border text-sm font-semibold text-accent"
        >
          Objetivo: {targetLabel}
          <ChevronDown aria-hidden="true" className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
