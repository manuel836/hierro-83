'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import ProgramCard from '../../../components/ProgramCard';
import TemplateCard from '../../../components/TemplateCard';
import { requestDayStart } from '../../../lib/programs/client';
import type { ActiveProgram } from '../../../lib/programs/store';
import type { TemplateDetail } from '../../../lib/templates/types';

/**
 * Página de entreno — plantillas y carpetas (S12, T2; F01 en T3).
 * Lista las plantillas propias desde GET /api/templates, con
 * filtro por carpeta. Estados: loading, error con reintento,
 * empty ("Sin plantillas") y filled. Duplicar y borrar llaman
 * a la API y recargan la lista. Empezar (T3) crea la sesión
 * con POST /api/sessions y navega a la sesión en curso; si ya
 * hay una en curso (409), ofrece continuarla. «Entreno libre»
 * empieza una sesión sin plantilla.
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
  const [program, setProgram] = useState<ActiveProgram | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const res = await fetch('/api/templates');
      if (!res.ok) throw new Error('templates_load_failed');
      const body = (await res.json()) as {
        templates: TemplateDetail[];
        folders: string[];
      };
      setTemplates(body.templates ?? []);
      setFolders(body.folders ?? []);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Sin programa o si falla la consulta, la pantalla sigue sin la tarjeta.
  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch('/api/programs');
        if (!res.ok) return;
        const body = (await res.json()) as { active?: ActiveProgram | null };
        setProgram(body.active ?? null);
      } catch {}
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

  async function handleStart(templateId?: string) {
    setActiveSessionId(null);
    setActionError(null);
    setStarting(true);
    try {
      const res = await fetch('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          templateId,
          clientId: crypto.randomUUID(),
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        session?: { id?: string };
        sessionId?: string;
      };
      if (res.ok && body.session?.id) {
        router.push(`/entreno/${body.session.id}`);
        return;
      }
      if (res.status === 409 && body.sessionId) {
        setActiveSessionId(body.sessionId);
      } else {
        throw new Error('session_start_failed');
      }
    } catch {
      setActionError('No se pudo empezar el entreno. Inténtalo de nuevo.');
    }
    setStarting(false);
  }

  async function handleStartProgram() {
    const day = program?.nextDay;
    if (!program || !day) return;
    if (day.status === 'in_progress' && day.sessionId) {
      router.push(`/entreno/${day.sessionId}`);
      return;
    }
    setActiveSessionId(null);
    setActionError(null);
    setStarting(true);
    try {
      const { sessionId, alreadyOpen } = await requestDayStart(program.id, day.id);
      if (!alreadyOpen) {
        router.push(`/entreno/${sessionId}`);
        return;
      }
      setActiveSessionId(sessionId);
    } catch {
      setActionError('No se pudo empezar el entreno. Inténtalo de nuevo.');
    }
    setStarting(false);
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <h1 className="text-2xl font-bold text-text">Entreno</h1>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => void handleStart()}
          disabled={starting}
          className="h-12 rounded-md bg-accent px-3 text-sm font-semibold text-on-accent"
        >
          Entreno libre
        </button>
        <Link
          href="/entreno/rutinas/nueva"
          className="flex h-12 items-center justify-center rounded-md border border-border bg-surface px-3 text-sm font-semibold text-text"
        >
          Nueva rutina
        </Link>
      </div>
      <nav aria-label="Entreno" className="flex gap-6">
        <Link
          href="/historial"
          className="flex h-12 items-center text-sm font-semibold text-accent"
        >
          Historial
        </Link>
        <Link
          href="/ejercicios"
          className="flex h-12 items-center text-sm font-semibold text-accent"
        >
          Ejercicios
        </Link>
        <Link
          href="/programas"
          className="flex h-12 items-center text-sm font-semibold text-accent"
        >
          Programas
        </Link>
      </nav>

      {actionError && (
        <p
          role="alert"
          className="rounded-lg border border-border bg-surface p-4 text-base text-danger"
        >
          {actionError}
        </p>
      )}

      {program && (
        <ProgramCard
          program={program}
          busy={starting}
          onStart={() => void handleStartProgram()}
        />
      )}

      {folders.length > 0 && (
        <div
          className="flex flex-wrap gap-2"
          role="group"
          aria-label="Filtrar por carpeta"
        >
          <button
            type="button"
            onClick={() => setFolder('')}
            aria-pressed={selected === ''}
            className={
              selected === ''
                ? 'h-9 rounded-full bg-accent px-3.5 text-sm font-semibold text-on-accent'
                : 'h-9 rounded-full bg-surface px-3.5 text-sm font-semibold text-text'
            }
          >
            Todas
          </button>
          {folders.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFolder(selected === f ? '' : f)}
              aria-pressed={selected === f}
              className={
                selected === f
                  ? 'h-9 rounded-full bg-accent px-3.5 text-sm font-semibold text-on-accent'
                  : 'h-9 rounded-full bg-surface px-3.5 text-sm font-semibold text-text'
              }
            >
              {f}
            </button>
          ))}
        </div>
      )}

      {activeSessionId && (
        <div
          role="alert"
          className="rounded-lg border border-border bg-surface p-4"
        >
          <p className="text-base text-text">
            Ya tienes una sesión en curso.
          </p>
          <button
            type="button"
            onClick={() => router.push(`/entreno/${activeSessionId}`)}
            className="mt-3 h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
          >
            Continuar sesión
          </button>
        </div>
      )}

      {loading ? (
        <p className="text-base text-muted">Cargando plantillas…</p>
      ) : error ? (
        <div className="rounded-lg border border-border bg-surface p-4">
          <p className="text-base text-text">
            No se pudieron cargar las plantillas.
          </p>
          <button
            type="button"
            onClick={() => void load()}
            className="mt-3 h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
          >
            Reintentar
          </button>
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface-muted p-4">
          <p className="text-base text-text">Sin plantillas</p>
          <p className="text-sm text-muted">
            Crea tu primera rutina para empezar a entrenar.
          </p>
          <Link
            href="/entreno/rutinas/nueva"
            className="mt-3 flex h-12 w-fit items-center rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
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
              onStart={(id) => void handleStart(id)}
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
