'use client';

import { Ellipsis, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import BottomSheet from './BottomSheet';

export interface Action {
  label: string;
  Icon: LucideIcon;
  onSelect?: () => void;
  /** Con href la acción es un enlace. */
  href?: string;
  danger?: boolean;
  disabled?: boolean;
}

interface ActionMenuProps {
  /** Nombre de aquello sobre lo que actúa el menú. */
  title: string;
  actions: Action[];
}

/** Botón «⋯» que abre las acciones ocasionales en un panel inferior. */
export default function ActionMenu({ title, actions }: ActionMenuProps) {
  const [open, setOpen] = useState(false);
  const row =
    'flex h-14 w-full items-center gap-3 rounded-md px-3 text-left text-base font-semibold disabled:opacity-40';

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={`Opciones de ${title}`}
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md text-muted"
      >
        <Ellipsis aria-hidden="true" className="h-6 w-6" />
      </button>
      <BottomSheet open={open} title={title} onClose={() => setOpen(false)}>
        <ul className="flex flex-col gap-1 pt-2">
          {actions.map(({ label, Icon, onSelect, href, danger, disabled }) => {
            const className = `${row} ${danger ? 'text-danger' : 'text-text'}`;
            const content = (
              <>
                <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />
                {label}
              </>
            );
            return (
              <li key={label}>
                {href ? (
                  <Link href={href} className={className}>
                    {content}
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      setOpen(false);
                      onSelect?.();
                    }}
                    className={className}
                  >
                    {content}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </BottomSheet>
    </>
  );
}
