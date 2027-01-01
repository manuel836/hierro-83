'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { RoutineOffer as Offer } from '../../lib/coach/types';
import { WEEKDAY_NAMES } from '../../lib/planner/focus';
import { renewOffline } from '../../lib/sessions/ready-copy';
import { useToday } from '../useToday';
import { send } from './api';
import { forgetNews } from './CoachCard';
import RoutineWeeks from './RoutineWeeks';
import { CARD, PRIMARY, SECONDARY } from './ui';

const LIST = new Intl.ListFormat('es-MX');

/** Lo que le mandó su coach: se ve completo y nada cambia sin su sí. */
export default function RoutineOffer({
  offer,
  coach,
  onDone,
}: {
  offer: Offer;
  coach: string;
  /** Vuelve a pedir lo del coach; el texto se enseña arriba. */
  onDone: (notice: string) => void;
}) {
  const router = useRouter();
  const today = useToday();
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null);
  const [error, setError] = useState('');
  const update = offer.fromWeek !== null;

  async function answer(accept: boolean) {
    if (!accept && !window.confirm(update ? '¿No usar los cambios? Sigues con tu rutina como está.' : '¿No empezarla? Tu coach verá que no la empezaste.')) {
      return;
    }
    setError('');
    setBusy(accept ? 'yes' : 'no');
    const result = await send<{ programId: string }>('/api/coach/mine/routine', 'POST', {
      id: offer.id,
      accept,
      startedOn: today,
    });
    if (result.ok) forgetNews();
    if (result.ok && accept) {
      // Lo que tenía para entrenar sin señal era de antes.
      void renewOffline();
      router.push(`/programas/${result.data!.programId}`);
      return;
    }
    if (result.ok) onDone('Le dijiste que ahora no.');
    else if (result.error === 'routine_closed') onDone('Tu coach la retiró o ya cambió.');
    else {
      setError('No se pudo. Revisa tu conexión e inténtalo de nuevo.');
      setBusy(null);
    }
  }

  return (
    <section aria-label="Rutina de tu coach" className={`${CARD} border-accent`}>
      <h2 className="break-words text-lg font-bold text-text">
        {coach} {update ? 'cambió lo que falta de tu rutina' : 'te mandó una rutina'}
      </h2>
      <p className="break-words text-base text-text">
        <span className="font-semibold">{offer.name}</span>
        <span className="block text-sm text-muted">
          {offer.weeks === 1 ? '1 semana' : `${offer.weeks} semanas`} ·{' '}
          {LIST.format(offer.weekdays.map((day) => WEEKDAY_NAMES[day]))}
        </span>
        {update && offer.fromWeek! > 1 && (
          <span className="block text-sm text-muted">Los cambios van desde la semana {offer.fromWeek}.</span>
        )}
      </p>
      {offer.note && <p className="whitespace-pre-wrap break-words text-base text-text">{offer.note}</p>}
      <RoutineWeeks days={offer.days} weekdays={offer.weekdays} weeks={offer.weeks} from={offer.fromWeek ?? 1} />
      {offer.replaces && (
        <p className="break-words text-sm font-semibold text-warning">
          Tu programa «{offer.replaces}» se archiva; no se borra.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <button type="button" disabled={busy !== null || !today} onClick={() => void answer(true)} className={PRIMARY}>
        {busy === 'yes' ? 'Guardando…' : update ? 'Usar los cambios' : 'Empezarla'}
      </button>
      <button type="button" disabled={busy !== null || !today} onClick={() => void answer(false)} className={SECONDARY}>
        {busy === 'no' ? 'Guardando…' : 'Ahora no'}
      </button>
    </section>
  );
}
