'use client';

import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

interface BottomSheetProps {
  open: boolean;
  title: string;
  onClose: () => void;
  /** Ocupa casi toda la pantalla; sin esto mide lo que su contenido. */
  tall?: boolean;
  children: ReactNode;
}

const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary';

/** Panel inferior modal: atrapa el foco y cierra con Escape, el fondo o su botón. */
export default function BottomSheet({
  open,
  title,
  onClose,
  tall,
  children,
}: BottomSheetProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
      if (e.key !== 'Tab' || !panelRef.current) return;
      const items = panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE);
      const first = items[0];
      const last = items[items.length - 1];
      const inside = panelRef.current.contains(document.activeElement);
      if (e.shiftKey && (!inside || document.activeElement === first)) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && (!inside || document.activeElement === last)) {
        e.preventDefault();
        first?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-20 flex flex-col justify-end"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 bg-bg opacity-80"
      />
      <div
        ref={panelRef}
        className={`relative mx-auto flex w-full max-w-md flex-col rounded-t-lg border border-border bg-bg ${
          tall ? 'h-[94%]' : 'max-h-[94%]'
        }`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-border p-3">
          <h2 className="min-w-0 break-words text-lg font-bold text-text">{title}</h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-surface-muted text-text"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
        <div className="safe-bottom min-h-0 flex-1 overflow-y-auto">
          <div className="px-3 pb-3">{children}</div>
        </div>
      </div>
    </div>
  );
}
