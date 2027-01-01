'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, History } from 'lucide-react';
import { isOnline } from '../../lib/offline/signal';
import { count, num } from '../../lib/format';
import { limitText } from '../../lib/limits/kinds';
import { datePart, daysBetween } from '../../lib/stats/calendar';
import { renewal } from '../ai/useAi';
import { useToday } from '../useToday';
import { FIELD, GROUP, ICON, ROW } from './styles';

type GroupId = 'entrenos' | 'rutinas' | 'comida' | 'cuerpo';

const NAMES: Record<GroupId, string> = {
  entrenos: 'Entrenos y análisis',
  rutinas: 'Rutinas, programas y metas',
  comida: 'Comida, plan y precios',
  cuerpo: 'Peso, medidas, sueño y agua',
};
const IDS = Object.keys(NAMES) as GroupId[];

/** El valor del selector que no es una fecha. */
const FILE = 'archivo';
/** Más que esto no cabe en una petición. */
const MAX_BYTES = 4 * 1024 * 1024;

const NO_SIGNAL = 'No hay señal. Inténtalo cuando vuelva.';
const HALFWAY = 'Se quedó a medias. Vuelve a intentarlo: no se duplica nada.';
const OFF = 'El respaldo todavía no está activado.';
const BUTTON = 'min-h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent disabled:opacity-50';

/** Lo que se compara y, después, se recupera: exactamente lo mismo. */
interface Payload {
  body: string | Blob;
  type: 'application/json' | 'application/gzip';
}

interface Found {
  payload: Payload;
  missing: Array<{ id: GroupId; missing: number }>;
  /** Lo que la copia trae y ya no tiene de dónde colgarse. */
  lost: number;
}

/** «hoy», «ayer» o «28 de diciembre»; con el año si no es el de hoy. */
function dayWords(day: string, today: string): string {
  const ago = today ? daysBetween(day, today) : null;
  if (ago === 0) return 'hoy';
  if (ago === 1) return 'ayer';
  const year = today && day.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' as const } : {};
  return datePart(day, { day: 'numeric', month: 'long', ...year });
}

/** El mensaje de una respuesta que no salió bien; `other` si no es un caso conocido. */
function problem(status: number, other: string): string {
  if (status === 401) return 'Tu sesión caducó. Vuelve a entrar.';
  if (status === 404) return 'Esa copia ya no está.';
  if (status === 429) return limitText(renewal());
  if (status === 400) return 'No pude leer ese archivo.';
  return other;
}

const isOff = async (res: Response): Promise<boolean> =>
  res.status === 503 && ((await res.json().catch(() => null)) as { error?: string } | null)?.error === 'backup_off';

/** El archivo no se lee aquí: solo se comprime para que quepa. */
async function zip(file: File): Promise<Blob> {
  return new Response(file.stream().pipeThrough(new CompressionStream('gzip'))).blob();
}

