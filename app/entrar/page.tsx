'use client';

import { useState, type FormEvent } from 'react';
import { passwordProblem } from '../../lib/auth/password';
import { getCardioShelf } from '../../lib/cardio/shelf';
import { isAnotherAccount, rememberAccount } from '../../lib/device';
import { hasUnsavedResult } from '../../lib/meet/phone';
import { getWorkbook } from '../../lib/sessions/workbook';
import { getShelf } from '../../lib/technique/shelf';

/** El nuestro y el del firewall de Vercel, que contesta 429 sin JSON. */
const SLOW_DOWN = 'Demasiados intentos. Espera 10 minutos y vuelve a intentarlo.';
const ERRORS: Record<string, string> = {
  invalid_email: 'Revisa el correo: no parece válido.',
  wrong_login:
    'El correo o la contraseña no coinciden. Si aún no tienes contraseña o la olvidaste, toca «No tengo contraseña o la olvidé».',
  invalid_code: 
    'El código no es correcto o ya venció. Pide otro. Si ya guardaste tu contraseña, entra con ella.',
  too_many: SLOW_DOWN,
  weak_password: 'Esa contraseña no sirve. Elige otra.',
  saved: 'Tu contraseña ya quedó guardada. Entra con ella.',
  busy: 'Hay mucha gente entrando a la vez. Espera un minuto y vuelve a intentarlo.',
  down: 'El acceso está fallando de nuestro lado. Vuelve a intentarlo en un rato.',
};

type Step = 'enter' | 'ask' | 'code';
/** `new`: crear cuenta. `reset`: sin contraseña u olvidada. */
type Kind = 'new' | 'reset';

/** `null` si salió bien; si no, el código de la falla y lo que se dice. */
async function post(path: string, body: unknown): Promise<{ code: string; text: string } | null> {
  try {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.ok) return null;
    const answer = (await res.json().catch(() => null)) as { error?: string } | null;
    const code = answer?.error ?? (res.status === 429 ? 'too_many' : '');
    return { code, text: ERRORS[code] ?? 'No se pudo entrar. Reintenta más tarde.' };
  } catch {
    return { code: 'offline', text: 'Sin conexión con el servidor. Reintenta.' };
  }
}

/** Al entrar otra cuenta se borra lo de la anterior: si hay algo sin subir, primero se pregunta. */
async function agreesToLose(email: string): Promise<boolean> {
  try {
    const waiting = getWorkbook().waiting() + getShelf().waiting() + getCardioShelf().waiting();
    if (waiting === 0 && !hasUnsavedResult()) return true;
    if (!(await isAnotherAccount(window.localStorage, email))) return true;
  } catch {
    return true;
  }
  return window.confirm(
    'En este teléfono hay entrenos de otra cuenta que no se han subido. Si entras con este correo, se borran. ¿Quieres seguir?',
  );
}

const inputClass =
  'h-12 w-full min-w-0 rounded-md border border-border-input bg-surface px-3 text-base text-text';
const linkClass = 'min-h-[3rem] px-3 text-sm font-semibold text-accent disabled:opacity-50';

