'use client';

import { use, useState } from 'react';
import { TitleBar } from '../../../../components/BackButton';
import { LOST, useLoad } from '../../../../components/coach/api';
import RoutineBuilder from '../../../../components/coach/RoutineBuilder';
import { CARD, PAGE, Waiting } from '../../../../components/coach/ui';
import type { Athlete, RoutineDesk } from '../../../../lib/coach/types';

/** Armar una rutina para un atleta o, con `?cambiar=1`, corregir la que lleva. */
export default function RoutinePage(props: {
  params: Promise<{ clientId: string }>;
  searchParams: Promise<{ cambiar?: string }>;
}) {
  const { clientId } = use(props.params);
  const update = use(props.searchParams).cambiar === '1';
  const athlete = useLoad<{ athlete: Athlete }>(`/api/coach/clients/${clientId}`);
  const desk = useLoad<{ desk: RoutineDesk }>(`/api/coach/clients/${clientId}/routine`);
  const [lost, setLost] = useState(false);
  const who = athlete.data?.athlete;
  const data = desk.data?.desk;
  const name = who ? who.name || who.email : '';
  const gone = lost || athlete.status === 'forbidden' || desk.status === 'forbidden';
  const current = update ? (data?.current ?? null) : null;

  return (
    <main className={PAGE}>
      <TitleBar href={`/coach/${clientId}`} label={`Volver a ${name || 'tu atleta'}`}>
        {update ? 'Cambiar lo que falta' : 'Nueva rutina'}
      </TitleBar>
      {gone ? (
        <p role="alert" className={`${CARD} text-base text-text`}>
          {LOST}
        </p>
      ) : !who || !data ? (
        <Waiting
          status={who ? desk.status : athlete.status}
          onRetry={() => {
            athlete.retry();
            desk.retry();
          }}
        />
      ) : update && !current?.fromWeek ? (
        <p role="status" className={`${CARD} text-base text-text`}>
          {current ? 'Ya no falta ninguna semana por cambiar.' : 'Ya no lleva una rutina tuya.'} Puedes mandarle una nueva.
        </p>
      ) : (
        <RoutineBuilder clientId={clientId} athlete={name} desk={data} current={current} onLost={() => setLost(true)} />
      )}
    </main>
  );
}
