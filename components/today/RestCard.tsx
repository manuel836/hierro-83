'use client';

import { ChevronRight, Minus, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { num } from '../../lib/format';
import { drinkFirst, hoursText, lastNight, roughNight, usualHours, waterToday, type Night, type Rest } from '../../lib/wellbeing/rest';
import { useToday } from '../useToday';
import { NOT_SAVED, PLAIN, SOFT, useDayWater, useRest, WaterButtons } from './DayWater';

const CARD = 'rounded-lg border border-border bg-surface p-4';
const BUTTON =
  'flex min-h-12 items-center justify-center rounded-md px-3 text-sm font-semibold disabled:opacity-50';
const STEP = 'flex h-12 w-14 shrink-0 items-center justify-center rounded-md bg-surface-muted text-text disabled:opacity-50';
const MOST_HOURS = 14;

/** La copia del teléfono dice si hoy ya anotó: así el esqueleto aparta el alto que toca. */
function answeredBefore(today: string): boolean {
  try {
    const { rest } = JSON.parse(localStorage.getItem('h83-copia:/api/rest') ?? 'null') as { rest: Rest };
    return lastNight(rest.nights, today) !== null;
  } catch {
    return false;
  }
}

interface RestCardProps {
  /** Hoy le falta entrenar. */
  trains: boolean;
  /** Hoy es día de entreno, aunque ya haya terminado; null: no se sabe. */
  trainsToday: boolean | null;
}

/** En Hoy: cuánto durmió y cuánta agua lleva. */
export default function RestCard({ trains, trainsToday }: RestCardProps) {
  const today = useToday();
  const { status, body, copy, load, retry } = useRest();
  const rest = body?.rest;

  if (status === 'signed-out') return null;
  if (status === 'loading' || !today) {
    return (
      <div role="status">
        <span className="sr-only">Cargando tu sueño y tu agua…</span>
        <div className={`animate-pulse rounded-lg bg-surface-muted ${today && answeredBefore(today) ? 'h-64' : 'h-[22rem]'}`} />
      </div>
    );
  }
  if (!rest) {
    return (
      <div className={`${CARD} flex items-center justify-between gap-3`}>
        <p className="text-sm text-muted">No se pudo cargar tu sueño y tu agua.</p>
        <button type="button" onClick={() => void retry()} className={`${PLAIN} shrink-0`}>
          Reintentar
        </button>
      </div>
    );
  }
  return (
    <section aria-label="Sueño y agua" className={`${CARD} flex flex-col gap-4`}>
      <Sleep nights={rest.nights} today={today} reload={load} />
      <Drink water={rest.water} copy={copy} today={today} trains={trains} trainsToday={trainsToday} reload={load} />
    </section>
  );
}

function Sleep({ nights: served, today, reload }: { nights: Night[]; today: string; reload: () => Promise<void> }) {
  /** Lo que el servidor ya confirmó: la lectura que sigue puede tardar. null: borrado. */
  const [saved, setSaved] = useState<{ date: string; hours: number | null } | null>(null);
  const [draft, setDraft] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<'' | 'save' | 'delete'>('');
  const [failed, setFailed] = useState(false);

  const nights =
    saved?.date === today
      ? [
          ...served.filter(({ logDate }) => logDate !== today),
          ...(saved.hours === null ? [] : [{ logDate: today, sleepHours: saved.hours }]),
        ]
      : served;
  const slept = lastNight(nights, today);
  const rough = roughNight(nights, today);
  const usual = usualHours(nights, today);
  const hours = draft ?? slept ?? (usual === null ? 7 : Math.round(usual * 2) / 2);
  const step = (by: number) => setDraft(Math.min(MOST_HOURS, Math.max(0, hours + by)));

  async function send(value: number | null) {
    setFailed(false);
    setBusy(value === null ? 'delete' : 'save');
    try {
      const response = await fetch(value === null ? `/api/sleep?date=${today}` : '/api/sleep', {
        method: value === null ? 'DELETE' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: value === null ? undefined : JSON.stringify({ logDate: today, sleepHours: value }),
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) throw new Error(`http_${response.status}`);
      setSaved({ date: today, hours: value });
      setDraft(null);
      setEditing(false);
      // Para que la copia del teléfono diga lo de ahora.
      void reload();
    } catch {
      setFailed(true);
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {slept !== null && !editing ? (
        <div className="flex items-center justify-between gap-3">
          <h2 className="min-w-0 text-base font-bold text-text">Dormiste {hoursText(slept)}</h2>
          <button type="button" onClick={() => setEditing(true)} className={`${PLAIN} shrink-0`}>
            Corregir
          </button>
        </div>
      ) : (
        <>
          <h2 className="text-base font-bold text-text">¿Cuánto dormiste?</h2>
          <div role="group" aria-label="Horas dormidas" className="flex items-center justify-between gap-2">
            <button type="button" aria-label="Media hora menos" disabled={hours <= 0} onClick={() => step(-0.5)} className={STEP}>
              <Minus aria-hidden="true" className="h-6 w-6" />
            </button>
            <output className="numeric min-w-0 text-center text-2xl text-text">{hoursText(hours)}</output>
            <button type="button" aria-label="Media hora más" disabled={hours >= MOST_HOURS} onClick={() => step(0.5)} className={STEP}>
              <Plus aria-hidden="true" className="h-6 w-6" />
            </button>
          </div>
          <div className="flex gap-2">
            {slept !== null && (
              <button
                type="button"
                disabled={busy !== ''}
                onClick={() => {
                  if (window.confirm('¿Borrar lo que dormiste hoy?')) void send(null);
                }}
                className={`${BUTTON} flex-1 text-danger`}
              >
                {busy === 'delete' ? 'Borrando…' : 'Borrar'}
              </button>
            )}
            <button type="button" disabled={busy !== ''} onClick={() => void send(hours)} className={`${SOFT} flex-1`}>
              {busy === 'save' ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </>
      )}
      {failed && (
        <p role="alert" className="text-sm text-danger">
          {NOT_SAVED}
        </p>
      )}
      {rough !== null && (
        <p role="status" className="text-sm text-text">
          Mala noche: hoy no te sugiero subir de peso, y si el de tu programa se siente pesado, baja un poco. También es normal tener más hambre.
        </p>
      )}
    </div>
  );
}

interface DrinkProps {
  water: Rest['water'];
  /** Lo que se ve es de antes. */
  copy: boolean;
  today: string;
  trains: boolean;
  trainsToday: boolean | null;
  reload: () => Promise<void>;
}

/** Lo que no puede esperar a que abra su página: le falta contestar, o su médico ya dijo cuánto. */
function noteOf(source: Rest['water']['source'], goalMl: number | null): string | null {
  if (source === 'check') return 'Para darte una meta, primero contesta una pregunta de salud.';
  if (goalMl === null) return 'Sin meta: sigue lo que te dijo tu médico.';
  return source === 'doctor' ? 'Es la cantidad que te dio tu médico. Cuenta todo lo que bebes.' : null;
}

function Drink({ water, copy, today, trains, trainsToday, reload }: DrinkProps) {
  const day = useDayWater(water, copy, today, reload);
  const { ml, locked } = day;
  // Las copias viejas del teléfono no traen lo nuevo.
  const { trainingMl = 0, source, stale } = water;
  const goalMl = waterToday(water, trainsToday === true);
  const liters = goalMl === null ? `${num(ml / 1000)} L` : `${num(ml / 1000)} de ${num(goalMl / 1000)} L`;
  const extra = goalMl !== null && trainingMl > 0 ? num(trainingMl / 1000) : null;
  const note = noteOf(source, goalMl);

  return (
    <div className="flex flex-col gap-3 border-t border-border pt-2">
      {/* Quitar lo que se sumó de más, su meta y las notas están en su página. */}
      <Link href="/hoy/agua" className="-mb-2 flex min-h-12 items-center gap-2">
        <h2 className="min-w-0 flex-1 text-base font-bold text-text">Agua</h2>
        <span className="numeric text-base text-text">{liters}</span>
        <span className="sr-only">Corregir y ver mi meta</span>
        <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted" />
      </Link>
      {goalMl !== null && (
        <div
          role="progressbar"
          aria-label="Agua de hoy"
          aria-valuemin={0}
          aria-valuemax={goalMl}
          aria-valuenow={Math.min(ml, goalMl)}
          aria-valuetext={liters}
          className="h-2 overflow-hidden rounded-full bg-surface-muted"
        >
          <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, (ml / goalMl) * 100)}%` }} />
        </div>
      )}
      {extra && trainsToday !== false && (
        <p className="text-xs text-muted">
          {trainsToday ? `Hoy entrenas: +${extra} L.` : `Si entrenas hoy, suma ${extra} L.`}
        </p>
      )}
      <WaterButtons day={day} />
      {trains && !locked && source !== 'doctor' && drinkFirst({ ...water, goalMl }, ml) && (
        <div role="status" className="flex flex-col gap-1">
          <p className="text-sm font-semibold text-text">
            Llevas poca agua. Si hoy entrenas, toma medio litro una o dos horas antes.
          </p>
          {/* Nunca un consejo de beber más sin esto: quien tiene un límite quizá no lo ha dicho. */}
          <p className="text-xs text-muted">Si tu médico te limitó los líquidos, sigue su indicación.</p>
        </div>
      )}
      {note && <p className="text-xs text-muted">{note}</p>}
      {(stale || source === 'check') && (
        <Link href="/hoy/agua" className="flex min-h-11 items-center self-start text-sm font-semibold text-accent">
          {stale ? '¿Cambió el clima? Revisar mi meta' : 'Poner mi meta'}
        </Link>
      )}
    </div>
  );
}
