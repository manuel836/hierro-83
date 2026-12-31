'use client';

import { useRef, useState, type FormEvent } from 'react';
import { shortDate, toLocalDate } from '../../lib/stats/calendar';
import type { Message } from '../../lib/coach/types';
import { send } from './api';
import { AREA, CARD, PRIMARY } from './ui';

interface MessagesProps {
  messages: Message[];
  /** El nombre de la otra persona. */
  other: string;
  path: string;
  onSent: () => Promise<void> | void;
  onLost: () => void;
}

/** El hilo y su caja. Los míos van a la derecha y dicen «Tú». */
export default function Messages({ messages, other, path, onSent, onLost }: MessagesProps) {
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  /** Lo que ya aceptó el servidor, aunque falle volver a leer el hilo. */
  const [sent, setSent] = useState<Message[]>([]);
  /** El mismo id al reintentar: si el primero sí llegó, no se manda dos veces. */
  const id = useRef('');
  const ordered = [...messages, ...sent.filter((one) => !messages.some((m) => m.id === one.id))].sort((a, b) =>
    a.at.localeCompare(b.at),
  );

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!body.trim()) {
      setError('Escribe un mensaje.');
      return;
    }
    setError('');
    setBusy(true);
    id.current ||= crypto.randomUUID();
    const result = await send<{ message: Message }>(path, 'POST', { id: id.current, body: body.trim() });
    if (result.ok) {
      id.current = '';
      setBody('');
      const { message } = result.data!;
      setSent((now) => [...now, message]);
      await onSent();
    } else if (result.status === 403 || result.status === 404) {
      onLost();
    } else {
      setError('No se envió. Revisa tu conexión e inténtalo de nuevo.');
    }
    setBusy(false);
  }

  return (
    <section aria-label="Mensajes" className={CARD}>
      <h2 className="text-lg font-bold text-text">Mensajes</h2>
      {ordered.length === 0 ? (
        <p className="text-sm text-muted">Todavía no hay mensajes.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {ordered.map((message) => (
            <li
              key={message.id}
              className={`max-w-[85%] rounded-md px-3 py-2 ${
                message.mine ? 'self-end bg-accent-soft' : 'self-start bg-surface-muted'
              }`}
            >
              <p className="text-xs font-semibold text-muted">
                {message.mine ? 'Tú' : other} · {shortDate(toLocalDate(message.at), toLocalDate(new Date()))}
              </p>
              <p className="whitespace-pre-wrap break-words text-base text-text">{message.body}</p>
            </li>
          ))}
        </ul>
      )}
      <form noValidate onSubmit={submit} className="flex flex-col gap-2">
        <label className="flex flex-col gap-1 text-sm font-semibold text-text">
          Mensaje
          <textarea rows={3} maxLength={2000} value={body} onChange={(e) => {
              id.current = '';
              setBody(e.target.value);
            }} className={AREA} />
        </label>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className={PRIMARY}>
          {busy ? 'Enviando…' : 'Enviar'}
        </button>
      </form>
    </section>
  );
}
