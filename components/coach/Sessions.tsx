'use client';

import { ChevronRight } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import type { AthleteSession } from '../../lib/coach/types';
import { setsText } from '../../lib/coach/week';
import { count, num } from '../../lib/format';
import { shortDate } from '../../lib/stats/calendar';
import BottomSheet from '../BottomSheet';
import { useToday } from '../useToday';
import { send } from './api';
import { AREA, CARD, PRIMARY } from './ui';

interface SessionsProps {
  clientId: string;
  sessions: AthleteSession[];
  onSaved: () => Promise<void> | void;
  onLost: () => void;
}

interface Draft {
  feedback: string;
  nextSessionNote: string;
}

/** Sus últimos entrenos; al tocar uno se le deja la revisión. */
export default function Sessions({ clientId, sessions, onSaved, onLost }: SessionsProps) {
  const today = useToday();
  const [open, setOpen] = useState<AthleteSession | null>(null);
  const [done, setDone] = useState(false);
  /** Lo escrito y sin guardar de cada entreno: cerrar la hoja no lo borra. */
  const drafts = useRef<Record<string, Draft>>({});

  return (
    <section aria-label="Sus entrenos" className={CARD}>
      <h2 className="text-lg font-bold text-text">Sus entrenos</h2>
      {sessions.length === 0 ? (
        <p className="text-sm text-muted">Todavía no termina ningún entreno.</p>
      ) : (
        <ul className="divide-y divide-border">
          {sessions.map((session) => (
            <li key={session.id}>
              <button
                type="button"
                onClick={() => {
                  setDone(false);
                  setOpen(session);
                }}
                className="flex min-h-14 w-full items-center gap-2 py-2 text-left"
              >
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-sm font-semibold text-text">
                    {shortDate(session.date, today || session.date)} · {session.name}
                  </span>
                  <span className="block text-sm text-muted">
                    {count(session.sets, 'serie', 'series')} · {num(session.volumeKg, 0)} kg
                    {session.reviewed && ' · Revisado'}
                  </span>
                </span>
                <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p role="status" className="text-sm text-success empty:hidden">
        {done ? 'Revisión guardada. La verá en Mi coach y la nota, en su siguiente sesión.' : ''}
      </p>
      <BottomSheet open={open !== null} title="Revisar entreno" onClose={() => setOpen(null)}>
        {open && (
          <Review
            clientId={clientId}
            session={open}
            draft={drafts.current[open.id]}
            onDraft={(draft) => {
              drafts.current[open.id] = draft;
            }}
            onSaved={() => {
              delete drafts.current[open.id];
              setOpen(null);
              setDone(true);
              void onSaved();
            }}
            onLost={() => {
              setOpen(null);
              onLost();
            }}
          />
        )}
      </BottomSheet>
    </section>
  );
}

function Review({
  clientId,
  session,
  draft,
  onDraft,
  onSaved,
  onLost,
}: {
  clientId: string;
  session: AthleteSession;
  draft?: Draft;
  onDraft: (draft: Draft) => void;
  onSaved: () => void;
  onLost: () => void;
}) {
  const [{ feedback, nextSessionNote }, setText] = useState<Draft>(draft ?? { feedback: '', nextSessionNote: '' });
  const write = (change: Partial<Draft>) => {
    const next = { feedback, nextSessionNote, ...change };
    setText(next);
    onDraft(next);
  };
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!feedback.trim()) {
      setError('Escribe qué viste en este entreno.');
      return;
    }
    setError('');
    setBusy(true);
    const result = await send(`/api/coach/clients/${clientId}/review`, 'POST', {
      sessionId: session.id,
      feedback: feedback.trim(),
      nextSessionNote: nextSessionNote.trim(),
    });
    setBusy(false);
    if (result.ok) onSaved();
    else if (result.status === 403) onLost();
    else setError('No se guardó. Revisa tu conexión e inténtalo de nuevo.');
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4 pt-3">
      {session.lifts.length > 0 && (
        <ul aria-label="Lo que hizo" className="flex flex-col gap-2">
          {session.lifts.map(({ name, asked, sets }, i) => (
            <li key={i} className="break-words text-sm text-muted">
              <span className="block font-semibold text-text">{name}</span>
              {asked.length > 0 && <span className="block">Tenía previsto: {asked.join(' · ')}</span>}
              <span className="block">{sets.length > 0 ? `Hizo: ${setsText(sets)}` : 'No lo hizo'}</span>
            </li>
          ))}
        </ul>
      )}
      <label className="flex flex-col gap-1 text-sm font-semibold text-text">
        ¿Qué viste?
        <textarea rows={4} maxLength={2000} value={feedback} onChange={(e) => write({ feedback: e.target.value })} className={AREA} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-semibold text-text">
        Nota para su siguiente sesión (opcional)
        <textarea
          rows={2}
          maxLength={2000}
          value={nextSessionNote}
          onChange={(e) => write({ nextSessionNote: e.target.value })}
          className={AREA}
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className={PRIMARY}>
        {busy ? 'Guardando…' : 'Guardar revisión'}
      </button>
    </form>
  );
}
