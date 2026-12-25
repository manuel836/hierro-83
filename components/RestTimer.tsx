'use client';

import { Timer } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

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
  /** El del ejercicio en turno, para el botón «Descanso». */
  manualSeconds?: number | null;
  onFinished?: () => void;
  /** Tiempo del entreno, que se ve cuando no hay descanso en marcha. */
  clock?: ReactNode;
  /** «En curso · 3 de 10 series». */
  status?: string;
  /** Avance del entreno, de 0 a 1. */
  done?: number;
  /** De qué entreno es: al salir a otra pantalla y volver, sigue como estaba. */
  memory?: string;
}

/** Los descansos en marcha o en pausa. El que se salta o se cierra se quita. */
const kept = new Map<string, { durationSeconds: number; endAt: number | null; pausedMs: number | null }>();

/**
 * RestTimer — barra del entreno (S10, T3).
 * Sin descanso muestra el tiempo y el avance de la sesión; al guardar una
 * serie, el descanso ocupa ese mismo lugar, así el botón de guardar no se
 * mueve bajo el dedo. Las duraciones rápidas y la pausa están en un panel
 * que se abre al tocar el tiempo.
 *
 * Sigue en segundo plano: el resto no se acumula con ticks,
 * se calcula desde `endAt` (reloj de pared). Si la app pasa a
 * segundo plano o se cierra la pantalla y se vuelve, el número
 * que se muestra es el correcto.
 */
