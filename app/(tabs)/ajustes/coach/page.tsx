'use client';

import { ChevronDown } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { TitleBar } from '../../../../components/BackButton';
import { LOST, send, useLoad } from '../../../../components/coach/api';
import CheckInForm from '../../../../components/coach/CheckInForm';
import { keepNews } from '../../../../components/coach/CoachCard';
import ConnectCoach, { Shared } from '../../../../components/coach/ConnectCoach';
import Messages from '../../../../components/coach/Messages';
import RoutineOffer from '../../../../components/coach/RoutineOffer';
import { markSeen } from '../../../../components/coach/seen';
import { CARD, DANGER, PAGE, Waiting } from '../../../../components/coach/ui';
import type { MyCoach } from '../../../../lib/coach/types';
import { viewOwner } from '../../../../lib/offline/view';
import { WEEKDAY_NAMES } from '../../../../lib/planner/focus';

/** Mi coach: conectarse, contestar el check-in y escribirse. */
export default function MyCoachPage() {
  const { status, data, load, retry, set } = useLoad<MyCoach>('/api/coach/mine');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const coach = data?.coach;

  useEffect(() => {
    if (!data) return;
    if (data.coach) markSeen(data);
    keepNews(data, viewOwner());
  }, [data]);

  async function lost(text: string) {
    setNotice(text);
    await load();
  }

  async function end() {
    if (!window.confirm('¿Terminar con tu coach? Dejará de ver tus datos. Los mensajes que ya se mandaron se quedan.')) return;
    setError('');
    setBusy(true);
    const result = await send('/api/coach/mine', 'DELETE');
    setBusy(false);
    if (result.ok) {
      setNotice('Terminaste con tu coach. Ya no ve tus datos.');
      set({ coach: null, checkIn: null, routine: null, reviews: [], messages: [] });
    } else {
      setError('No se pudo. Revisa tu conexión e inténtalo de nuevo.');
    }
  }

  return (
    <main className={PAGE}>
      <TitleBar href="/ajustes" label="Volver a Ajustes">
        Mi coach
      </TitleBar>
      {notice && (
        <p role="status" className="text-sm text-text">
          {notice}
        </p>
      )}
      {!data ? (
        <Waiting status={status} onRetry={retry} />
      ) : !coach ? (
        <ConnectCoach
          onConnected={(mine) => {
            setNotice('');
            set(mine);
          }}
        />
      ) : (
        <>
          <p className="break-words text-base text-text">
            Te entrena <span className="font-semibold">{coach.name}</span>.
          </p>
          {data.routine && (
            <RoutineOffer
              key={data.routine.id}
              offer={data.routine}
              coach={coach.name}
              onDone={(text) => {
                window.scrollTo(0, 0);
                void lost(text);
              }}
            />
          )}
          {data.checkIn ? (
            <CheckInForm
              key={data.checkIn.due}
              checkIn={data.checkIn}
              onSaved={load}
            />
          ) : (
            <p className="text-sm text-muted">
              {coach.day === null
                ? 'Tu coach todavía no te pide check-in.'
                : `Tu check-in sale cada ${WEEKDAY_NAMES[coach.day]}.`}
            </p>
          )}
          {data.reviews.length > 0 && (
            <section aria-label="Tus entrenos revisados" className={CARD}>
              <h2 className="text-lg font-bold text-text">Lo que vio en tus entrenos</h2>
              <ul className="divide-y divide-border">
                {data.reviews.map((review) => (
                  <li key={review.id} className="flex flex-col gap-1 py-2">
                    <p className="whitespace-pre-wrap break-words text-base text-text">{review.feedback}</p>
                    {review.note && (
                      <p className="whitespace-pre-wrap break-words text-sm text-muted">Para la siguiente: {review.note}</p>
                    )}
                    <Link
                      href={`/historial/${review.sessionId}`}
                      className="flex min-h-11 w-fit items-center text-sm font-semibold text-accent"
                    >
                      Ver el entreno
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <Messages
            messages={data.messages}
            other={coach.name}
            path="/api/coach/mine/messages"
            onSent={load}
            onLost={() => void lost(LOST)}
          />
          <details className="group rounded-lg border border-border bg-surface px-4">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-2 text-base font-bold text-text [&::-webkit-details-marker]:hidden">
              Qué compartes
              <ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0 text-muted group-open:rotate-180" />
            </summary>
            <div className="flex flex-col gap-3 pb-4">
              <Shared />
            </div>
          </details>
          {error && (
            <p role="alert" className={`${CARD} text-sm text-danger`}>
              {error}
            </p>
          )}
          <button type="button" disabled={busy} onClick={() => void end()} className={DANGER}>
            Terminar con mi coach
          </button>
        </>
      )}
    </main>
  );
}
