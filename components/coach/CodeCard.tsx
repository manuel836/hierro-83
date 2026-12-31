'use client';

import { useState } from 'react';
import { showCode } from '../../lib/coach/week';
import { send, useLoad } from './api';
import { CARD, PRIMARY, SECONDARY } from './ui';

const LINK = 'https://hierro-83.vercel.app/ajustes/coach';

/** El código para que alguien se conecte: compartirlo o cambiarlo. */
export default function CodeCard() {
  const { status, data, retry, set } = useLoad<{ code: string }>('/api/coach/code');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const code = data ? showCode(data.code) : '';

  async function share() {
    const text = `Conéctate conmigo en Hierro 83: ${LINK} — mi código es ${code}`;
    setNote('');
    try {
      if (navigator.share) {
        await navigator.share({ text });
        return;
      }
    } catch (error) {
      if ((error as Error).name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setNote('Copiado. Pégalo en un mensaje.');
    } catch {
      setNote('No se pudo copiar. Escribe el código a mano.');
    }
  }

  async function change() {
    if (!window.confirm('¿Cambiar tu código? El código de antes dejará de servir. Tus atletas siguen conectados.')) return;
    setNote('');
    setBusy(true);
    const result = await send<{ code: string }>('/api/coach/code', 'POST');
    setBusy(false);
    if (result.ok) {
      set(result.data!);
      setNote('Código nuevo. El de antes ya no sirve.');
    } else {
      setNote('No se pudo cambiar. Revisa tu conexión e inténtalo de nuevo.');
    }
  }

  return (
    <section aria-label="Tu código" className={CARD}>
      <h2 className="text-lg font-bold text-text">Tu código</h2>
      <p className="numeric min-h-10 text-3xl tracking-wider text-text">
        {code || (status === 'loading' ? <span className="sr-only">Cargando…</span> : '')}
      </p>
      {status !== 'loading' && !data ? (
        <>
          <p role="alert" className="text-sm text-danger">
            No se pudo cargar tu código.
          </p>
          <button type="button" onClick={retry} className={SECONDARY}>
            Reintentar
          </button>
        </>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!data} onClick={() => void share()} className={`${PRIMARY} flex-1 whitespace-nowrap`}>
            Compartir
          </button>
          <button type="button" disabled={!data || busy} onClick={() => void change()} className={`${SECONDARY} flex-1 whitespace-nowrap`}>
            {busy ? 'Cambiando…' : 'Cambiar código'}
          </button>
        </div>
      )}
      <p role="status" className="text-sm text-muted empty:hidden">
        {note}
      </p>
    </section>
  );
}
