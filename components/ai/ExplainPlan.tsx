'use client';

import { Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { Explained } from '../../lib/ai/explain';
import { SECONDARY } from '../technique/styles';
import AiGate from './AiGate';
import { useAi } from './useAi';

/** «Explícamelo en corto»: el plan en tres párrafos, con los números de la app. */
export default function ExplainPlan() {
  const ai = useAi('explain');
  /** Tocó el botón: si falta el permiso u otra cosa, aquí se dice. */
  const [open, setOpen] = useState(false);
  const [wanted, setWanted] = useState(false);
  const [explained, setExplained] = useState<Explained[] | null>(null);
  const here = useRef<HTMLElement>(null);

  async function send() {
    const answer = await ai.ask<{ explained: Explained[] }>({});
    if (answer) setExplained(answer.explained);
  }

  // Al aceptar el aviso se sigue con lo que pidió.
  useEffect(() => {
    if (!wanted || ai.state !== 'ready') return;
    setWanted(false);
    void send();
  }, [wanted, ai.state]);

  // El botón que tenía el foco ya no está: sigue en lo que lo reemplazó, si no se fue a otro lado.
  useEffect(() => {
    if (open && document.activeElement === document.body) here.current?.focus({ preventScroll: true });
    // Al abrir, el aviso ya toma el foco.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ai.sending, explained]);

  return (
    <section
      ref={here}
      tabIndex={-1}
      aria-label="Tu plan en corto"
      className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4 outline-none"
    >
      {explained ? (
        <>
          <div role="status" className="flex flex-col gap-3">
            {explained.map(({ title, text }) => (
              <div key={title}>
                <h2 className="text-base font-bold text-text">{title}</h2>
                <p className="break-words text-base text-text">{text}</p>
              </div>
            ))}
          </div>
          <p className="text-sm text-muted">Lo resumió la IA con los números de tu plan. Los detalles y sus estudios están abajo.</p>
          <p className="text-sm text-muted">
            Si algo deja de cuadrar, te lo digo en tu{' '}
            <Link href="/revision" className="font-semibold text-accent underline">
              revisión de la semana
            </Link>
            .
          </p>
        </>
      ) : open && ai.state !== 'ready' ? (
        <AiGate
          ai={ai}
          focus
          onDecline={() => {
            setOpen(false);
            setWanted(false);
          }}
        >
          {null}
        </AiGate>
      ) : ai.sending ? (
        <>
          <p role="status" className="text-base text-muted">
            Resumiendo tu plan…
          </p>
          <button type="button" onClick={ai.cancel} className={SECONDARY}>
            Cancelar
          </button>
        </>
      ) : (
        <>
          {ai.problem && (
            <p role="alert" className="text-sm text-danger">
              {ai.problem}
            </p>
          )}
          {/* Sin usos no hay nada que reintentar hasta mañana. */}
          {!(ai.problem && ai.left === 0) && (
            <button
              type="button"
              disabled={wanted}
              onClick={() => {
                setOpen(true);
                setWanted(true);
              }}
              className={SECONDARY}
            >
              {ai.problem ? (
                'Reintentar'
              ) : (
                <>
                  <Sparkles aria-hidden="true" className="h-5 w-5 shrink-0" />
                  Explícamelo en corto
                </>
              )}
            </button>
          )}
          <p className="text-sm text-muted">Qué busca tu plan, por qué esas cantidades y en qué fijarte.</p>
        </>
      )}
    </section>
  );
}
