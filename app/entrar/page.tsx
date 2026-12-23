'use client';

import { useEffect, useState, type FormEvent } from 'react';

/**
 * Pantalla de acceso: pide el correo y envía el magic link.
 * El enlace vuelve a /auth/callback, que abre la sesión.
 */
export default function EntrarPage() {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('auth') === 'error') {
      setError(
        'El enlace no es válido o ya venció. Pide uno nuevo y ábrelo en este mismo navegador.',
      );
    }
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setStatus('sending');
    setError(null);
    try {
      const res = await fetch('/api/auth/magic-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      if (res.status === 400) {
        setError('Revisa el correo: no parece válido.');
        setStatus('idle');
        return;
      }
      if (!res.ok) throw new Error('send_failed');
      setStatus('sent');
    } catch {
      setError('No se pudo enviar el enlace. Espera un minuto y reintenta.');
      setStatus('idle');
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4 p-4">
      <h1 className="text-2xl font-bold text-text">Entrar</h1>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {status === 'sent' ? (
        <div
          role="status"
          className="rounded-lg border border-border bg-surface p-4"
        >
          <p className="text-base font-semibold text-text">Revisa tu correo</p>
          <p className="mt-1 text-sm text-muted">
            Enviamos un enlace a {email.trim()}. Ábrelo en este mismo
            navegador para entrar.
          </p>
          <button
            type="button"
            onClick={() => setStatus('idle')}
            className="mt-3 h-12 rounded-md bg-surface-muted px-5 text-sm font-semibold text-text"
          >
            Usar otro correo
          </button>
        </div>
      ) : (
        <form
          onSubmit={(event) => void handleSubmit(event)}
          className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4"
        >
          <label className="flex flex-col gap-1 text-sm font-medium text-text">
            Correo
            <input
              type="email"
              name="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
            />
          </label>
          <button
            type="submit"
            disabled={status === 'sending'}
            className="h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent disabled:opacity-50"
          >
            {status === 'sending' ? 'Enviando…' : 'Enviarme el enlace'}
          </button>
          <p className="text-sm text-muted">
            Sin contraseña: te llega un enlace para entrar.
          </p>
        </form>
      )}
    </div>
  );
}
