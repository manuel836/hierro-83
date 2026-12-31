'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AI_HELPS, AI_LIMITS, AI_NOTICE, type AiHelp } from '../../lib/ai/store';

export interface AiStatus {
  available: boolean;
  allowed: boolean;
  /** Dijo que tiene menos de 18 años. */
  minor?: boolean;
}

/**
 * `checking`: preguntando si hay permiso. `consent`: falta aceptar. `off`: la app
 * no tiene la ayuda activada. `minor`: tiene menos de 18. `expired`: la sesión
 * caducó. `failed`: no se pudo saber. `ready`: lista.
 */
export type AiState = 'checking' | 'consent' | 'off' | 'minor' | 'expired' | 'failed' | 'ready';

export interface Ai {
  state: AiState;
  sending: boolean;
  /** Qué pasó, en palabras; vacío si todo va bien. */
  problem: string;
  /** Usos que quedan hoy; null hasta la primera respuesta. */
  left: number | null;
  /** Vuelve a preguntar si hay permiso. */
  check: () => Promise<void>;
  allow: () => Promise<void>;
  /**
   * Manda la consulta. Null si falló o se canceló: el porqué queda en `problem`.
   * `onPartial` recibe lo que lleva escrito, cuando la respuesta llega por partes.
   */
  ask: <T>(body: object, onPartial?: (text: string) => void) => Promise<T | null>;
  cancel: () => void;
}

/** El servidor corta a los 60 s; las fotos, además, tardan en subir. */
const WAIT_MS: Record<AiHelp, number> = {
  food: 65_000,
  case: 65_000,
  ask: 65_000,
  plate: 80_000,
  label: 80_000,
  ticket: 110_000,
  disc: 65_000,
  set: 80_000,
  explain: 65_000,
  prices: 65_000,
};
const OFFLINE = 'Sin conexión. Esta ayuda necesita internet.';

/** Lo que ya se sabe del permiso; dura lo que la página y vale para todas las ayudas a la vista. */
let known: AiStatus | null = null;
const watchers = new Set<(status: AiStatus) => void>();
function learn(status: AiStatus) {
  known = status;
  for (const tell of watchers) tell(status);
}
export const forgetAiStatus = () => {
  known = null;
};

/** Dos ayudas en la misma pantalla preguntan una sola vez. */
let asking: Promise<AiStatus | 'expired'> | null = null;
const askStatus = () =>
  (asking ??= fetch('/api/ai')
    .then(async (res) => {
      if (res.status === 401) return 'expired' as const;
      if (!res.ok) throw new Error('status_failed');
      return (await res.json()) as AiStatus;
    })
    .finally(() => {
      asking = null;
    }));

/** Los usos de cada quien se renuevan a medianoche UTC: aquí, en su hora y con su punto final. */
export const renewal = () =>
  new Date(Math.ceil(Date.now() / 86_400_000) * 86_400_000)
    .toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' })
    .replace(/\.?$/, '.');

const USES: Record<AiHelp, string> = {
  food: 'comidas y etiquetas',
  plate: 'comidas y etiquetas',
  label: 'comidas y etiquetas',
  ticket: 'búsquedas y fotos de precios',
  prices: 'búsquedas y fotos de precios',
  case: 'veces',
  ask: 'dudas',
  disc: 'dudas y revisiones',
  set: 'dudas y revisiones',
  explain: 'dudas y revisiones',
};

interface Step {
  partial?: string;
  error?: string;
  left?: number;
}

/** Junta una respuesta que llega en renglones JSON; el último trae los usos que quedan. */
async function gather(res: Response, onPartial?: (text: string) => void): Promise<Step> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let all: Step = {};
  let pending = '';
  for (;;) {
    const { value, done } = await reader.read();
    const lines = (pending + decoder.decode(value, { stream: !done })).split('\n');
    pending = lines.pop() ?? '';
    for (const line of lines) {
      const step = JSON.parse(line) as Step;
      if (step.partial) onPartial?.(step.partial);
      all = { ...all, ...step };
    }
    // Sin el renglón final se cortó a la mitad.
    if (done) return all.left === undefined && !all.error ? { error: 'ai_busy' } : all;
  }
}

function stateOf({ available, allowed, minor }: AiStatus): AiState {
  if (!available) return 'off';
  if (minor) return 'minor';
  return allowed ? 'ready' : 'consent';
}

