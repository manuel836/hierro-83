'use client';

import { useEffect, useRef, useState } from 'react';

const QUICK_DURATIONS = [
  { seconds: 30, label: '30 s' },
  { seconds: 60, label: '1 min' },
  { seconds: 120, label: '2 min' },
  { seconds: 180, label: '3 min' },
  { seconds: 300, label: '5 min' },
];

export interface RestTimerProps {
  /**
   * Marca de tiempo (ms) en la que terminó el último guardado
   * de serie. Cada cambio arranca el temporizador con la
   * duración seleccionada. null = sin arrancar aún.
   */
  startSignal: number | null;
  /** Duración por defecto en segundos (180 = 3 min). */
  defaultSeconds?: number;
  /** Descanso del ejercicio recién registrado; se aplica al arrancar. */
  restSeconds?: number | null;
  onFinished?: () => void;
}

/**
 * RestTimer — temporizador de descanso (S10, T3).
 * Círculo de cuenta atrás (120px) + chips rápidos (30 s, 1 min,
 * 2 min, 3 min, 5 min) + botones ±15 s. Estados: running
 * ("Descansando", círculo + segundos restantes en numeric),
 * paused, finished (toast "¡Descanso terminado!").
 *
 * Sigue en segundo plano: el resto no se acumula con ticks,
 * se calcula desde `endAt` (reloj de pared). Si la app pasa a
 * segundo plano o se cierra la pantalla y se vuelve, el número
 * que se muestra es el correcto; el círculo no anima cuando
 * `prefers-reduced-motion` lo pide (solo muestra el número).
 */
export default function RestTimer({
  startSignal,
  defaultSeconds = 180,
  restSeconds = null,
  onFinished,
}: RestTimerProps) {
  const [durationSeconds, setDurationSeconds] = useState(defaultSeconds);
  const [endAt, setEndAt] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [remainingMs, setRemainingMs] = useState<number | null>(null);
  const [finished, setFinished] = useState(false);
  const onFinishedRef = useRef(onFinished);
  onFinishedRef.current = onFinished;

  // Arranca solo al registrar una serie (cambio de startSignal).
  useEffect(() => {
    if (startSignal == null) return;
    const next = restSeconds ?? durationSeconds;
    setDurationSeconds(next);
    setRemainingMs(null);
    setEndAt(Date.now() + next * 1000);
    setPaused(false);
    setFinished(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startSignal]);

  // Tick cada 250 ms: el resto sale de endAt, no de ticks acumulados.
  useEffect(() => {
    if (endAt == null || paused) return;
    const id = setInterval(() => {
      const left = endAt - Date.now();
      if (left <= 0) {
        setRemainingMs(0);
        setFinished(true);
        setEndAt(null);
        onFinishedRef.current?.();
        clearInterval(id);
      } else {
        setRemainingMs(left);
      }
    }, 250);
    return () => clearInterval(id);
  }, [endAt, paused]);

  const remainingSeconds =
    remainingMs != null
      ? Math.ceil(remainingMs / 1000)
      : endAt != null
        ? Math.max(0, Math.ceil((endAt - Date.now()) / 1000))
        : durationSeconds;
  const running = endAt != null && !paused && !finished;
  const minutes = Math.floor(remainingSeconds / 60);
  const seconds = remainingSeconds % 60;
  const display = `${minutes}:${String(seconds).padStart(2, '0')}`;
  const progress =
    endAt != null ? Math.max(0, Math.min(1, remainingSeconds / durationSeconds)) : 1;

  function adjust(secondsDelta: number) {
    setDurationSeconds((d) => Math.max(15, d + secondsDelta));
    setEndAt((prev) =>
      prev == null ? null : prev + secondsDelta * 1000,
    );
  }

  function pickDuration(secondsValue: number) {
    setDurationSeconds(secondsValue);
    if (startSignal != null) {
      setEndAt(Date.now() + secondsValue * 1000);
      setPaused(false);
      setFinished(false);
    }
  }

  return (
    <section
      aria-label="Temporizador de descanso"
      className="flex flex-col items-center gap-3 rounded-lg border border-border bg-surface p-4"
    >
      <div
        role="timer"
        aria-live="polite"
        aria-label={
          running
            ? `Descansando, quedan ${display}`
            : finished
              ? 'Descanso terminado'
              : 'Temporizador de descanso'
        }
        className="flex h-[120px] w-[120px] items-center justify-center rounded-full border-4 border-accent bg-surface-muted"
        style={{ opacity: 0.35 + 0.65 * progress }}
      >
        <span className="text-xl font-bold text-text">{display}</span>
      </div>

      <p className="text-base font-semibold text-text">
        {finished
          ? '¡Descanso terminado!'
          : running
            ? 'Descansando'
            : paused
              ? 'En pausa'
              : 'Listo para descansar'}
      </p>

      <div
        className="flex flex-wrap justify-center gap-2"
        role="group"
        aria-label="Duración rápida"
      >
        {QUICK_DURATIONS.map((q) => (
          <button
            key={q.seconds}
            type="button"
            onClick={() => pickDuration(q.seconds)}
            aria-pressed={durationSeconds === q.seconds}
            className={
              durationSeconds === q.seconds
                ? 'h-9 rounded-full bg-accent px-3.5 text-sm font-semibold text-on-accent'
                : 'h-9 rounded-full bg-surface px-3.5 text-sm font-semibold text-text'
            }
          >
            {q.label}
          </button>
        ))}
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => adjust(-15)}
          aria-label="Quitar 15 segundos"
          className="h-12 rounded-md bg-surface px-4 text-sm font-semibold text-text"
        >
          −15 s
        </button>
        {running ? (
          <button
            type="button"
            onClick={() => {
              setPaused(true);
              setRemainingMs(Math.max(0, (endAt ?? Date.now()) - Date.now()));
            }}
            className="h-12 rounded-md bg-surface px-4 text-sm font-semibold text-text"
          >
            Pausa
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              if (remainingMs != null && remainingMs > 0) {
                setEndAt(Date.now() + remainingMs);
                setPaused(false);
                setFinished(false);
              }
            }}
            disabled={endAt == null && remainingMs == null}
            className="h-12 rounded-md bg-surface px-4 text-sm font-semibold text-text disabled:opacity-50"
          >
            Reanudar
          </button>
        )}
        <button
          type="button"
          onClick={() => adjust(15)}
          aria-label="Añadir 15 segundos"
          className="h-12 rounded-md bg-surface px-4 text-sm font-semibold text-text"
        >
          +15 s
        </button>
      </div>
    </section>
  );
}
