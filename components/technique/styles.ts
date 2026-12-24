export const PRIMARY =
  'flex h-14 w-full shrink-0 items-center justify-center gap-2 rounded-md bg-accent px-5 text-base font-semibold text-on-accent disabled:opacity-50';
export const SECONDARY =
  'flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-surface-muted px-5 text-base font-semibold text-text';
export const FIELD =
  'h-12 w-full min-w-0 rounded-md border border-border-input bg-surface px-3 text-base text-text';
export const LABEL = 'flex min-w-0 flex-col gap-1 text-sm font-semibold text-text';

/** «Listo» en el teclado del iPhone: lo cierra, porque no hay formulario que enviar. */
export function closeKeyboard(event: { key: string; currentTarget: HTMLInputElement }) {
  if (event.key === 'Enter') event.currentTarget.blur();
}
