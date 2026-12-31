import type { ShelfState } from '../../lib/technique/shelf';

const TEXT = {
  waiting: 'Guardado en tu teléfono. Se sube cuando haya señal.',
  unsafe: 'No cupo en tu teléfono: no cierres la app hasta tener señal.',
  'signed-out': 'Entra a tu cuenta para subirlo.',
} as const;

/** Cómo quedó lo anotado. Sin nada por subir no dice nada, aunque el servidor no conteste. */
export default function CardioState({ state, pending }: { state: ShelfState | null; pending: number }) {
  if (state === 'refused') {
    return (
      <p role="alert" className="text-sm text-danger">
        No se pudo guardar. Revísalo e inténtalo de nuevo.
      </p>
    );
  }
  if (state === null || state === 'saved' || pending === 0) return null;
  return (
    <p role="status" className="text-sm text-muted">
      {TEXT[state]}
    </p>
  );
}
