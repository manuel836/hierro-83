'use client';

import {
  BookOpen,
  CalendarDays,
  Check,
  ChevronRight,
  HeartPulse,
  History,
  Play,
  Plus,
  ScanLine,
  Sparkles,
  Trophy,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import AskLink from '../../../components/ai/AskLink';
import { legDay } from '../../../lib/cardio/cardio';
import CardioSheet from '../../../components/cardio/CardioSheet';
import CardioState from '../../../components/cardio/CardioState';
import { useCardio } from '../../../components/cardio/useCardio';
import ProgramCard from '../../../components/ProgramCard';
import TemplateCard from '../../../components/TemplateCard';
import CopyNote from '../../../components/session/CopyNote';
import { useOpenWorkout } from '../../../components/session/useOpenWorkout';
import { useToday } from '../../../components/useToday';
import { useWithCopy } from '../../../components/useWithCopy';
import { facing } from '../../../lib/programs/next';
import type { ActiveProgram } from '../../../lib/programs/store';
import { sessionHref } from '../../../lib/sessions/link';
import { refreshReady } from '../../../lib/sessions/ready-copy';
import { startWorkout, StartError, type Choice } from '../../../lib/sessions/start';
import type { TemplateDetail } from '../../../lib/templates/types';
import { rememberProgram } from '../../../lib/theme';

const SHORTCUTS: { href: string; label: string; Icon: LucideIcon; prefetch?: false }[] = [
  { href: '/ejercicios', label: 'Ejercicios', Icon: BookOpen },
  { href: '/historial', label: 'Historial', Icon: History },
  { href: '/programas', label: 'Programas', Icon: CalendarDays },
  // Esta y Competencia no se bajan por adelantado: public/sw.js ya las guarda para usarse sin señal.
  { href: '/entreno/tecnica', label: 'Técnica', Icon: ScanLine, prefetch: false },
];

const PRIMARY =
  'flex h-14 items-center justify-center gap-2 rounded-md bg-accent px-5 text-base font-semibold text-on-accent disabled:opacity-50';

const NO_TEMPLATES: TemplateDetail[] = [];

// Estable: un ref nuevo en cada render volvería a desplazar la pantalla.
function reveal(el: HTMLElement | null) {
  el?.scrollIntoView({ block: 'nearest' });
}

/**
 * Página de entreno — plantillas y carpetas (S12, T2; F01 en T3).
 * Lista las plantillas propias desde GET /api/templates, con
 * filtro por carpeta. Estados: loading, error con reintento,
 * empty ("Sin plantillas") y filled. Duplicar y borrar llaman
 * a la API y recargan la lista. Empezar funciona también sin señal
 * (lib/sessions/start.ts); si ya hay una sesión en curso, ofrece
 * continuarla. «Entreno libre» empieza una sesión sin plantilla.
 */
export default function EntrenoPage() {
  const router = useRouter();
  const { body, copy, status, load, retry } = useWithCopy<{
    templates?: TemplateDetail[];
    folders?: string[];
  }>('/api/templates');
  const templates = body?.templates ?? NO_TEMPLATES;
  const folders = body?.folders ?? [];
  const programs = useWithCopy<{ active?: ActiveProgram | null }>('/api/programs');
  const { finishedDay } = useOpenWorkout();
  const localDate = useToday();
  const running = programs.body?.active ?? null;
  // Con cada sesión en su día, la de hoy: una copia puede ser de hace días.
  const program = running && facing(running, localDate, finishedDay);
  const [folder, setFolder] = useState('');
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const cardio = useCardio();
  const [logging, setLogging] = useState(false);
  const [logged, setLogged] = useState(false);

  // Aquí se llega después de crear o cambiar una rutina: que la del teléfono sea la misma.
  useEffect(() => {
    if (body && !copy) void refreshReady(true);
  }, [body, copy]);

  const active = Boolean(program);
  useEffect(() => {
    if (programs.body) rememberProgram(active);
  }, [programs.body, active]);

  // Si la carpeta elegida se quedó sin rutinas, se muestran todas.
  const selected = folders.includes(folder) ? folder : '';
  const visible = useMemo(
    () =>
      selected ? templates.filter((t) => t.folder === selected) : templates,
    [templates, selected],
  );

  async function changeTemplate(url: string, method: string, failure: string) {
    setActionError(null);
    try {
      const res = await fetch(url, { method });
      if (!res.ok) throw new Error('template_action_failed');
      await load();
    } catch {
      setActionError(failure);
    }
  }

  async function start(choice: Choice) {
    setActiveSessionId(null);
    setActionError(null);
    setStarting(true);
    try {
      const { sessionId, alreadyOpen } = await startWorkout(choice);
      if (!alreadyOpen) {
        router.push(sessionHref(sessionId));
        return;
      }
      setActiveSessionId(sessionId);
    } catch (error) {
      setActionError(
        error instanceof StartError
          ? error.message
          : 'No se pudo empezar el entreno. Inténtalo de nuevo.',
      );
    }
    setStarting(false);
  }

  function handleStartProgram() {
    const day = program?.nextDay;
    if (!program || !day) return;
    if (day.status === 'in_progress' && day.sessionId) {
      router.push(sessionHref(day.sessionId));
      return;
    }
    void start({ programId: program.id, dayId: day.id });
  }

  const chip = (active: boolean) =>
    `flex h-11 shrink-0 items-center gap-1 rounded-full px-4 text-sm font-semibold ${
      active ? 'bg-accent text-on-accent' : 'bg-surface-muted text-text'
    }`;

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <h1 className="text-3xl font-extrabold text-text">Entreno</h1>
      {copy && <CopyNote />}

      {actionError && (
        <p
          ref={reveal}
          role="alert"
          className="scroll-mt-20 rounded-lg border border-border bg-surface p-4 text-base text-danger"
        >
          {actionError}
        </p>
      )}

      {activeSessionId && (
        <div
          ref={reveal}
          role="alert"
          className="scroll-mt-20 rounded-lg border border-border bg-surface p-4"
        >
          <p className="text-base text-text">Ya tienes una sesión en curso.</p>
          <button
            type="button"
            onClick={() => router.push(sessionHref(activeSessionId))}
            className={`mt-3 w-full ${PRIMARY}`}
          >
            Continuar sesión
          </button>
        </div>
      )}

      {programs.status === 'loading' ? (
        <div role="status">
          <span className="sr-only">Cargando…</span>
          <div className="h-[6.75rem] animate-pulse rounded-lg bg-surface-muted [[data-program]_&]:h-[15.25rem]" />
        </div>
      ) : program ? (
        <ProgramCard
          program={program}
          busy={starting}
          onStart={handleStartProgram}
        />
      ) : (
        <Link
          href="/programas/personal"
          className="flex items-center gap-3 rounded-lg bg-accent-soft p-5"
        >
          <Sparkles aria-hidden="true" className="h-6 w-6 shrink-0 text-accent" />
          <span className="min-w-0 flex-1">
            <span className="block text-lg font-bold text-text">Rutina a tu medida</span>
            <span className="block text-sm text-muted">
              Según tu objetivo, días, tiempo y equipo
            </span>
          </span>
          <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-accent" />
        </Link>
      )}

      <nav aria-label="Entreno" className="grid grid-cols-[repeat(auto-fit,minmax(4.1rem,1fr))] gap-1.5">
        {SHORTCUTS.map(({ href, label, Icon, prefetch }) => (
          <Link
            key={href}
            href={href}
            prefetch={prefetch}
            className="flex h-20 min-w-0 flex-col items-center justify-center gap-1 rounded-md border border-border bg-surface text-xs font-semibold tracking-tight text-text"
          >
            <Icon aria-hidden="true" className="h-6 w-6 text-accent" />
            {label}
          </Link>
        ))}
      </nav>

      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => void start({})}
          disabled={starting}
          className="flex h-14 min-w-0 items-center justify-center gap-2 rounded-md bg-surface-muted px-2 text-base font-semibold text-text disabled:opacity-50"
        >
          <Play aria-hidden="true" className="h-5 w-5 shrink-0" />
          Entreno libre
        </button>
        <Link
          href="/entreno/competencia"
          prefetch={false}
          className="flex h-14 min-w-0 items-center justify-center gap-2 rounded-md bg-surface-muted px-2 text-base font-semibold text-text"
        >
          <Trophy aria-hidden="true" className="h-5 w-5 shrink-0" />
          Competencia
        </Link>
        <button
          type="button"
          onClick={() => {
            setLogged(false);
            setLogging(true);
          }}
          className="col-span-2 flex h-12 items-center justify-center gap-2 rounded-md bg-surface-muted text-sm font-semibold text-text"
        >
          <HeartPulse aria-hidden="true" className="h-5 w-5 shrink-0" />
          Anotar cardio
        </button>
      </div>

      {logged && cardio.state !== 'refused' && (
        <p role="status" className="text-sm font-semibold text-text">
          Cardio anotado.
        </p>
      )}
      <CardioState state={cardio.state} pending={cardio.pending} />
      <CardioSheet
        open={logging}
        log={null}
        logs={cardio.logs}
        today={localDate}
        legs={legDay(program, localDate, finishedDay)}
        onSave={(log) => {
          setLogged(true);
          void cardio.save(log);
        }}
        onRemove={(id) => void cardio.remove(id)}
        onClose={() => setLogging(false)}
      />

      <AskLink from="entreno" />

      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-text">Mis rutinas</h2>
        <Link
          href="/entreno/rutinas/nueva"
          aria-label="Nueva rutina"
          className="flex h-12 items-center gap-1 px-2 text-sm font-semibold text-accent"
        >
          <Plus aria-hidden="true" className="h-5 w-5" />
          Nueva
        </Link>
      </div>

      {status === 'loading' && (
        <div aria-hidden="true" className="-mt-2 flex h-[3.25rem] gap-2 p-1">
          <div className="w-24 animate-pulse rounded-full bg-surface-muted" />
          <div className="w-28 animate-pulse rounded-full bg-surface-muted" />
        </div>
      )}
      {folders.length > 0 && (
        <div
          className="-mt-2 flex gap-2 overflow-x-auto p-1"
          role="group"
          aria-label="Filtrar por carpeta"
        >
          {['', ...folders].map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFolder(selected === f ? '' : f)}
              aria-pressed={selected === f}
              className={chip(selected === f)}
            >
              {selected === f && <Check aria-hidden="true" className="h-4 w-4" />}
              {f || 'Todas'}
            </button>
          ))}
        </div>
      )}

      {status === 'loading' ? (
        <div role="status" className="flex flex-col gap-3">
          <span className="sr-only">Cargando rutinas…</span>
          <div className="h-36 animate-pulse rounded-lg bg-surface-muted" />
          <div className="h-36 animate-pulse rounded-lg bg-surface-muted" />
        </div>
      ) : !body ? (
        <div role="alert" className="rounded-lg border border-border bg-surface p-4">
          <p className="text-base text-text">No se pudieron cargar tus rutinas.</p>
          <button
            type="button"
            onClick={() => void retry()}
            className="mt-3 h-12 rounded-md bg-surface-muted px-5 text-sm font-semibold text-text"
          >
            Reintentar
          </button>
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-lg bg-surface-muted p-4">
          <p className="text-base text-text">Sin rutinas aún</p>
          <p className="text-sm text-muted">
            Crea tu primera rutina para empezar a entrenar.
          </p>
          <Link
            href="/entreno/rutinas/nueva"
            className="flex h-12 w-fit items-center text-sm font-semibold text-accent"
          >
            Crear mi primera rutina
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {visible.map((template) => (
            <TemplateCard
              key={template.id}
              template={template}
              onStart={(id) => void start({ templateId: id })}
              onDuplicate={(id) =>
                void changeTemplate(
                  `/api/templates/${id}/duplicate`,
                  'POST',
                  'No se pudo duplicar la rutina.',
                )
              }
              onDelete={(id) =>
                void changeTemplate(
                  `/api/templates/${id}`,
                  'DELETE',
                  'No se pudo borrar la rutina.',
                )
              }
            />
          ))}
        </div>
      )}
    </main>
  );
}
