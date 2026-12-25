'use client';

import {
  BookOpen,
  CalendarDays,
  Check,
  ChevronRight,
  History,
  Play,
  Plus,
  ScanLine,
  Sparkles,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import AskLink from '../../../components/ai/AskLink';
import ProgramCard from '../../../components/ProgramCard';
import TemplateCard from '../../../components/TemplateCard';
import CopyNote from '../../../components/session/CopyNote';
import { getWithCopy } from '../../../lib/offline/copy';
import type { ActiveProgram } from '../../../lib/programs/store';
import { sessionHref } from '../../../lib/sessions/link';
import { refreshReady } from '../../../lib/sessions/ready-copy';
import { startWorkout, StartError, type Choice } from '../../../lib/sessions/start';
import type { TemplateDetail } from '../../../lib/templates/types';
import { rememberProgram } from '../../../lib/theme';

const SHORTCUTS = [
  { href: '/ejercicios', label: 'Ejercicios', Icon: BookOpen },
  { href: '/historial', label: 'Historial', Icon: History },
  { href: '/programas', label: 'Programas', Icon: CalendarDays },
  { href: '/entreno/tecnica', label: 'Técnica', Icon: ScanLine },
];

const PRIMARY =
  'flex h-14 items-center justify-center gap-2 rounded-md bg-accent px-5 text-base font-semibold text-on-accent disabled:opacity-50';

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
  const [templates, setTemplates] = useState<TemplateDetail[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [folder, setFolder] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  // undefined mientras se consulta.
  const [program, setProgram] = useState<ActiveProgram | null | undefined>(undefined);
  const [copy, setCopy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const { body, copy } = await getWithCopy<{
        templates: TemplateDetail[];
        folders: string[];
      }>('/api/templates');
      setTemplates(body.templates ?? []);
      setFolders(body.folders ?? []);
      setCopy(copy);
      // Aquí se llega después de crear o cambiar una rutina: que la del teléfono sea la misma.
      if (!copy) void refreshReady(true);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Sin programa o si falla la consulta, se ofrece armar una rutina.
  useEffect(() => {
    void (async () => {
      try {
        const { body } = await getWithCopy<{ active?: ActiveProgram | null }>('/api/programs');
        setProgram(body.active ?? null);
        rememberProgram(Boolean(body.active));
      } catch {
        setProgram(null);
      }
    })();
  }, []);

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

      {program === undefined ? (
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
        {SHORTCUTS.map(({ href, label, Icon }) => (
          <Link
            key={href}
            href={href}
            className="flex h-20 min-w-0 flex-col items-center justify-center gap-1 rounded-md border border-border bg-surface text-xs font-semibold tracking-tight text-text"
          >
            <Icon aria-hidden="true" className="h-6 w-6 text-accent" />
            {label}
          </Link>
        ))}
      </nav>

      <button
        type="button"
        onClick={() => void start({})}
        disabled={starting}
        className="flex h-14 items-center justify-center gap-2 rounded-md bg-surface-muted px-5 text-base font-semibold text-text disabled:opacity-50"
      >
        <Play aria-hidden="true" className="h-5 w-5" />
        Entreno libre
      </button>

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

      {loading && folders.length === 0 && (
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

      {loading ? (
        <div role="status" className="flex flex-col gap-3">
          <span className="sr-only">Cargando rutinas…</span>
          <div className="h-36 animate-pulse rounded-lg bg-surface-muted" />
          <div className="h-36 animate-pulse rounded-lg bg-surface-muted" />
        </div>
      ) : error ? (
        <div role="alert" className="rounded-lg border border-border bg-surface p-4">
          <p className="text-base text-text">No se pudieron cargar tus rutinas.</p>
          <button
            type="button"
            onClick={() => void load()}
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
