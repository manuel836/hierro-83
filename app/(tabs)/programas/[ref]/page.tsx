'use client';

import { Archive, ChevronDown, CircleCheck } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import BackButton from '../../../../components/BackButton';
import ActionMenu from '../../../../components/ActionMenu';
import ProgramDay from '../../../../components/ProgramDay';
import ReviewBanner from '../../../../components/weekly/ReviewBanner';
import {
  findProgram,
  LIFT_LABELS,
  toTrainingMax,
  type ProgramDefinition,
} from '../../../../lib/programs/catalog';
import { sessionHref } from '../../../../lib/sessions/link';
import { startWorkout } from '../../../../lib/sessions/start';
import { WEEKDAY_LABELS } from '../../../../lib/planner/focus';
import { todayLocal } from '../../../../lib/programs/format';
import type { MaxProposal } from '../../../../lib/programs/progression';
import type {
  ProgramDayView,
  ProgramInfo,
} from '../../../../lib/programs/store';
import type { MainLift } from '../../../../lib/programs/types';
import type { WeekBrief } from '../../../../lib/weekly/types';

interface ProgramView {
  program: ProgramInfo;
  days: ProgramDayView[];
  nextDayId?: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Lo que se espera por el aviso de la revisión. */
const EXTRA_MS = 4_000;
const PRIMARY =
  'h-14 rounded-md bg-accent px-5 text-base font-semibold text-on-accent disabled:opacity-50';
const SECONDARY = 'h-12 rounded-md bg-surface-muted px-5 text-sm font-semibold text-text';
const CARD = 'rounded-lg border border-border bg-surface p-4';
const FIELD =
  'h-12 w-full rounded-md border border-border-input bg-surface px-3 text-base text-text';

/** /programas/[slug] para empezar uno; /programas/[id] para seguirlo. */
export default function ProgramaPage() {
  const { ref } = useParams<{ ref: string }>();
  const definition = findProgram(ref);
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <BackButton href="/programas" label="Volver a Programas" />
      {UUID.test(ref) ? (
        <CurrentProgram id={ref} />
      ) : definition ? (
        <StartProgram definition={definition} />
      ) : (
        <p className="text-base text-text">Ese programa no existe.</p>
      )}
      {/* Espera a que cargue lo de arriba: si no, brincaría al llegar. */}
      <p className="text-xs text-muted [[role=status]+&]:hidden">
        Los programas son una guía general, no un consejo médico. Si hay dolor,
        ajusta o detente.
      </p>
    </main>
  );
}

function Loading({ label }: { label: string }) {
  return (
    <div role="status" className="flex flex-col gap-4">
      <span className="sr-only">{label}</span>
      <div className="h-24 animate-pulse rounded-lg bg-surface-muted" />
      <div className="h-48 animate-pulse rounded-lg bg-surface-muted" />
    </div>
  );
}

function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className={CARD}>
      <p className="text-base text-text">No se pudo cargar el programa.</p>
      <button type="button" onClick={onRetry} className={`mt-3 ${PRIMARY}`}>
        Reintentar
      </button>
    </div>
  );
}

/** Valores de los campos de máximos; null si alguno falta o está fuera de rango. */
function parseMaxes(
  lifts: MainLift[],
  values: Partial<Record<MainLift, string>>,
): Partial<Record<MainLift, number>> | null {
  const out: Partial<Record<MainLift, number>> = {};
  for (const lift of lifts) {
    const kg = Number((values[lift] ?? '').replace(',', '.'));
    if (!(kg >= 10 && kg <= 600)) return null;
    out[lift] = kg;
  }
  return out;
}

