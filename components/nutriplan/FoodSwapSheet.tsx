'use client';

import BottomSheet from '../BottomSheet';
import type { PoolFood } from '../../lib/nutriplan/types';

interface FoodSwapSheetProps {
  open: boolean;
  /** Nombre del alimento que se quiere cambiar. */
  name: string;
  options: PoolFood[];
  onClose: () => void;
  /** Cambio de hoy, solo en esa comida. */
  onSwap: (slug: string) => void;
  /** Fuera de todos los menús. */
  onRemove: (list: 'unavailable' | 'excluded') => void;
}

/** Panel para cambiar un alimento del menú. */
export default function FoodSwapSheet({
  open,
  name,
  options,
  onClose,
  onSwap,
  onRemove,
}: FoodSwapSheetProps) {
  const secondary =
    'min-h-[3.5rem] rounded-md bg-surface-muted px-3 text-base font-semibold text-text';

  return (
    <BottomSheet open={open} title={name} onClose={onClose}>
      <div className="flex flex-col gap-3 pt-3">
        <h3 className="text-sm font-semibold text-muted">Cambiar por</h3>
        {options.length === 0 ? (
          <p className="text-base text-text">No hay otro que quede bien en este platillo.</p>
        ) : (
          <ul className="divide-y divide-border">
            {options.map((food) => (
              <li key={food.slug}>
                <button
                  type="button"
                  onClick={() => onSwap(food.slug)}
                  className="min-h-[3rem] w-full break-words py-2 text-left text-base text-text"
                >
                  {food.name}
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="grid grid-cols-2 gap-2 border-t border-border pt-3">
          <button type="button" onClick={() => onRemove('unavailable')} className={secondary}>
            No lo consigo
          </button>
          <button type="button" onClick={() => onRemove('excluded')} className={secondary}>
            No me gusta
          </button>
        </div>
        <p className="text-sm text-muted">Con cualquiera de los dos, no vuelve a salir en tus menús.</p>
      </div>
    </BottomSheet>
  );
}
