'use client';

import { useRef, useState } from 'react';
import {
  gramsFor,
  scaleFoodMacros,
  servingsFor,
  type FoodRow,
  type PortionUnit,
} from '../lib/foods/search';
import { num } from '../lib/format';
import { useDialog } from './useDialog';

interface FoodPortionProps {
  food: FoodRow;
  onConfirm: (servings: number) => void;
  onClose: () => void;
  /** Solo en los propios. */
  onEdit?: () => void;
  /** Con el plan por porciones, la app no cuenta calorías. */
  noNumbers?: boolean;
}

/**
 * Elegir cuánto: porciones, gramos o una porción casera. Se guarda como
 * servings = gramos / serving_g y los macros se ven antes de añadir.
 */
export default function FoodPortion({ food, onConfirm, onClose, onEdit, noNumbers = false }: FoodPortionProps) {
  const [choice, setChoice] = useState<'servings' | 'grams' | number>('servings');
  const [amount, setAmount] = useState('1');
  const portions = food.portions ?? [];
  const servingG = Number(food.serving_g);

  const unit: PortionUnit =
    typeof choice === 'number'
      ? { kind: 'portion', grams: portions[choice].grams }
      : { kind: choice };
  const servings = servingsFor(unit, Number(amount), servingG);
  const scaled = servings === null ? null : scaleFoodMacros(food, servings);
  const grams = servings === null ? 0 : gramsFor(servings, servingG);

  // El foco va al panel y no a la cantidad, para no abrir el teclado.
  const panelRef = useRef<HTMLDivElement>(null);
  useDialog(true, panelRef, onClose);

  const units = [
    { id: 'servings' as const, label: 'Porciones' },
    { id: 'grams' as const, label: 'Gramos' },
    ...portions.map((p, i) => ({ id: i, label: `${p.label} (${p.grams} g)` })),
  ];
  const inputLabel =
    choice === 'servings' ? 'Porciones' : choice === 'grams' ? 'Gramos' : 'Cantidad';

  return (
    <div className="fixed inset-0 z-20 flex items-end justify-center">
      <div aria-hidden="true" onClick={onClose} className="absolute inset-0 bg-bg opacity-80" />
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={food.name}
        className="relative flex max-h-full w-full max-w-md flex-col gap-3 overflow-y-auto overscroll-contain rounded-t-lg border border-border bg-surface px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-lg focus:outline-none"
      >
        <div>
          <h3 className="break-words text-lg font-semibold text-text">{food.name}</h3>
          {food.brand && <p className="text-sm text-muted">{food.brand}</p>}
        </div>
        <div role="group" aria-label="Medida" className="flex flex-wrap gap-2">
          {units.map((u) => (
            <button
              key={u.id}
              type="button"
              aria-pressed={choice === u.id}
              onClick={() => {
                setChoice(u.id);
                setAmount(u.id === 'grams' ? String(servingG) : '1');
              }}
              className={
                choice === u.id
                  ? 'min-h-[3rem] rounded-md bg-accent px-3 text-sm font-semibold text-on-accent'
                  : 'min-h-[3rem] rounded-md bg-surface-muted px-3 text-sm font-semibold text-text'
              }
            >
              {u.label}
            </button>
          ))}
        </div>
        <label className="flex flex-col gap-2">
          <span className="text-sm font-semibold text-text">{inputLabel}</span>
          <input
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            aria-label={inputLabel}
            className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
          />
        </label>
        {scaled ? (
          <div aria-live="polite">
            {!noNumbers && (
              <p className="text-base text-text">
                {num(scaled.kcal)} kcal · P {scaled.proteinG} g · C {scaled.carbsG} g · G{' '}
                {scaled.fatG} g
              </p>
            )}
            <p className="text-sm text-muted">
              {grams} g · {servings} {servings === 1 ? 'porción' : 'porciones'} de {servingG} g
            </p>
          </div>
        ) : (
          <p role="alert" className="text-sm text-danger">Escribe una cantidad válida (hasta 100 porciones).</p>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={servings === null}
            onClick={() => servings !== null && onConfirm(servings)}
            className="h-14 flex-1 rounded-md bg-accent px-5 text-base font-semibold text-on-accent disabled:opacity-50"
          >
            {servings === null
              ? 'Añadir'
              : choice === 'servings'
                ? `Añadir ${servings} ${servings === 1 ? 'porción' : 'porciones'}`
                : `Añadir ${grams} g`}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-14 rounded-md bg-surface-muted px-5 text-sm font-semibold text-text"
          >
            Cancelar
          </button>
        </div>
        {onEdit && (
          <button type="button" onClick={onEdit} className="flex h-11 w-fit items-center text-sm font-semibold text-accent">
            Corregir o borrar este alimento
          </button>
        )}
      </div>
    </div>
  );
}
