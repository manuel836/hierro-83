'use client';

import { useState } from 'react';
import { MAX_ROUTINE_NOTE, planDays } from '../../lib/coach/routine';
import type { RoutineDesk } from '../../lib/coach/types';
import { send } from './api';
import { routineDays, toSend, type Draft } from './routineDraft';
import RoutineWeeks from './RoutineWeeks';
import { AREA, CARD, PRIMARY, SECONDARY } from './ui';

interface RoutinePreviewProps {
  clientId: string;
  athlete: string;
  draft: Draft;
  current: RoutineDesk['current'];
  onNote: (note: string) => void;
  onTried: () => void;
  onBack: () => void;
  onSent: () => void;
  /** Su rutina ya no es la del borrador. */
  onStale: () => void;
  onLost: () => void;
}

export default function RoutinePreview(props: RoutinePreviewProps) {
  const { clientId, athlete, draft, current } = props;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  const days = routineDays(draft);

  async function submit() {
    setError('');
    setBusy(true);
    props.onTried();
    const result = await send(`/api/coach/clients/${clientId}/routine`, 'POST', toSend(draft, current));
    if (result.ok) {
      props.onSent();
      return;
    }
    setBusy(false);
    if (result.status === 403) props.onLost();
    else if (['weekdays_changed', 'program_not_active', 'program_not_found'].includes(result.error)) setStale(true);
    else if (result.status === 0) setError('No se mandó. Revisa tu conexión e inténtalo de nuevo; tu borrador sigue aquí.');
    else if (result.error === 'routine_too_big') setError('Es demasiado larga para mandarla. Quita semanas, ejercicios o notas.');
    else setError('No se mandó. Inténtalo de nuevo; tu borrador sigue aquí.');
  }

  return (
    <>
      <div>
        <h2 className="break-words text-xl font-bold text-text">{draft.name.trim()}</h2>
        <p className="text-sm text-muted">Así la verá {athlete}.</p>
      </div>
      <RoutineWeeks
        days={planDays(days, draft.weeks, (id) => id)}
        weekdays={days.map((d) => d.weekday)}
        weeks={draft.weeks}
        from={current?.fromWeek ?? 1}
      />
      <label className="flex flex-col gap-1 text-sm font-semibold text-text">
        Nota para {athlete} (opcional)
        <textarea
          rows={3}
          maxLength={MAX_ROUTINE_NOTE}
          value={draft.note}
          onChange={(e) => props.onNote(e.target.value)}
          className={`${AREA} font-normal`}
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {stale ? (
        <section role="alert" className={CARD}>
          <p className="text-base text-text">Su rutina ya cambió. Hay que empezar el cambio otra vez.</p>
          <button type="button" onClick={props.onStale} className={PRIMARY}>
            Empezar otra vez
          </button>
        </section>
      ) : (
        <button type="button" disabled={busy} onClick={() => void submit()} className={`${PRIMARY} break-words`}>
          {busy ? 'Mandando…' : `Mandar a ${athlete}`}
        </button>
      )}
      <button type="button" disabled={busy} onClick={props.onBack} className={SECONDARY}>
        Volver a editar
      </button>
    </>
  );
}
