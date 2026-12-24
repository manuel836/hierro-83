'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState, use } from 'react';
import RoutineEditor from '../../../../../components/RoutineEditor';
import {
  draftFromTemplate,
  type RoutineDraft,
} from '../../../../../lib/templates/draft';
import type { TemplateDetail } from '../../../../../lib/templates/types';

/** Editar una rutina: la carga y la entrega a RoutineEditor. */
export default function EditarRutinaPage(
  props: {
    params: Promise<{ id: string }>;
  }
) {
  const params = use(props.params);
  const [draft, setDraft] = useState<RoutineDraft | null>(null);
  const [status, setStatus] = useState<'loading' | 'error' | 'missing'>(
    'loading',
  );

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const res = await fetch(`/api/templates/${params.id}`);
      if (res.status === 404 || res.status === 400) {
        setStatus('missing');
        return;
      }
      if (!res.ok) throw new Error('template_load_failed');
      const body = (await res.json()) as { template: TemplateDetail };
      setDraft(draftFromTemplate(body.template));
    } catch {
      setStatus('error');
    }
  }, [params.id]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <h1 className="text-3xl font-extrabold text-text">Editar rutina</h1>
      {draft ? (
        <RoutineEditor initial={draft} templateId={params.id} />
      ) : status === 'loading' ? (
        <div role="status" className="flex flex-col gap-4">
          <span className="sr-only">Cargando rutina…</span>
          <div className="h-12 animate-pulse rounded-lg bg-surface-muted" />
          <div className="h-48 animate-pulse rounded-lg bg-surface-muted" />
        </div>
      ) : (
        <div className="rounded-lg border border-border bg-surface p-4">
          <p role="alert" className="text-base text-text">
            {status === 'missing'
              ? 'Esta rutina no existe.'
              : 'No se pudo cargar la rutina.'}
          </p>
          {status === 'error' && (
            <button
              type="button"
              onClick={() => void load()}
              className="mt-3 h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
            >
              Reintentar
            </button>
          )}
          <Link
            href="/entreno"
            className="mt-3 flex h-12 items-center text-sm font-semibold text-accent"
          >
            Volver a Entreno
          </Link>
        </div>
      )}
    </main>
  );
}
