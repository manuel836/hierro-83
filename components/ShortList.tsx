'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

interface ShortListProps<T> {
  items: readonly T[];
  keyOf: (item: T) => string;
  children: (item: T) => ReactNode;
  /** Cuántos se ven al abrir. */
  first?: number;
  className?: string;
  itemClassName?: string;
}

/** Los primeros de una lista y un botón para los demás. Por uno solo no se esconde nada: el botón ocupa lo mismo. */
export default function ShortList<T>({ items, keyOf, children, first = 3, className, itemClassName }: ShortListProps<T>) {
  const [all, setAll] = useState(false);
  const next = useRef<HTMLLIElement>(null);
  const hidden = all || items.length <= first + 1 ? 0 : items.length - first;

  // El botón que tenía el foco ya no está: sigue en el primero que apareció.
  useEffect(() => {
    if (all) next.current?.focus({ preventScroll: true });
  }, [all]);

  return (
    <>
      <ul className={className}>
        {items.slice(0, items.length - hidden).map((item, i) => (
          <li key={keyOf(item)} ref={i === first ? next : undefined} tabIndex={all && i === first ? -1 : undefined} className={itemClassName}>
            {children(item)}
          </li>
        ))}
      </ul>
      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="mt-3 h-12 w-full rounded-md bg-surface-muted px-5 text-sm font-semibold text-text"
        >
          Ver más ({hidden})
        </button>
      )}
    </>
  );
}
