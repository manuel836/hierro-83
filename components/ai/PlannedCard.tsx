'use client';

import type { MenuMeal } from '../../lib/nutriplan/types';

interface PlannedCardProps {
  meal: MenuMeal;
  saving: boolean;
  /** Se está guardando o leyendo otra cosa. */
  disabled: boolean;
  problem: string;
  onYes: () => void;
  onNo: () => void;
}

const BUTTON = 'min-h-12 rounded-md px-2 text-sm font-semibold disabled:opacity-50';

/** La foto se parece a una comida del menú: anotarla con los gramos del plan, o seguir revisando. */
export default function PlannedCard({ meal, saving, disabled, problem, onYes, onNo }: PlannedCardProps) {
  return (
    <section aria-label="Comida de tu plan" className="flex flex-col gap-2 rounded-lg bg-accent-soft p-3">
      <h4 className="text-base font-bold text-text">¿Es tu comida del plan?</h4>
      <p className="break-words text-base font-semibold text-text">
        {meal.label}: {meal.title}
      </p>
      {/* Antes que las cantidades: en un teléfono chico quedaban fuera de la vista. */}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" disabled={disabled} onClick={onYes} className={`${BUTTON} bg-accent text-on-accent`}>
          {saving ? 'Anotando…' : 'Sí, anotarla'}
        </button>
        <button type="button" disabled={disabled} onClick={onNo} className={`${BUTTON} bg-surface text-text`}>
          No, es otra cosa
        </button>
      </div>
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
      <p className="break-words text-sm text-text">
        Con los gramos de tu plan, no los de la foto:{' '}
        {meal.items.map(({ name, measure }) => `${name}, ${measure}`).join(' · ')}.
      </p>
    </section>
  );
}
