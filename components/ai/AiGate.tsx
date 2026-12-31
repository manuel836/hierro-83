'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import AiNotice from './AiNotice';
import type { Ai } from './useAi';

const PRIMARY =
  'flex min-h-14 w-full items-center justify-center rounded-md bg-accent px-5 text-base font-semibold text-on-accent disabled:opacity-50';

interface AiGateProps {
  ai: Ai;
  /** «Ahora no»; sin esto, el botón no sale. */
  onDecline?: () => void;
  /** Salió al tocar un botón: el lector de pantalla empieza en el aviso. */
  focus?: boolean;
  children: ReactNode;
}

/** Pide permiso antes del primer uso de la IA y dice por qué no está lista. */
export default function AiGate({ ai, onDecline, focus, children }: AiGateProps) {
  if (ai.state === 'ready') return children;
  if (ai.state === 'checking') {
    return (
      <div role="status" className="flex flex-col gap-3">
        <span className="sr-only">Abriendo…</span>
        <div className="h-24 animate-pulse rounded-md bg-surface-muted" />
        <div className="h-14 animate-pulse rounded-md bg-surface-muted" />
      </div>
    );
  }
  if (ai.state === 'expired') {
    return (
      <div role="alert" className="flex flex-col gap-3 rounded-lg bg-surface-muted p-4">
        <p className="text-base text-text">Tu sesión caducó.</p>
        <Link href="/entrar" className={PRIMARY}>
          Volver a entrar
        </Link>
      </div>
    );
  }
  if (ai.state === 'minor') {
    return (
      <p role="alert" className="mt-2 rounded-lg bg-surface-muted p-4 text-base text-text">
        Esta ayuda es solo para mayores de 18 años. Lo demás funciona igual.
      </p>
    );
  }
  if (ai.state === 'off' || ai.state === 'failed') {
    return (
      <div role="alert" className="flex flex-col gap-3 rounded-lg bg-surface-muted p-4">
        <p className="text-base text-text">
          {ai.state === 'off'
            ? 'Esta ayuda todavía no está activada. Lo demás funciona igual.'
            : 'No se pudo abrir esta ayuda. Revisa tu conexión.'}
        </p>
        {ai.state === 'failed' && (
          <button type="button" onClick={() => void ai.check()} className={PRIMARY}>
            Reintentar
          </button>
        )}
      </div>
    );
  }
  return (
    <AiNotice sending={ai.sending} onAccept={() => void ai.allow()} onDecline={onDecline} focus={focus}>
      <p className="text-sm text-muted">La apagas cuando quieras en Ajustes.</p>
      {ai.problem && (
        <p role="alert" className="text-sm text-danger">
          {ai.problem}
        </p>
      )}
    </AiNotice>
  );
}
