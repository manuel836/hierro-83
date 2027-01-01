'use client';

import { useRef, useState, type FormEvent } from 'react';
import { ENERGY, MAX_NOTE, SORENESS, STRESS, type CheckInAnswers } from '../../lib/coach/week';
import type { MyCoach } from '../../lib/coach/types';
import Answers from './Answers';
import { send } from './api';
import { forgetNews } from './CoachCard';
import { AREA, CARD, PRIMARY, SECONDARY } from './ui';

const GROUPS = [
  { key: 'energy', legend: '¿Cómo estuvo tu energía?', options: ENERGY },
  { key: 'soreness', legend: '¿Cuánto dolor muscular traes?', options: SORENESS },
  { key: 'stress', legend: '¿Cuánto estrés tuviste?', options: STRESS },
] as const;

type Key = (typeof GROUPS)[number]['key'];

interface CheckInFormProps {
  checkIn: NonNullable<MyCoach['checkIn']>;
  onSaved: () => Promise<void> | void;
}

export default function CheckInForm({ checkIn, onSaved }: CheckInFormProps) {
  const [saved, setSaved] = useState(checkIn.answers);
  const [editing, setEditing] = useState(checkIn.answers === null);
  const [picked, setPicked] = useState<Partial<Record<Key, string>>>(
    checkIn.answers ?? (checkIn.energy ? { energy: checkIn.energy } : {}),
  );
  const [note, setNote] = useState(checkIn.answers?.note ?? '');
  const [missing, setMissing] = useState<Key[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const empty = GROUPS.filter(({ key }) => !picked[key]).map(({ key }) => key);
    setMissing(empty);
    setError('');
    if (empty.length > 0) {
      form.current?.querySelector<HTMLInputElement>(`input[name="${empty[0]}"]`)?.focus();
      return;
    }
    const answers = { ...picked, ...(note.trim() ? { note: note.trim() } : {}) } as CheckInAnswers;
    setBusy(true);
    const result = await send('/api/check-ins', 'PUT', { due: checkIn.due, answers });
    setBusy(false);
    if (result.ok) {
      forgetNews();
      setSaved(answers);
      setEditing(false);
      await onSaved();
    } else if (result.status === 409 || result.status === 403) {
      // Lo escrito se queda a la vista: quizá quiera copiarlo.
      setError('Este check-in ya cerró y no se mandó. Si quieres, copia tu nota y mándala como mensaje.');
    } else {
      setError('No se mandó. Revisa tu conexión e inténtalo de nuevo.');
    }
  }

  return (
    <section aria-label="Check-in" className={CARD}>
      <h2 className="text-lg font-bold text-text">Tu check-in de la semana</h2>
      {!editing && saved ? (
        <>
          <p role="status" className="text-sm font-semibold text-success">
            Ya contestaste. Tu coach lo puede ver.
          </p>
          <Answers answers={saved} />
          <button type="button" onClick={() => setEditing(true)} className={SECONDARY}>
            Corregir
          </button>
        </>
      ) : (
        <form ref={form} noValidate onSubmit={submit} className="flex flex-col gap-4">
          {GROUPS.map(({ key, legend, options }) => {
            const wrong = missing.includes(key);
            return (
              <fieldset key={key} className="min-w-0" aria-describedby={wrong ? `check-${key}-error` : undefined}>
                <legend className="mb-2 text-sm font-semibold text-text">{legend}</legend>
                <div className="grid grid-cols-3 gap-2">
                  {Object.entries(options).map(([value, label]) => (
                    <label
                      key={value}
                      className={`flex min-h-12 min-w-0 items-center justify-center rounded-md border px-1 text-center text-sm font-semibold has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${
                        picked[key] === value
                          ? 'border-accent bg-accent-soft text-accent'
                          : wrong
                            ? 'border-danger bg-surface text-text'
                            : 'border-border bg-surface text-text'
                      }`}
                    >
                      <input
                        type="radio"
                        name={key}
                        value={value}
                        checked={picked[key] === value}
                        onChange={() => {
                          setPicked((now) => ({ ...now, [key]: value }));
                          setMissing((now) => now.filter((one) => one !== key));
                        }}
                        className="sr-only"
                      />
                      {label}
                    </label>
                  ))}
                </div>
                {wrong && (
                  <p id={`check-${key}-error`} role="alert" className="mt-1 text-sm text-danger">
                    Elige una respuesta.
                  </p>
                )}
                {key === 'energy' && !saved && checkIn.energy && (
                  <p className="mt-1 text-xs text-muted">Lo que dijiste en tu revisión.</p>
                )}
              </fieldset>
            );
          })}
          <label className="flex flex-col gap-1 text-sm font-semibold text-text">
            Nota (opcional)
            <textarea rows={3} maxLength={MAX_NOTE} value={note} onChange={(e) => setNote(e.target.value)} className={AREA} />
          </label>
          {note.length > 400 && (
            <p aria-live="polite" className="-mt-3 text-xs text-muted">
              {note.length} de {MAX_NOTE} caracteres
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy} className={PRIMARY}>
            {busy ? 'Mandando…' : 'Mandar a mi coach'}
          </button>
        </form>
      )}
      <p className="text-xs text-muted">Tu coach ya ve tu peso, tu sueño, tu cardio y tus entrenos.</p>
      <p className="text-xs text-muted">Si algo te preocupa de tu salud, consulta a un médico.</p>
    </section>
  );
}
