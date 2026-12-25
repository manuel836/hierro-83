'use client';

import { X } from 'lucide-react';
import { useRef } from 'react';
import { useDialog } from './useDialog';

/**
 * Hoja inferior. Cerrada sigue montada: dentro viven los ids de reintento
 * y los borradores, que no deben perderse al cerrarla.
 */
export default function Sheet({
  open,
  label,
  onClose,
  tall = false,
  children,
}: {
  open: boolean;
  label: string;
  onClose: () => void;
  tall?: boolean;
  children: React.ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useDialog(open, panel, onClose, () => {
    const search = panel.current?.querySelector<HTMLElement>('input[type="search"]');
    // En otra pestaña el buscador está oculto y no recibe el foco.
    return search?.getClientRects().length
      ? search
      : panel.current?.querySelector<HTMLElement>('button');
  });

  return (
    <div className={`fixed inset-0 z-20 items-end justify-center ${open ? 'flex' : 'hidden'}`}>
      <div aria-hidden="true" onClick={onClose} className="absolute inset-0 bg-bg opacity-80" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className={`relative flex w-full max-w-md flex-col gap-4 overflow-y-auto overscroll-contain rounded-t-lg border border-border bg-surface px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-lg ${
          tall ? 'h-[94dvh]' : 'max-h-[94dvh]'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="min-w-0 break-words text-lg font-bold text-text">{label}</h2>
          <button
            type="button"
            aria-label="Cerrar"
            onClick={onClose}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-surface-muted text-text"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
