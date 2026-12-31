'use client';

import { useState, type FormEvent } from 'react';
import { cleanCode, CODE_LENGTH, NOT_SHARED, SHARED } from '../../lib/coach/week';
import type { MyCoach } from '../../lib/coach/types';
import { send } from './api';
import { CARD, PRIMARY, SECONDARY } from './ui';

export function Shared() {
  return (
    <>
      <ul className="list-disc pl-5 text-sm text-text">
        {SHARED.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <p className="text-sm text-muted">{NOT_SHARED}</p>
    </>
  );
}

function problem(status: number, error: string): string {
  if (error === 'code_not_found') return 'No encontramos ese código. Pídele a tu coach el que tiene ahora.';
  if (error === 'own_code') return 'Ese es tu propio código. Dáselo a quien vas a entrenar.';
  if (error === 'has_coach') return 'Ya tienes un coach. Termina con él antes de conectar con otro.';
  if (status === 429) return 'Hiciste muchos intentos. Espera un rato y vuelve a probar.';
  return 'No se pudo. Revisa tu conexión e inténtalo de nuevo.';
}

/** Escribir el código, ver quién es y qué verá, y aceptar. */
export default function ConnectCoach({ onConnected }: { onConnected: (mine: MyCoach) => void }) {
  const [code, setCode] = useState('');
  const [found, setFound] = useState<{ code: string; name: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function find(event: FormEvent) {
    event.preventDefault();
    const clean = cleanCode(code);
    if (clean.length !== CODE_LENGTH) {
      setError(`El código tiene ${CODE_LENGTH} letras y números. Revísalo.`);
      return;
    }
    setError('');
    setBusy(true);
    const result = await send<{ name: string }>('/api/coach/peek', 'POST', { code: clean });
    setBusy(false);
    if (result.ok) setFound({ code: clean, name: result.data!.name });
    else setError(problem(result.status, result.error));
  }

  async function connect() {
    setError('');
    setBusy(true);
    const result = await send<MyCoach>('/api/coach/mine', 'POST', { code: found!.code });
    // Sin una respuesta clara pudo quedar conectada: se pregunta antes de decir que no.
    const unsure = result.status === 0 || result.status >= 500;
    const now = unsure ? await send<MyCoach>('/api/coach/mine') : result;
    setBusy(false);
    if (now.ok && now.data?.coach) onConnected(now.data);
    else if (unsure && !now.ok) setError('No sabemos si quedó. Cuando tengas conexión, vuelve a abrir Mi coach para verlo.');
    else setError(problem(result.status, result.error));
  }

  const alert = error && (
    <p id="coach-code-error" role="alert" className="text-sm text-danger">
      {error}
    </p>
  );

  if (found) {
    return (
      <section aria-label="Conectar" className={CARD}>
        <h2 className="break-words text-lg font-bold text-text">Vas a conectarte con {found.name}</h2>
        <p className="text-sm font-semibold text-text">Verá:</p>
        <Shared />
        {alert}
        <button type="button" disabled={busy} onClick={() => void connect()} className={PRIMARY}>
          {busy ? 'Conectando…' : 'Conectar y compartir'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setFound(null);
            setError('');
          }}
          className={SECONDARY}
        >
          Cancelar
        </button>
      </section>
    );
  }

  return (
    <form noValidate onSubmit={find} aria-label="Buscar coach" className={CARD}>
      <p className="text-sm text-muted">Pídele su código a quien te va a entrenar. Antes de conectar verás qué compartes.</p>
      <label htmlFor="coach-code" className="-mb-2 text-sm font-semibold text-text">
        Código de tu coach
      </label>
      <input
        id="coach-code"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        autoCapitalize="characters"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? 'coach-code-error' : undefined}
        className={`numeric h-14 w-full min-w-0 rounded-md border bg-surface px-3 text-xl uppercase text-text ${
          error ? 'border-danger' : 'border-border-input'
        }`}
      />
      {alert}
      <button type="submit" disabled={busy} className={PRIMARY}>
        {busy ? 'Buscando…' : 'Buscar'}
      </button>
    </form>
  );
}
