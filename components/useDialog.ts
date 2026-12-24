'use client';

import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary';

/** Paneles abiertos, en orden: solo el último atiende el teclado. */
const openPanels: symbol[] = [];
let bodyOverflow = '';

/**
 * Lo que todo panel modal debe hacer: llevar el foco adentro, no dejarlo
 * salir, devolverlo al cerrar, cerrar con Escape y detener el fondo.
 * `firstFocus` elige a dónde va el foco; sin él, al propio panel, que
 * necesita `tabIndex={-1}`.
 */
export function useDialog(
  open: boolean,
  panel: RefObject<HTMLElement | null>,
  onClose: () => void,
  firstFocus?: () => HTMLElement | null | undefined,
): void {
  const latest = useRef({ onClose, firstFocus });
  latest.current = { onClose, firstFocus };

  useEffect(() => {
    if (!open) return;
    const id = Symbol('panel');
    const previousFocus = document.activeElement as HTMLElement | null;
    if (openPanels.length === 0) {
      bodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    openPanels.push(id);
    (latest.current.firstFocus?.() ?? panel.current)?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (openPanels[openPanels.length - 1] !== id) return;
      if (e.key === 'Escape') latest.current.onClose();
      if (e.key !== 'Tab' || !panel.current) return;
      const items = [
        ...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE),
      ].filter((el) => el.getClientRects().length > 0);
      const first = items[0];
      const last = items[items.length - 1];
      const at = document.activeElement;
      const inside = panel.current.contains(at) && at !== panel.current;
      if (e.shiftKey && (!inside || at === first)) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && (!inside || at === last)) {
        e.preventDefault();
        first?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      openPanels.splice(openPanels.indexOf(id), 1);
      if (openPanels.length === 0) document.body.style.overflow = bodyOverflow;
      previousFocus?.focus();
    };
  }, [open, panel]);
}