function StartProgram({ definition }: { definition: ProgramDefinition }) {
  const router = useRouter();
  const [values, setValues] = useState<Partial<Record<MainLift, string>>>({});
  const [roundTo, setRoundTo] = useState(2.5);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const [maxesRes, listRes] = await Promise.all([
        fetch('/api/programs/maxes'),
        fetch('/api/programs'),
      ]);
      if (!maxesRes.ok || !listRes.ok) throw new Error('program_load_failed');
      const { maxes } = (await maxesRes.json()) as {
        maxes: Record<MainLift, number | null>;
      };
      const { active } = (await listRes.json()) as { active: { id: string } | null };
      setValues(
        Object.fromEntries(
          definition.lifts.map((lift) => [lift, maxes[lift]?.toString() ?? '']),
        ),
      );
      setActiveId(active?.id ?? null);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [definition]);

  useEffect(() => {
    void load();
  }, [load]);

  const maxes = parseMaxes(definition.lifts, values);
  const preview = maxes
    ? definition
        .build({ trainingMax: toTrainingMax(definition, maxes), roundTo, cycle: 1 })
        .filter((day) => day.week === 1)
    : [];

  async function start() {
    if (!maxes) return;
    setSaving(true);
    setSaveError(false);
    try {
      const res = await fetch('/api/programs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: definition.slug,
          maxes,
          roundTo,
          startedOn: todayLocal(),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        program?: { id: string };
        programId?: string;
      };
      if (res.ok && body.program) {
        router.push(`/programas/${body.program.id}`);
        return;
      }
      if (res.status === 409 && body.programId) setActiveId(body.programId);
      else throw new Error('program_create_failed');
    } catch {
      setSaveError(true);
    }
    setSaving(false);
  }

  return (
    <>
      <h1 className="text-3xl font-extrabold text-text">{definition.name}</h1>
      <p className="text-sm text-muted">
        {definition.daysPerWeek} días por semana · {definition.weeks} semanas
      </p>
      <p className="text-base text-text">{definition.summary}</p>
      <p className="text-sm text-muted">Para quién: {definition.audience}</p>

      {loading ? (
        <Loading label="Cargando tus máximos…" />
      ) : loadError ? (
        <LoadError onRetry={() => void load()} />
      ) : (
        <>
          {activeId && (
            <div role="alert" className={CARD}>
              <p className="text-base text-text">
                Ya tienes un programa activo. Termínalo o archívalo para empezar otro.
              </p>
              <Link href={`/programas/${activeId}`} className="flex h-12 items-center text-sm font-semibold text-accent">
                Ver programa activo
              </Link>
            </div>
          )}

          <fieldset className={`flex flex-col gap-3 ${CARD}`}>
            <legend className="text-lg font-bold text-text">Tus máximos</legend>
            <p className="text-sm text-muted">
              1RM estimado en kg. Corrígelo si no refleja cómo estás hoy; sin
              historial, escríbelo.
              {definition.maxFactor < 1 &&
                ' Los porcentajes se calculan sobre el 90 % (máximo de entrenamiento).'}
            </p>
            {definition.lifts.map((lift) => {
              const kg = Number((values[lift] ?? '').replace(',', '.'));
              return (
                <label key={lift} className="flex flex-col gap-1 text-sm font-semibold text-text">
                  {LIFT_LABELS[lift]} — 1RM estimado (kg)
                  <input
                    inputMode="decimal"
                    value={values[lift] ?? ''}
                    onChange={(e) => setValues((v) => ({ ...v, [lift]: e.target.value }))}
                    className={FIELD}
                  />
                  {definition.maxFactor < 1 && kg > 0 && (
                    <span className="font-normal text-muted">
                      Máximo de entrenamiento:{' '}
                      {Math.round(kg * definition.maxFactor * 100) / 100} kg
                    </span>
                  )}
                </label>
              );
            })}
            <label className="flex flex-col gap-1 text-sm font-semibold text-text">
              Redondear los pesos a
              <select
                value={roundTo}
                onChange={(e) => setRoundTo(Number(e.target.value))}
                className={FIELD}
              >
                {[1, 1.25, 2.5, 5].map((step) => (
                  <option key={step} value={step}>
                    {step} kg
                  </option>
                ))}
              </select>
            </label>
          </fieldset>

          <h2 className="text-lg font-bold text-text">Vista previa: semana 1</h2>
          {preview.length === 0 ? (
            <p className="text-base text-muted">
              Completa los máximos (de 10 a 600 kg) para ver los pesos.
            </p>
          ) : (
            preview.map((day) => (
              <ProgramDay key={day.day} day={{ ...day, prescription: day.exercises }} />
            ))
          )}

          {saveError && (
            <p role="alert" className="text-base text-danger">
              No se pudo crear el programa. Inténtalo de nuevo.
            </p>
          )}
          <button
            type="button"
            onClick={() => void start()}
            disabled={!maxes || saving || Boolean(activeId)}
            className={PRIMARY}
          >
            {saving ? 'Creando…' : 'Empezar programa'}
          </button>
        </>
      )}
    </>
  );
}

