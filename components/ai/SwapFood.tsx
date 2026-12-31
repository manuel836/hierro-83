'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { searchFoods, type FoodRow } from '../../lib/foods/search';

const RECENT_SHOWN = 4;
const FOUND_SHOWN = 6;

interface SwapFoodProps {
  /** El que se va a cambiar. */
  food: FoodRow;
  foods: FoodRow[];
  recentIds?: string[];
  onPick: (food: FoodRow) => void;
  onCancel: () => void;
}

/** «No era eso»: elegir otro alimento sin quitar el renglón. */
export default function SwapFood({ food, foods, recentIds = [], onPick, onCancel }: SwapFoodProps) {
  const [query, setQuery] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const first = useRef<HTMLButtonElement>(null);

  // Con opciones a la vista no se abre el teclado: las taparía.
  useEffect(() => (first.current ?? input.current)?.focus(), []);

  const typed = query.trim();
  const options = typed
    ? searchFoods(foods, { q: typed })
        .filter((other) => other.id !== food.id)
        .slice(0, FOUND_SHOWN)
    : recentIds
        .flatMap((id) => foods.find((other) => other.id === id) ?? [])
        .filter((other) => other.id !== food.id && other.category === food.category)
        .slice(0, RECENT_SHOWN);

  function keys(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      // Sin esto también se cerraría la hoja.
      event.stopPropagation();
      onCancel();
    } else if (event.key === 'Enter' && event.target === input.current) {
      event.preventDefault();
      if (typed && options[0]) onPick(options[0]);
    }
  }

  return (
    <div onKeyDown={keys} className="flex flex-col gap-2 rounded-md bg-surface-muted p-2">
      <label className="flex flex-col gap-1 text-sm font-semibold text-text">
        ¿Qué es?
        <input
          ref={input}
          type="text"
          value={query}
          maxLength={100}
          autoComplete="off"
          enterKeyHint="done"
          onChange={(e) => setQuery(e.target.value)}
          className="h-12 w-full min-w-0 rounded-md border border-border-input bg-surface px-3 text-base font-normal text-text"
        />
      </label>
      {options.length > 0 && (
        <ul className="flex flex-col gap-1">
          {options.map((other, i) => (
            <li key={other.id}>
              <button
                ref={i === 0 ? first : undefined}
                type="button"
                onClick={() => onPick(other)}
                className="min-h-12 w-full break-words rounded-md bg-surface px-3 py-2 text-left text-base text-text"
              >
                {other.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {typed && options.length === 0 && (
        <p role="status" className="text-sm text-text">
          No lo encontré. Quítalo y créalo en Buscar.
        </p>
      )}
      <button type="button" onClick={onCancel} className="min-h-12 rounded-md px-3 text-sm font-semibold text-text">
        Cancelar
      </button>
    </div>
  );
}