export default function RestTimer({
  startSignal,
  defaultSeconds = 180,
  restSeconds = null,
  manualSeconds = null,
  onFinished,
  clock,
  status,
  done = 0,
  memory = '',
}: RestTimerProps) {
  const [before] = useState(() => kept.get(memory));
  // Acabó mientras no estaba: se dice, pero ya sin vibrar.
  const [over] = useState(() => before?.endAt != null && before.endAt <= Date.now());
  const [durationSeconds, setDurationSeconds] = useState(before?.durationSeconds ?? defaultSeconds);
  const [endAt, setEndAt] = useState<number | null>(over ? null : (before?.endAt ?? null));
  const [paused, setPaused] = useState(before?.pausedMs != null);
  const [remainingMs, setRemainingMs] = useState<number | null>(before?.pausedMs ?? null);
  const [finished, setFinished] = useState(over);
  const [panel, setPanel] = useState(false);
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

  const pausedMs = paused ? remainingMs : null;
  useEffect(() => {
    if (!memory) return;
    if (endAt == null && pausedMs == null) kept.delete(memory);
    else kept.set(memory, { durationSeconds, endAt: pausedMs == null ? endAt : null, pausedMs });
  }, [memory, durationSeconds, endAt, pausedMs]);

  // Tick cada 250 ms: el resto sale de endAt, no de ticks acumulados.
  useEffect(() => {
    if (endAt == null || paused) return;
    const id = setInterval(() => {
      const left = endAt - Date.now();
      if (left <= 0) {
        setRemainingMs(0);
        setFinished(true);
        setEndAt(null);
        // iOS no vibra desde la web; el aviso en pantalla queda.
        navigator.vibrate?.([200, 100, 200]);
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
  const minutes = Math.floor(remainingSeconds / 60);
  const seconds = remainingSeconds % 60;
  const display = `${minutes}:${String(seconds).padStart(2, '0')}`;
  const progress =
    endAt != null || paused
      ? Math.max(0, Math.min(1, remainingSeconds / durationSeconds))
      : 0;
  const active = endAt != null || paused || finished;

  function adjust(secondsDelta: number) {
    setDurationSeconds((d) => Math.max(15, d + secondsDelta));
    if (finished) {
      if (secondsDelta > 0) start(secondsDelta * 1000);
    } else if (paused) {
      setRemainingMs((ms) => Math.max(1000, (ms ?? 0) + secondsDelta * 1000));
    } else {
      setEndAt((prev) => (prev == null ? null : prev + secondsDelta * 1000));
      setRemainingMs(null);
    }
  }

  function start(ms: number) {
    setEndAt(Date.now() + ms);
    setRemainingMs(null);
    setPaused(false);
    setFinished(false);
  }

  function pickDuration(secondsValue: number) {
    setDurationSeconds(secondsValue);
    start(secondsValue * 1000);
    setPanel(false);
  }

  function dismiss() {
    setEndAt(null);
    setRemainingMs(null);
    setPaused(false);
    setFinished(false);
    setPanel(false);
  }

  const durations = (
    <div
      className="grid grid-cols-5 gap-1"
      role="group"
      aria-label="Duración rápida"
    >
      {QUICK_DURATIONS.map((q) => (
        <button
          key={q.seconds}
          type="button"
          onClick={() => pickDuration(q.seconds)}
          aria-pressed={durationSeconds === q.seconds}
          className={`h-12 rounded-md text-sm font-semibold ${
            durationSeconds === q.seconds
              ? 'bg-accent text-on-accent'
              : 'bg-surface-muted text-text'
          }`}
        >
          {q.label}
        </button>
      ))}
    </div>
  );

  const small =
    'h-12 shrink-0 rounded-md bg-surface-muted px-2 text-sm font-semibold text-text';

  if (!active) {
    return (
      <section
        aria-label="Avance del entreno"
        className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-2"
      >
        <div className="flex items-center gap-1">
          <div className="flex h-12 min-w-0 flex-1 flex-col justify-center pl-2">
            <span className="text-2xl leading-7 text-text">{clock}</span>
            <span className="truncate text-xs font-medium text-muted">{status}</span>
          </div>
          <button
            type="button"
            onClick={() => pickDuration(manualSeconds || durationSeconds)}
            className={`${small} flex items-center gap-2 px-3`}
          >
            <Timer aria-hidden="true" size={18} />
            Descanso
          </button>
        </div>
        <div aria-hidden="true" className="h-1.5 rounded-full bg-surface-muted">
          <div
            className="h-full rounded-full bg-accent"
            style={{ width: `${Math.min(1, done) * 100}%` }}
          />
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Temporizador de descanso"
      className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-10 flex flex-col gap-2 rounded-lg border border-border bg-surface p-2 shadow-lg"
    >
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => setPanel((v) => !v)}
          aria-expanded={panel}
          aria-label={`Opciones de descanso, ${finished ? 'terminado' : `quedan ${display}`}`}
          className="flex h-12 min-w-0 flex-1 flex-col items-start justify-center pl-2 text-left"
        >
          <span role="timer" className="numeric text-2xl leading-7 text-text">
            {finished ? '0:00' : display}
          </span>
          <span
            aria-live="polite"
            className="max-w-full truncate text-xs font-medium text-muted"
          >
            {finished
              ? '¡Descanso terminado!'
              : paused
                ? 'En pausa'
                : 'Descansando'}
          </span>
        </button>
        {!finished && (
          <button
            type="button"
            onClick={() => adjust(-15)}
            aria-label="Quitar 15 segundos"
            className={small}
          >
            −15 s
          </button>
        )}
        <button
          type="button"
          onClick={() => adjust(15)}
          aria-label="Añadir 15 segundos"
          className={small}
        >
          +15 s
        </button>
        <button type="button" onClick={dismiss} className={small}>
          {finished ? 'Cerrar' : 'Saltar'}
        </button>
      </div>
      <div aria-hidden="true" className="h-1.5 rounded-full bg-surface-muted">
        <div
          className={`h-full rounded-full ${finished ? 'bg-success' : 'bg-accent'}`}
          style={{ width: finished ? '100%' : `${progress * 100}%` }}
        />
      </div>
      {panel && (
        <>
          {durations}
          {!finished && (
            <button
              type="button"
              onClick={() => {
                if (paused) {
                  start(remainingMs ?? 0);
                } else {
                  setRemainingMs(Math.max(0, (endAt ?? Date.now()) - Date.now()));
                  setPaused(true);
                }
              }}
              className={small}
            >
              {paused ? 'Reanudar' : 'Pausa'}
            </button>
          )}
        </>
      )}
    </section>
  );
}
