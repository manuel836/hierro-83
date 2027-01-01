'use client';

import { useEffect, useRef, useState } from 'react';
import type { MyCoach } from '../../lib/coach/types';
import type { SoreArea } from '../../lib/planner/types';
import { send } from './api';
import { CARD, PRIMARY, SECONDARY } from './ui';

const ZONES: Record<SoreArea, string> = {
  shoulder: 'el hombro',
  elbow: 'el codo',
  wrist: 'la muñeca',
  'lower-back': 'la espalda baja',
  hip: 'la cadera',
  knee: 'la rodilla',
};

/** Una molestia nunca llega sola: se ve el mensaje exacto y se manda al tocar. */
export default function TellCoach({ area, level }: { area: SoreArea; level: number }) {
  const [coach, setCoach] = useState('');
  const [state, setState] = useState<'asking' | 'sending' | 'failed' | 'sent' | 'no'>('asking');
  const id = useRef('');
  const body = `Me molestó ${ZONES[area]} (${level} de 10) en el entreno de hoy.`;

  useEffect(() => {
    let gone = false;
    void send<MyCoach>('/api/coach/mine').then(({ ok, data }) => {
      if (!gone && ok && data?.coach) setCoach(data.coach.name);
    });
    return () => {
      gone = true;
    };
  }, []);

  async function tell() {
    setState('sending');
    id.current ||= crypto.randomUUID();
    const result = await send('/api/coach/mine/messages', 'POST', { id: id.current, body });
    setState(result.ok ? 'sent' : 'failed');
  }

  if (!coach || state === 'no') return null;
  return (
    <section aria-label="Contárselo a tu coach" className={CARD}>
      {state === 'sent' ? (
        <p role="status" className="break-words text-base text-success">
          Se lo mandaste a {coach}.
        </p>
      ) : (
        <>
          <h2 className="text-base font-bold text-text">¿Quieres contárselo a tu coach?</h2>
          <p className="rounded-md border border-border bg-surface-muted p-3 text-base text-text">{body}</p>
          {state === 'failed' && (
            <p role="alert" className="text-sm text-danger">
              No se envió. Revisa tu conexión e inténtalo de nuevo.
            </p>
          )}
          <button type="button" disabled={state === 'sending'} onClick={() => void tell()} className={PRIMARY}>
            {state === 'sending' ? 'Enviando…' : 'Mandárselo'}
          </button>
          <button type="button" disabled={state === 'sending'} onClick={() => setState('no')} className={SECONDARY}>
            No
          </button>
        </>
      )}
    </section>
  );
}