function explain(code: string | undefined, task: AiHelp): string {
  if (code === 'ai_limit') {
    return `Ya usaste tus ${AI_LIMITS[AI_HELPS[task]]} ${USES[task]} de hoy. Se renuevan a las ${renewal()}`;
  }
  if (code === 'ai_quota') {
    // Cloudflare dice que a medianoche UTC, y no fue así: seguía agotado 18 horas después.
    return 'Se acabó el cupo de la IA. Se libera en menos de un día.';
  }
  if (code === 'ai_busy') return 'Está tardando más de lo normal. Inténtalo otra vez.';
  if (code === 'ai_off') return 'Esta ayuda todavía no está activada.';
  if (code === 'unauthorized') return 'Tu sesión caducó. Vuelve a entrar.';
  if (task === 'disc' || task === 'prices') return 'No pude buscarlo. Inténtalo otra vez.';
  if (task === 'set') return 'No pude revisarla. Inténtalo otra vez.';
  if (task === 'explain') return 'No pude resumirlo. Inténtalo otra vez.';
  return task === 'ask' ? 'No pude contestar. Inténtalo otra vez.' : 'No pude leerlo. Inténtalo otra vez.';
}

/** Permiso, envío y errores de una ayuda con IA. */
export function useAi(task: AiHelp): Ai {
  const [state, setState] = useState<AiState>(known ? stateOf(known) : 'checking');
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState('');
  const [left, setLeft] = useState<number | null>(null);
  const running = useRef<AbortController | null>(null);
  /** Ya no está a la vista: lo que se quedó abriendo no debe mandarse. */
  const gone = useRef(false);

  const check = useCallback(async () => {
    setState('checking');
    setProblem('');
    try {
      const status = await askStatus();
      if (status === 'expired') setState('expired');
      else learn(status);
    } catch {
      setState('failed');
    }
  }, []);

  useEffect(() => {
    gone.current = false;
    const tell = (status: AiStatus) => setState(stateOf(status));
    watchers.add(tell);
    if (known) tell(known);
    else void check();
    return () => {
      gone.current = true;
      watchers.delete(tell);
      running.current?.abort();
    };
  }, [check]);

  const allow = useCallback(async () => {
    setProblem('');
    setSending(true);
    try {
      const res = await fetch('/api/ai', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ allowed: true, notice: AI_NOTICE }),
      });
      if (res.status === 401) {
        setState('expired');
        return;
      }
      if (!res.ok) throw new Error('allow_failed');
      learn((await res.json()) as AiStatus);
    } catch {
      setProblem(navigator.onLine ? 'No se pudo activar. Inténtalo otra vez.' : OFFLINE);
    } finally {
      setSending(false);
    }
  }, []);

  const ask = useCallback(
    async <T,>(body: object, onPartial?: (text: string) => void): Promise<T | null> => {
      if (gone.current) return null;
      running.current?.abort();
      const control = new AbortController();
      running.current = control;
      let late = false;
      const timer = setTimeout(() => {
        late = true;
        control.abort();
      }, WAIT_MS[task]);
      setProblem('');
      setSending(true);
      try {
        const res = await fetch(`/api/ai/${task}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: control.signal,
        });
        const byParts = res.headers.get('Content-Type')?.includes('ndjson');
        const answer = byParts
          ? await gather(res, onPartial)
          : ((await res.json().catch(() => ({}))) as Step);
        if (!res.ok || answer.error) {
          if (answer.error === 'ai_not_allowed' || answer.error === 'ai_minor') {
            learn({ available: true, allowed: false, minor: answer.error === 'ai_minor' });
          }
          else setProblem(explain(answer.error, task));
          if (answer.error === 'ai_limit') setLeft(0);
          return null;
        }
        setLeft(answer.left ?? null);
        return answer as T;
      } catch {
        // La canceló la persona: no hay nada que avisar.
        if (control.signal.aborted && !late) return null;
        setProblem(navigator.onLine ? explain('ai_busy', task) : OFFLINE);
        return null;
      } finally {
        clearTimeout(timer);
        if (running.current === control) {
          running.current = null;
          setSending(false);
        }
      }
    },
    [task],
  );

  const cancel = useCallback(() => {
    running.current?.abort();
    running.current = null;
    setSending(false);
  }, []);

  return { state, sending, problem, left, check, allow, ask, cancel };
}