function CurrentProgram({ id }: { id: string }) {
  const router = useRouter();
  const [data, setData] = useState<ProgramView | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<'completed' | 'archived' | null>(null);

  const [review, setReview] = useState<WeekBrief | null>(null);

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      // Se piden juntos, para que el aviso no empuje las semanas. Es un extra: si falla, el programa se ve igual.
      const brief = fetch('/api/review?brief', { signal: AbortSignal.timeout(EXTRA_MS) })
        .then((reply) => (reply.ok ? (reply.json() as Promise<{ review?: WeekBrief }>) : null))
        .catch(() => null);
      const res = await fetch(`/api/programs/${id}`);
      if (!res.ok) throw new Error('program_load_failed');
      const body = (await res.json()) as ProgramView;
      // Solo lo lleva el que está en marcha y salió del cuestionario: los demás no esperan.
      const due = body.program.config?.planner && body.program.status === 'active';
      setReview((due && (await brief)?.review) || null);
      setData(body);
    } catch {
      setLoadError(true);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loadError) return <LoadError onRetry={() => void load()} />;
  if (!data) return <Loading label="Cargando programa…" />;

  const { program, days } = data;
  const active = program.status === 'active';
  const done = days.filter((d) => d.status === 'done').length;
  const nextDay = days.find((d) => d.id === data.nextDayId) ?? days.find((d) => d.status !== 'done');
  const currentWeek = nextDay?.week;
  /** «Domingo», si repartió su semana; si no, va por número. */
  const weekdayAt = (day: number) => {
    const weekday = program.config?.weekdays?.[day - 1];
    return weekday === undefined ? undefined : WEEKDAY_LABELS[weekday];
  };
  const weeks = [...new Set(days.map((d) => d.week))];
  const finished = !active || (days.length > 0 && done === days.length);

  async function start(day: ProgramDayView) {
    if (day.status === 'in_progress' && day.sessionId) {
      router.push(sessionHref(day.sessionId));
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      const { sessionId } = await startWorkout({ programId: id, dayId: day.id });
      router.push(sessionHref(sessionId));
    } catch {
      setActionError('No se pudo empezar el entreno. Inténtalo de nuevo.');
      setBusy(false);
    }
  }

  async function finish(status: 'completed' | 'archived') {
    setBusy(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/programs/${id}/finish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error('program_finish_failed');
      setConfirming(null);
      await load();
    } catch {
      setActionError('No se pudo cerrar el programa. Inténtalo de nuevo.');
    }
    setBusy(false);
  }

  return (
    <>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="break-words text-3xl font-extrabold text-text">{program.name}</h1>
          <p className="text-sm text-muted">
            {active
              ? `Semana ${currentWeek ?? program.weeks} de ${program.weeks}`
              : program.status === 'completed'
                ? 'Terminado'
                : 'Archivado'}{' '}
            · {done} de {days.length} {days.length === 1 ? 'día' : 'días'}
            {program.config ? ` · ciclo ${program.config.cycle}` : ''}
          </p>
        </div>
        {active && (
          <ActionMenu
            title={program.name}
            actions={[
              {
                label: 'Terminar programa',
                Icon: CircleCheck,
                onSelect: () => setConfirming('completed'),
              },
              {
                label: 'Archivar programa',
                Icon: Archive,
                onSelect: () => setConfirming('archived'),
              },
            ]}
          />
        )}
      </div>

      {active && confirming && (
        <div role="alert" className={`flex flex-col gap-3 ${CARD}`}>
          <p className="text-base text-text">
            {confirming === 'completed'
              ? '¿Marcar el programa como terminado? Tus entrenos se conservan.'
              : '¿Archivar el programa? Tus entrenos se conservan.'}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setConfirming(null)} className={SECONDARY}>
              Cancelar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void finish(confirming)}
              className={SECONDARY}
            >
              Confirmar
            </button>
          </div>
        </div>
      )}

      {actionError && (
        <p role="alert" className={`${CARD} text-base text-danger`}>
          {actionError}
        </p>
      )}

      {active && <ReviewBanner review={review} area="training" />}

      {days.length === 0 && (
        <p className="text-base text-muted">Este programa todavía no tiene días.</p>
      )}
      {weeks.map((week) => {
        const list = days.filter((d) => d.week === week);
        const completed = list.filter((d) => d.status === 'done').length;
        return (
          <details key={week} open={active && week === currentWeek} className="group/week">
            <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-md bg-surface-muted px-4 py-2 text-base font-semibold text-text [&::-webkit-details-marker]:hidden">
              <span className="min-w-0 flex-1">
                Semana {week} · {completed} de {list.length}{' '}
                {list.length === 1 ? 'hecho' : 'hechos'}
              </span>
              <ChevronDown
                aria-hidden="true"
                className="h-5 w-5 shrink-0 text-muted group-open/week:rotate-180"
              />
            </summary>
            <div className="flex flex-col gap-3 pt-3">
              {list.map((day) => (
                <ProgramDay
                  key={day.id}
                  day={day}
                  weekday={weekdayAt(day.day)}
                  busy={busy}
                  defaultOpen={active && day.id === nextDay?.id}
                  onStart={active ? () => void start(day) : undefined}
                />
              ))}
            </div>
          </details>
        );
      })}

      {program.slug === 'coach' && days.length > 0 && done === days.length && (
        <p className={`${CARD} text-base text-text`}>Terminaste. Si tienes coach, te puede mandar la siguiente.</p>
      )}
      {finished && findProgram(program.slug) && program.config && (
        <NextCycle program={program} />
      )}
      {finished && program.config?.planner && (
        <section className="flex flex-col gap-3 rounded-lg bg-accent-soft p-5">
          <h2 className="text-xl font-bold text-text">Tu siguiente bloque</h2>
          <p className="text-base text-muted">
            Parto de tus respuestas y tus marcas de hoy. Cambia lo que ya no aplique.
          </p>
          <Link
            href={`/programas/personal?desde=${program.id}`}
            className="flex h-14 items-center justify-center rounded-md bg-accent px-5 text-base font-semibold text-on-accent"
          >
            Crear el siguiente bloque
          </Link>
        </section>
      )}

    </>
  );
}