function PasswordField({
  label,
  autoComplete,
  value,
  onChange,
  hint,
}: {
  label: string;
  autoComplete: 'current-password' | 'new-password';
  value: string;
  onChange: (value: string) => void;
  hint?: string;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={autoComplete} className="text-sm font-medium text-text">
        {label}
      </label>
      <div className="flex gap-2">
        <input
          id={autoComplete}
          name={autoComplete}
          type={shown ? 'text' : 'password'}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          aria-describedby={hint ? `${autoComplete}-hint` : undefined}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={inputClass}
        />
        <button
          type="button"
          aria-pressed={shown}
          onClick={() => setShown(!shown)}
          className="h-12 w-20 shrink-0 rounded-md border border-border-input text-sm font-semibold text-accent"
        >
          {shown ? 'Ocultar' : 'Ver'}
        </button>
      </div>
      {hint && (
        <p id={`${autoComplete}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

/**
 * Pantalla de acceso. Se entra con correo y contraseña; crear la cuenta, la cuenta sin
 * contraseña y el olvido comparten un recorrido: código del correo y contraseña nueva.
 * Con código, y no enlace, todo pasa dentro de la app instalada: un enlace se abriría en
 * el navegador, que tiene otra sesión.
 */
export default function EntrarPage() {
  const [step, setStep] = useState<Step>('enter');
  const [kind, setKind] = useState<Kind>('reset');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resent, setResent] = useState(false);

  function go(next: Step) {
    setStep(next);
    setPassword('');
    setCode('');
    setError(null);
    setResent(false);
  }

  async function askForCode(again = false) {
    setBusy(true);
    setError(null);
    setResent(false);
    const failure = await post('/api/auth/send-code', { email, kind });
    if (failure) setError(failure.text);
    else if (again) {
      setCode('');
      setResent(true);
    } else go('code');
    setBusy(false);
  }

  async function open(path: string, body: unknown) {
    setBusy(true);
    setError(null);
    setResent(false);
    if (!(await agreesToLose(email))) {
      setBusy(false);
      return;
    }
    const failure = await post(path, body);
    if (!failure) {
      try {
        await rememberAccount(window.localStorage, email);
      } catch {
        // Sin almacenamiento no hay nada que separar.
      }
      // Carga completa: la cabecera y las pantallas releen la sesión.
      window.location.assign('/hoy');
      return;
    }
    if (failure.code === 'saved') go('enter');
    setError(failure.text);
    setBusy(false);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (step === 'ask') return void askForCode();
    if (step === 'enter') return void open('/api/auth/enter', { email, password });
    const problem = passwordProblem(password, email);
    if (problem) return setError(problem);
    void open('/api/auth/verify-code', { email, code, password });
  }

  const submit = {
    enter: ['Entrar', 'Entrando…'],
    ask: ['Enviarme un código', 'Enviando…'],
    code: ['Guardar y entrar', 'Un momento…'],
  }[step];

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
          {step === 'enter'
            ? 'Qué bueno verte. Tu entreno, tu comida y tu progreso en un solo lugar.'
            : step === 'code'
              ? 'Ya casi: escribe el código y tu contraseña nueva.'
              : kind === 'new'
                ? 'Crea tu cuenta: empieza con tu correo.'
                : 'Crea una contraseña nueva: empieza con tu correo.'}
        </p>
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {step === 'code' && (
        <p role="status" className="break-words text-sm text-muted">
          {resent && 'Pedimos otro código. '}
          {kind === 'new'
            ? `Enviamos un código a ${email}. Si no llega, revisa el correo no deseado.`
            : 'Si hay una cuenta con ese correo, te llegará un código. Revisa el correo no deseado.'}
        </p>
      )}
      {/* method="post": si se envía antes de que cargue la página, nada queda en la dirección. */}
      <form key={step} method="post" onSubmit={handleSubmit} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm font-medium text-text">
          Correo
          <input
            name="email"
            type="email"
            autoComplete="username"
            required
            readOnly={step === 'code'}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className={`${inputClass} read-only:text-muted`}
          />
        </label>
        {step === 'enter' && (
          <PasswordField
            label="Contraseña"
            autoComplete="current-password"
            value={password}
            onChange={setPassword}
          />
        )}
        {step === 'code' && (
          <>
            <label className="flex flex-col gap-1 text-sm font-medium text-text">
              Código
              <input
                name="code"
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
            <PasswordField
              label="Contraseña nueva"
              autoComplete="new-password"
              value={password}
              onChange={setPassword}
              hint="8 caracteres o más. No hacen falta símbolos ni mayúsculas."
            />
          </>
        )}
        <button
          type="submit"
          disabled={busy}
          className="h-14 rounded-md bg-accent px-5 text-base font-semibold text-on-accent disabled:opacity-50"
        >
          {submit[busy ? 1 : 0]}
        </button>
        {step === 'enter' && (
          <>
            {(['reset', 'new'] as const).map((next) => (
              <button
                key={next}
                type="button"
                disabled={busy}
                onClick={() => {
                  setKind(next);
                  go('ask');
                }}
                className={linkClass}
              >
                {next === 'reset' ? 'No tengo contraseña o la olvidé' : 'Crear cuenta'}
              </button>
            ))}
            <p className="text-center text-sm text-muted">
              ¿Antes entrabas con un código? Crea tu contraseña una vez y conservas tus datos.
            </p>
          </>
        )}
        {step === 'code' && (
          <>
            <button type="button" disabled={busy} onClick={() => void askForCode(true)} className={linkClass}>
              Pedir otro código
            </button>
            <button type="button" disabled={busy} onClick={() => go('ask')} className={linkClass}>
              Usar otro correo
            </button>
          </>
        )}
        {step !== 'enter' && (
          <button type="button" disabled={busy} onClick={() => go('enter')} className={linkClass}>
            Volver a entrar
          </button>
        )}
      </form>
    </main>
  );
}
