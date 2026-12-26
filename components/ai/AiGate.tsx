'use client';

import { ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Ai } from './useAi';

const PRIMARY =
  'flex min-h-14 w-full items-center justify-center rounded-md bg-accent px-5 text-base font-semibold text-on-accent disabled:opacity-50';
const SECONDARY =
  'flex min-h-12 w-full items-center justify-center rounded-md bg-surface-muted px-5 text-sm font-semibold text-text';

const PROMISES = [
  'Lo que escribas aquí, o la foto de tu ticket o de una etiqueta, se manda a Google, que corre la IA. Si Google falla, a Cloudflare.',
  'No van tu nombre ni tu correo. En las dudas sí van tu meta, tu plan y tu rutina; en la comida, los alimentos que tú creaste y se parezcan a lo que escribes.',
  'Ninguna entrena con ello. Google lo guarda 55 días, por si alguien abusa del servicio; Cloudflare y la app no lo guardan.',
  'Puede equivocarse: nada se anota sin que tú lo revises.',
];

interface AiGateProps {
  ai: Ai;
  /** «Ahora no»; sin esto, el botón no sale. */
  onDecline?: () => void;
  children: ReactNode;
}

/** Pide permiso antes del primer uso de la IA y dice por qué no está lista. */
export default function AiGate({ ai, onDecline, children }: AiGateProps) {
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
      <p role="alert" className="rounded-lg bg-surface-muted p-4 text-base text-text">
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
    <section aria-labelledby="ai-consent" className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <ShieldCheck aria-hidden="true" className="h-7 w-7 shrink-0 text-accent" />
        <h3 id="ai-consent" className="text-xl font-bold text-text">
          Antes de usar la IA
        </h3>
      </div>
      <ul className="flex list-disc flex-col gap-2 pl-5 text-base text-text">
        {PROMISES.map((text) => (
          <li key={text}>{text}</li>
        ))}
      </ul>
      <p className="text-sm text-muted">La apagas cuando quieras en Ajustes.</p>
      {ai.problem && (
        <p role="alert" className="text-sm text-danger">
          {ai.problem}
        </p>
      )}
      <button
        type="button"
        disabled={ai.sending}
        onClick={() => void ai.allow()}
        className={PRIMARY}
      >
        Tengo 18 años o más y acepto
      </button>
      {onDecline && (
        <button type="button" onClick={onDecline} className={SECONDARY}>
          Ahora no
        </button>
      )}
    </section>
  );
}