/** Propuesta de máximos; nada se crea hasta confirmar. */
function NextCycle({ program }: { program: ProgramInfo }) {
  const router = useRouter();
  const definition = findProgram(program.slug)!;
  const [proposals, setProposals] = useState<MaxProposal[] | null>(null);
  const [values, setValues] = useState<Partial<Record<MainLift, string>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const url = `/api/programs/${program.id}/next-cycle`;
  const post = (body: object) =>
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  async function propose() {
    setBusy(true);
    setError(null);
    try {
      const res = await post({});
      if (!res.ok) throw new Error('proposal_failed');
      const body = (await res.json()) as { proposals: MaxProposal[] };
      setProposals(body.proposals);
      setValues(Object.fromEntries(body.proposals.map((p) => [p.lift, String(p.proposed)])));
    } catch {
      setError('No se pudo calcular la propuesta. Inténtalo de nuevo.');
    }
    setBusy(false);
  }

  async function confirm() {
    const maxes = parseMaxes(definition.lifts, values);
    if (!maxes) {
      setError('Revisa los máximos: van de 10 a 600 kg.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await post({ maxes, startedOn: todayLocal() });
      const body = (await res.json().catch(() => ({}))) as {
        program?: { id: string };
        error?: string;
      };
      if (res.ok && body.program) {
        router.push(`/programas/${body.program.id}`);
        return;
      }
      setError(
        body.error === 'active_program_exists'
          ? 'Ya tienes otro programa activo. Termínalo o archívalo primero.'
          : 'No se pudo crear el ciclo. Inténtalo de nuevo.',
      );
    } catch {
      setError('No se pudo crear el ciclo. Inténtalo de nuevo.');
    }
    setBusy(false);
  }

  return (
    <section aria-label="Siguiente ciclo" className={`flex flex-col gap-3 ${CARD}`}>
      <h2 className="text-lg font-bold text-text">Siguiente ciclo</h2>
      {!proposals ? (
        <button type="button" disabled={busy} onClick={() => void propose()} className={PRIMARY}>
          {busy ? 'Calculando…' : 'Ver máximos propuestos'}
        </button>
      ) : (
        <>
          <p className="text-sm text-muted">
            {definition.maxFactor < 1 ? 'Máximos de entrenamiento' : '1RM estimado'}{' '}
            en kg. Cámbialos si quieres; no se crea nada hasta confirmar.
          </p>
          {proposals.map((p) => (
            <label key={p.lift} className="flex flex-col gap-1 text-sm font-semibold text-text">
              {LIFT_LABELS[p.lift]} (antes {p.current} kg)
              <input
                inputMode="decimal"
                value={values[p.lift] ?? ''}
                onChange={(e) => setValues((v) => ({ ...v, [p.lift]: e.target.value }))}
                className={FIELD}
              />
              <span className="font-normal text-muted">{p.reason}</span>
            </label>
          ))}
          <button type="button" disabled={busy} onClick={() => void confirm()} className={PRIMARY}>
            Crear siguiente ciclo
          </button>
          <button type="button" onClick={() => setProposals(null)} className={SECONDARY}>
            Cancelar
          </button>
        </>
      )}
      {error && (
        <p role="alert" className="text-base text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