/** Respaldo, en Ajustes: cuándo fue la última copia y recuperar lo que falte. */
export default function BackupSection() {
  const today = useToday();
  /** null mientras se pregunta. */
  const [days, setDays] = useState<string[] | null>(null);
  const [off, setOff] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [choice, setChoice] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<'compare' | 'restore' | null>(null);
  const [found, setFound] = useState<Found | null>(null);
  const [unchecked, setUnchecked] = useState<GroupId[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  /** Sube al cambiar de copia o de archivo: lo que conteste la elección vieja ya no cuenta. */
  const turn = useRef(0);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await fetch('/api/backup');
      if (await isOff(res)) {
        setOff(true);
        return;
      }
      const body = res.ok ? ((await res.json()) as { days?: unknown }) : null;
      if (!Array.isArray(body?.days)) {
        setLoadError(problem(res.status === 401 ? 401 : 500, 'No se pudo revisar tus copias.'));
        return;
      }
      setDays(body.days as string[]);
    } catch {
      setLoadError(isOnline() ? 'No se pudo revisar tus copias.' : NO_SIGNAL);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const picked = choice ?? days?.[0] ?? FILE;
  const last = days?.[0];
  const old = !!last && !!today && daysBetween(last, today) > 7;

  function forget() {
    turn.current += 1;
    setBusy(null);
    setFound(null);
    setUnchecked([]);
    setError(null);
    setDone(null);
  }

  async function compare() {
    const mine = turn.current;
    const stale = () => turn.current !== mine;
    setFound(null);
    setUnchecked([]);
    setError(null);
    setDone(null);
    if (!isOnline()) return setError(NO_SIGNAL);
    setBusy('compare');
    try {
      let payload: Payload;
      if (picked === FILE) {
        let body: Blob;
        try {
          body = await zip(file!);
        } catch {
          if (!stale()) setError('No pude preparar ese archivo en este teléfono.');
          return;
        }
        if (stale()) return;
        if (body.size > MAX_BYTES) return setError('Ese archivo es demasiado grande: pasa de 4 MB ya comprimido.');
        payload = { body, type: 'application/gzip' };
      } else {
        payload = { body: JSON.stringify({ day: picked }), type: 'application/json' };
      }
      const res = await fetch('/api/backup/compare', {
        method: 'POST',
        headers: { 'Content-Type': payload.type },
        body: payload.body,
      });
      if (stale()) return;
      if (await isOff(res)) return setOff(true);
      const answer = res.ok ? ((await res.json()) as { groups?: Found['missing']; lost?: unknown }) : null;
      if (stale()) return;
      if (!Array.isArray(answer?.groups)) {
        return setError(problem(res.ok ? 500 : res.status, 'No se pudo revisar. Inténtalo otra vez.'));
      }
      const groups = answer.groups;
      // En el orden de la pantalla, y sin lo que está completo.
      const missing = IDS.flatMap((id) => groups.filter((g) => g.id === id && g.missing > 0));
      setFound({ payload, missing, lost: Number(answer.lost) || 0 });
    } catch {
      if (!stale()) setError(isOnline() ? 'No se pudo revisar. Inténtalo otra vez.' : NO_SIGNAL);
    } finally {
      if (!stale()) setBusy(null);
    }
  }

  const chosen = found?.missing.filter((g) => !unchecked.includes(g.id)) ?? [];
  const total = chosen.reduce((sum, g) => sum + g.missing, 0);

  // Mientras recupera no se puede cambiar de copia: aquí no hay respuesta vieja que ignorar.
  async function restore() {
    if (!found || total === 0) return;
    setError(null);
    setBusy('restore');
    try {
      const res = await fetch(`/api/backup/restore?groups=${chosen.map((g) => g.id).join(',')}`, {
        method: 'POST',
        headers: { 'Content-Type': found.payload.type },
        body: found.payload.body,
      });
      if (await isOff(res)) return setOff(true);
      const answer = res.ok ? ((await res.json()) as { restored?: unknown }) : null;
      // Aquí un 400 no es del archivo, que ya se leyó al comparar: pudo quedar algo escrito.
      if (typeof answer?.restored !== 'number') {
        return setError(res.status === 400 ? HALFWAY : problem(res.status, HALFWAY));
      }
      const n = answer.restored;
      setFound(null);
      setDone(`Listo: ${n === 1 ? 'se recuperó' : 'se recuperaron'} ${count(n, 'registro', 'registros')}.`);
    } catch {
      setError(HALFWAY);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-label="Respaldo" className={GROUP}>
      <h2 className="py-3 text-lg font-bold text-text">Respaldo</h2>
      {off ? (
        <p role="status" className="py-3 text-base text-text">
          {OFF}
        </p>
      ) : (
        <>
          <div className="flex flex-col gap-1 py-3">
            {loadError ? (
              <div className="flex flex-col items-start gap-2">
                <p role="alert" className="text-base text-danger">
                  {loadError}
                </p>
                <button
                  type="button"
                  onClick={() => void load()}
                  className="min-h-12 rounded-md bg-surface-muted px-5 text-sm font-semibold text-text"
                >
                  Reintentar
                </button>
              </div>
            ) : days === null ? (
              <div role="status">
                <span className="sr-only">Buscando tus copias…</span>
                <div className="h-6 animate-pulse rounded-md bg-surface-muted" />
              </div>
            ) : last ? (
              <p className={`text-base ${old ? 'text-warning' : 'text-text'}`}>
                Última copia: {['hoy', 'ayer'].includes(dayWords(last, today)) ? '' : 'el '}
                {dayWords(last, today)}
                {old && '. Hace más de una semana.'}
              </p>
            ) : (
              <p className="text-base text-text">
                Todavía no hay copia. Se hace sola la próxima vez que abras la app con señal.
              </p>
            )}
            <p className="text-sm text-muted">
              Se hace sola al abrir la app, una al día: lo que registres después entra en la de mañana. Se guarda
              aparte, sin fotos ni videos.
            </p>
          </div>
          <details className="group">
            <summary className={ROW}>
              <History aria-hidden="true" className={ICON} />
              <span className="min-w-0 flex-1 text-base text-text">Recuperar datos</span>
              <ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0 text-muted group-open:rotate-180" />
            </summary>
            <div className="flex flex-col gap-3 pb-4">
              {!!days?.length && (
                <label className="flex flex-col gap-1 text-sm font-medium text-text">
                  De dónde recuperar
                  <select
                    value={picked}
                    disabled={busy === 'restore'}
                    onChange={(e) => {
                      forget();
                      setChoice(e.target.value);
                      setFile(null);
                    }}
                    className={`${FIELD} w-full min-w-0`}
                  >
                    {days.map((day) => (
                      <option key={day} value={day}>
                        Copia de {dayWords(day, today)}
                      </option>
                    ))}
                    <option value={FILE}>Usar un archivo exportado</option>
                  </select>
                </label>
              )}
              {picked === FILE && (
                <label className="flex flex-col gap-1 text-sm font-medium text-text">
                  Archivo exportado (.json)
                  <input
                    type="file"
                    accept=".json,application/json"
                    disabled={busy === 'restore'}
                    onChange={(e) => {
                      forget();
                      setFile(e.target.files?.[0] ?? null);
                    }}
                    className="min-h-12 w-full min-w-0 rounded-md border border-border-input bg-surface px-3 py-2 text-base text-text"
                  />
                </label>
              )}
              <button
                type="button"
                disabled={busy !== null || (picked === FILE && !file)}
                onClick={() => void compare()}
                className={BUTTON}
              >
                {busy === 'compare' ? 'Revisando…' : 'Ver qué falta'}
              </button>

              {found && found.missing.length === 0 && (
                <p role="status" className="text-sm text-success">
                  {found.lost > 0
                    ? 'No queda nada por recuperar.'
                    : 'No falta nada: todo lo de esa copia sigue en tu cuenta.'}
                </p>
              )}
              {found && found.lost > 0 && (
                <p role="status" className="text-sm text-warning">
                  {count(found.lost, 'registro', 'registros')} de esta copia no se{' '}
                  {found.lost === 1 ? 'puede' : 'pueden'} recuperar porque su ejercicio, alimento o entreno ya no
                  existe.
                </p>
              )}
              {found && found.missing.length > 0 && (
                <>
                  <fieldset disabled={busy === 'restore'} className="flex min-w-0 flex-col">
                    <legend className="text-sm font-semibold text-text">Esto falta en tu cuenta</legend>
                    {found.missing.map((g) => (
                      <label key={g.id} className="flex min-h-12 items-center gap-2 text-sm text-text">
                        <input
                          type="checkbox"
                          checked={!unchecked.includes(g.id)}
                          onChange={(e) =>
                            setUnchecked((now) => (e.target.checked ? now.filter((id) => id !== g.id) : [...now, g.id]))
                          }
                          className="h-5 w-5 shrink-0"
                        />
                        <span className="min-w-0 flex-1">{NAMES[g.id]}</span>
                        <span className="numeric shrink-0">{num(g.missing)}</span>
                      </label>
                    ))}
                  </fieldset>
                  <p className="text-sm text-muted">
                    También sale lo que borraste a propósito. Solo se agrega lo que falta: lo que ya tienes no
                    cambia.
                  </p>
                  <button
                    type="button"
                    disabled={busy !== null || total === 0}
                    onClick={() => void restore()}
                    className={BUTTON}
                  >
                    {busy === 'restore' ? 'Recuperando…' : `Recuperar ${count(total, 'registro', 'registros')}`}
                  </button>
                </>
              )}
              {error && (
                <p role="alert" className="text-sm text-danger">
                  {error}
                </p>
              )}
              {done && (
                <p role="status" className="text-sm text-success">
                  {done}
                </p>
              )}
            </div>
          </details>
        </>
      )}
    </section>
  );
}
