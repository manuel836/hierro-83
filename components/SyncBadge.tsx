'use client';

interface SyncBadgeProps {
  online: boolean;
  pendingCount: number;
}

/**
 * SyncBadge — estado de sincronización en la cabecera (T0).
 * Solo clases de tokens de DESIGN.md, sin valores crudos.
 * Sin conexión no es un error: es un estado, y dice cuántos
 * registros esperan sincronización. Todo al día es solo un punto.
 */
export default function SyncBadge({ online, pendingCount }: SyncBadgeProps) {
  let label: string;
  if (!online) {
    label =
      pendingCount > 0
        ? `Sin conexión · ${pendingCount} por sincronizar`
        : 'Sin conexión';
  } else if (pendingCount > 0) {
    label =
      pendingCount === 1
        ? '1 por sincronizar'
        : `${pendingCount} por sincronizar`;
  } else {
    return (
      <span role="status" className="inline-flex h-6 w-6 items-center justify-center">
        <span aria-hidden="true" className="h-2 w-2 rounded-full bg-success" />
        <span className="sr-only">En línea</span>
      </span>
    );
  }

  return (
    <span
      role="status"
      className="inline-flex items-center rounded-full border border-border bg-surface px-2 py-1 text-xs font-medium text-muted"
    >
      {label}
    </span>
  );
}
