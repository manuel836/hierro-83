'use client';

import { useRouter } from 'next/navigation';
import { use, useState } from 'react';
import { TitleBar } from '../../../components/BackButton';
import { LOST, send, useLoad } from '../../../components/coach/api';
import AthleteWeekCard from '../../../components/coach/AthleteWeekCard';
import CheckInSchedule from '../../../components/coach/CheckInSchedule';
import Messages from '../../../components/coach/Messages';
import RoutineCard from '../../../components/coach/RoutineCard';
import Sessions from '../../../components/coach/Sessions';
import { CARD, DANGER, PAGE, Waiting } from '../../../components/coach/ui';
import type { Athlete } from '../../../lib/coach/types';

/** Un atleta: su semana y sus entrenos; luego, su rutina, el check-in y los mensajes. */
export default function AthletePage(props: { params: Promise<{ clientId: string }> }) {
  const { clientId } = use(props.params);
  const router = useRouter();
  const { status, data, load, retry } = useLoad<{ athlete: Athlete }>(`/api/coach/clients/${clientId}`);
  const [lost, setLost] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const athlete = data?.athlete;
  const name = athlete ? athlete.name || athlete.email : '';
  const gone = lost || status === 'forbidden';

  async function stop() {
    if (!window.confirm(`¿Dejar de entrenar a ${name}? Ya no verás sus datos. Los mensajes que ya se mandaron se quedan.`)) return;
    setError('');
    setBusy(true);
    const result = await send(`/api/coach/clients/${clientId}`, 'DELETE');
    if (result.ok) {
      router.push('/coach');
      return;
    }
    setBusy(false);
    if (result.status === 403) setLost(true);
    else setError('No se pudo. Revisa tu conexión e inténtalo de nuevo.');
  }

  return (
    <main className={PAGE}>
      <TitleBar href="/coach" label="Volver a Mis atletas">
        {name || 'Atleta'}
      </TitleBar>
      {gone ? (
        <p role="alert" className={`${CARD} text-base text-text`}>
          {LOST}
        </p>
      ) : !athlete ? (
        <Waiting status={status} onRetry={retry} />
      ) : (
        <>
          <AthleteWeekCard week={athlete.week} />
          <Sessions clientId={clientId} sessions={athlete.sessions} onSaved={load} onLost={() => setLost(true)} />
          <RoutineCard clientId={clientId} onLost={() => setLost(true)} />
          <CheckInSchedule athlete={athlete} onSaved={load} onLost={() => setLost(true)} />
          <Messages
            messages={athlete.messages}
            other={name}
            path={`/api/coach/clients/${clientId}/messages`}
            onSent={load}
            onLost={() => setLost(true)}
          />
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <button type="button" disabled={busy} onClick={() => void stop()} className={`${DANGER} break-words`}>
            Dejar de entrenar a {name}
          </button>
        </>
      )}
    </main>
  );
}
