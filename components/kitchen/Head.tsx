import { Refrigerator, Snowflake, Utensils, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Portion, Store } from '../../lib/kitchen/types';

const PLACE: Record<Store, [LucideIcon, string]> = {
  now: [Utensils, 'Recién hecho'],
  fridge: [Refrigerator, 'Refri'],
  freezer: [Snowflake, 'Congelador'],
  midweek: [Refrigerator, 'Del repaso'],
};

/** Qué es y dónde va. */
export default function Head({ children, store }: { children: ReactNode; store: Store }) {
  const [Icon, name] = PLACE[store];
  return (
    <span className="flex flex-wrap items-center justify-between gap-x-3">
      <span className="min-w-0 text-base font-semibold text-text">{children}</span>
      <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-text">
        <Icon aria-hidden="true" className="h-4 w-4 text-accent" />
        {name}
      </span>
    </span>
  );
}

/** «Lentejas cocidas, 1/2 taza; Calabacita, 1/2 taza.» */
export const listed = (foods: Portion[]) => `${foods.map(({ name, measure }) => `${name}, ${measure}`).join('; ')}.`;
