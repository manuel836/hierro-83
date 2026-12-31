'use client';

import { useState, type FormEvent } from 'react';
import { isAnotherAccount, rememberAccount } from '../../lib/device';
import { hasUnsavedResult } from '../../lib/meet/phone';
import { getWorkbook } from '../../lib/sessions/workbook';
import { getShelf } from '../../lib/technique/shelf';

const ERRORS: Record<string, string> = {
  invalid_email: 'Revisa el correo: no parece válido.',
  send_failed: 'No se pudo enviar el código. Espera un minuto y reintenta.',
  invalid_code: 'El código no es correcto o ya venció.',
  too_many_attempts: 'Demasiados intentos. Pide un código nuevo.',
};
/** El firewall de Vercel contesta 429 sin JSON. */
const SLOW_DOWN = 'Demasiados intentos. Espera 10 minutos y vuelve a intentarlo.';

async function post(path: string, body: unknown): Promise<string | null> {
  try {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.ok) return null;
    if (res.status === 429) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      return body?.error === 'too_many_attempts' ? ERRORS.too_many_attempts : SLOW_DOWN;
    }
    const { error } = (await res.json()) as { error?: string };
    return ERRORS[error ?? ''] ?? 'No se pudo entrar. Reintenta más tarde.';
  } catch {
    return 'Sin conexión con el servidor. Reintenta.';
  }
}

/** Al entrar otra cuenta se borra lo de la anterior: si hay algo sin subir, primero se pregunta. */
async function agreesToLose(email: string): Promise<boolean> {
  try {
    if (getWorkbook().waiting() + getShelf().waiting() === 0 && !hasUnsavedResult()) return true;
    if (!(await isAnotherAccount(window.localStorage, email))) return true;
  } catch {
    return true;
  }
  return window.confirm(
    'En este teléfono hay entrenos de otra cuenta que no se han subido. Si entras con este correo, se borran. ¿Quieres seguir?',
  );
}

/**
 * Pantalla de acceso en dos pasos: correo y código de un solo uso.
 * Con código, y no enlace, se entra también desde la app instalada:
 * un enlace se abriría en el navegador, que tiene otra sesión.
 */
export default function EntrarPage() {
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    if (step === 'email' && !(await agreesToLose(email))) {
      setBusy(false);
      return;
    }
    const failure =
      step === 'email'
        ? await post('/api/auth/send-code', { email })
        : await post('/api/auth/verify-code', { email, code });
    if (!failure && step === 'code') {
      try {
        await rememberAccount(window.localStorage, email);
      } catch {
        // Sin almacenamiento no hay nada que separar.
      }
      // Carga completa: la cabecera y las pantallas releen la sesión.
      window.location.assign('/hoy');
      return;
    }
    if (failure) setError(failure);
    else setStep('code');
    setBusy(false);
  }

  const inputClass =
    'h-12 w-full min-w-0 rounded-md border border-border-input bg-surface px-3 text-base text-text';

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <span
          aria-hidden="true"
          className="numeric flex h-24 w-24 items-center justify-center rounded-lg bg-accent text-5xl text-on-accent"
        >
          83
        </span>
        <h1 className="text-3xl font-extrabold text-text">Hierro 83</h1>
        <p className="text-base text-muted">
          {step === 'email'
            ? 'Qué bueno verte. Tu entreno, tu comida y tu progreso en un solo lugar.'
            : 'Ya casi: escribe el código que te llegó.'}
        </p>
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <form
        onSubmit={(event) => void handleSubmit(event)}
        className="flex flex-col gap-3"
      >
        {step === 'email' ? (
          <label className="flex flex-col gap-1 text-sm font-medium text-text">
            Correo
            <input
              key="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className={inputClass}
            />
          </label>
        ) : (
          <>
            <p role="status" className="text-sm text-muted">
              Enviamos un código a {email}. Si no llega, revisa el correo no
              deseado.
            </p>
            <label className="flex flex-col gap-1 text-sm font-medium text-text">
              Código
              <input
                key="code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                autoFocus
                value={code}
                onChange={(event) => setCode(event.target.value)}
                className="numeric h-16 w-full min-w-0 rounded-md border border-border-input bg-surface px-3 text-center text-3xl tracking-[0.3em] text-text"
              />
            </label>
          </>
        )}
        <button
          type="submit"
          disabled={busy}
          className="h-14 rounded-md bg-accent px-5 text-base font-semibold text-on-accent disabled:opacity-50"
        >
          {step === 'email'
            ? busy
              ? 'Enviando…'
              : 'Enviarme un código'
            : busy
              ? 'Entrando…'
              : 'Entrar'}
        </button>
        {step === 'code' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setStep('email');
              setCode('');
              setError(null);
            }}
            className="min-h-[3rem] px-3 text-sm font-semibold text-accent disabled:opacity-50"
          >
            Usar otro correo o pedir otro código
          </button>
        )}
      </form>
    </main>
  );
}
