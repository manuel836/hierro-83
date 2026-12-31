import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import type { LoadStatus } from './api';

export const PAGE = 'mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4';
export const CARD = 'flex flex-col gap-3 rounded-lg border border-border bg-surface p-4';
export const PRIMARY =
  'flex min-h-12 items-center justify-center rounded-md bg-accent px-5 text-center text-sm font-semibold text-on-accent disabled:opacity-50';
export const SECONDARY =
  'flex min-h-12 items-center justify-center rounded-md bg-surface-muted px-4 text-center text-sm font-semibold text-text disabled:opacity-50';
export const DANGER =
  'flex min-h-12 items-center justify-center rounded-md border border-danger px-5 py-2 text-center text-sm font-semibold text-danger disabled:opacity-50';
export const AREA = 'w-full min-w-0 rounded-md border border-border-input bg-surface px-3 py-2 text-base text-text';

export function Back({ href, children }: { href: string; children: string }) {
  return (
    <Link href={href} className="-mb-2 flex min-h-11 w-fit items-center gap-1 text-sm font-semibold text-accent">
      <ChevronLeft aria-hidden="true" className="h-5 w-5" />
      {children}
    </Link>
  );
}

/** Cargando, sin sesión o sin respuesta. */
export function Waiting({ status, onRetry }: { status: LoadStatus; onRetry: () => void }) {
  if (status === 'loading') {
    return (
      <div role="status" className="flex flex-col gap-4">
        <span className="sr-only">Cargando…</span>
        <div className="h-36 animate-pulse rounded-lg bg-surface-muted" />
        <div className="h-24 animate-pulse rounded-lg bg-surface-muted" />
      </div>
    );
  }
  if (status === 'signed-out') {
    return (
      <section className={CARD}>
        <p className="text-base text-text">Entra con tu correo para continuar.</p>
        <Link href="/entrar" className={PRIMARY}>
          Entrar con mi correo
        </Link>
      </section>
    );
  }
  return (
    <section role="alert" className={CARD}>
      <p className="text-base text-text">No se pudo cargar. Revisa tu conexión.</p>
      <button type="button" onClick={onRetry} className={PRIMARY}>
        Reintentar
      </button>
    </section>
  );
}
