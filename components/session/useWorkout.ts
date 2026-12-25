'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { SessionDetail } from '../../lib/sessions/store';
import {
  getWorkbook,
  pendingCount,
  type Edit,
  type Outcome,
  type WorkbookState,
} from '../../lib/sessions/workbook';

const subscribe = (listener: () => void) => getWorkbook().subscribe(listener);
const NONE: ReadonlySet<string> = new Set();

/**
 * Un entreno para la pantalla: lo que hay en el teléfono, al instante, y lo del servidor en cuanto
 * contesta. `state`: null mientras se sube o se pregunta.
 */
export function useWorkout(id: string | null | undefined) {
  const local = useSyncExternalStore(
    subscribe,
    () => (id ? getWorkbook().get(id) : null),
    () => null,
  );
  const [remote, setRemote] = useState<SessionDetail | null>(null);
  const [answered, setState] = useState<WorkbookState | null>(null);
  const [asked, setAsked] = useState(false);
  // Ya terminado y subido sale del teléfono, pero sigue en pantalla.
  const last = useRef<SessionDetail | null>(null);
  if (local) last.current = local.session;
  const session = local?.session ?? remote ?? last.current;

  // Con varias peticiones en camino, solo cuenta la última.
  const turn = useRef(0);
  const follow = useCallback(async (work: Promise<Outcome>): Promise<Outcome> => {
    const mine = ++turn.current;
    setState(null);
    const outcome = await work;
    if (mine === turn.current) {
      if (outcome.session) setRemote(outcome.session);
      setState(outcome.state);
      setAsked(true);
    }
    return outcome;
  }, []);

  /** Sube lo pendiente y trae lo del servidor. */
  const reload = useCallback(
    () => (id ? follow(getWorkbook().load(id)) : Promise.resolve(null)),
    [id, follow],
  );
  useEffect(() => {
    void reload();
    const onOnline = () => void reload();
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [reload]);

  /** Se ve al instante; se sube solo. */
  const edit = useCallback(
    (change: Edit): Promise<Outcome> => {
      if (!session) return Promise.resolve({ state: 'waiting', session: null });
      setRemote(null);
      return follow(getWorkbook().edit(session, change));
    },
    [session, follow],
  );

  // Pudo subirlo otro intento, sin que esta pantalla lo pidiera.
  const uploaded = session !== null && (!local || pendingCount(local) === 0);
  const state = uploaded && answered && answered !== 'signed-out' ? 'saved' : answered;

  // Mientras se sube no se dice que falta: con señal tarda menos de un segundo.
  const waiting =
    local && state !== null && state !== 'saved' ? new Set(Object.keys(local.changed)) : NONE;
  return { session, state, waiting, loading: !session && !asked && id !== null, edit, reload };
}
