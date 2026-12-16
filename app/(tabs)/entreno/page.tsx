'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import TemplateCard from '../../../components/TemplateCard';
import type { TemplateDetail } from '../../../lib/templates/types';

/**
 * Página de entreno — plantillas y carpetas (S12, T2; F01 en T3).
 * Lista las plantillas propias desde GET /api/templates, con
 * filtro por carpeta. Estados: loading, error con reintento,
 * empty ("Sin plantillas") y filled. Duplicar y borrar llaman
 * a la API y recargan la lista. Empezar (T3) crea la sesión
 * con POST /api/sessions y navega a la sesión en curso; si ya
 * hay una en curso (409), ofrece continuarla.
 */
export default function EntrenoPage() {
  const router = useRouter();
  const [templates, setTemplates] = useState<TemplateDetail[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [folder, setFolder] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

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

  const visible = useMemo(
    () =>
      folder ? templates.filter((t) => t.folder === folder) : templates,
    [templates, folder],
  );

  async function handleDuplicate(id: string) {
    const res = await fetch(`/api/templates/${id}/duplicate`, {
      method: 'POST',
    });
    if (res.ok) await load();
  }

  async function handleDelete(id: string) {
    const res = await fetch(`/api/templates/${id}`, { method: 'DELETE' });
    if (res.ok) await load();
  }

  async function handleStart(templateId: string) {
    setActiveSessionId(null);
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
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <h1 className="text-2xl font-bold text-text">Entreno</h1>

      {folders.length > 0 && (
        <div
          className="flex flex-wrap gap-2"
          role="group"
          aria-label="Filtrar por carpeta"
        >
          <button
            type="button"
            onClick={() => setFolder('')}
            aria-pressed={folder === ''}
            className={
              folder === ''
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
              onClick={() => setFolder(folder === f ? '' : f)}
              aria-pressed={folder === f}
              className={
                folder === f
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
            Crea tu primera plantilla para empezar a entrenar.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {visible.map((template) => (
            <TemplateCard
              key={template.id}
              template={template}
              onStart={(id) => void handleStart(id)}
              onDuplicate={(id) => void handleDuplicate(id)}
              onDelete={(id) => void handleDelete(id)}
            />
          ))}
        </div>
      )}
    </main>
  );
}
