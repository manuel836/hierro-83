'use client';

import { useCallback, useEffect, useState } from 'react';
import { AI_NOTICE } from '../../lib/ai/store';
import Switch from '../Switch';
import AiNotice from './AiNotice';
import { forgetAiStatus, type AiStatus } from './useAi';

const RETRY = 'h-12 min-w-0 flex-1 rounded-md bg-surface-muted text-sm font-semibold text-text';

/** null: no se supo. */
async function read(): Promise<AiStatus | null> {
  try {
    const res = await fetch('/api/ai');
    return res.ok ? ((await res.json()) as AiStatus) : null;
  } catch {
    return null;
  }
}

/** Encender o apagar la IA desde Ajustes. */
export default function AiSetting() {
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  /** Tocó el interruptor: antes de encenderla se le enseña el aviso. */
  const [asking, setAsking] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    const now = await read();
    setStatus(now);
    setFailed(now === null);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function change(allowed: boolean) {
    if (!status || status.allowed === allowed) return;
    setAsking(false);
    setSaving(true);
    setSaveError(false);
    setStatus({ ...status, allowed });
    try {
      const res = await fetch('/api/ai', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(allowed ? { allowed, notice: AI_NOTICE } : { allowed }),
      });
      if (!res.ok) throw new Error('save_failed');
    } catch {
      // Pudo guardarse y perderse la respuesta: se pregunta cómo quedó, no se supone.
      const now = await read();
      setStatus(now);
      setFailed(now === null);
      setSaveError(now?.allowed !== allowed);
    } finally {
      forgetAiStatus();
      setSaving(false);
    }
  }

  return (
    <section
      aria-label="Ayuda con IA"
      className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4"
    >
      <h2 className="text-lg font-semibold text-text">Ayuda con IA</h2>
      <p className="text-sm text-muted">
        Reconoce tu comida en una foto o escrita, lee precios y etiquetas, busca precios en internet,
        entiende tu caso, explica tu plan, resuelve dudas y revisa tu serie en video. Corre en Google
        y, si falla, en Cloudflare; las imágenes del video, solo en Google. Ninguna entrena con lo que mandas, y Google
        lo borra a los 55 días. Es solo para mayores de 18 años.
      </p>
      {/* Alto reservado y claves propias: si React reusa el hueco para los botones, brincan. */}
      <div className="flex min-h-12 items-center">
        {failed ? (
          <button type="button" onClick={() => void load()} className={RETRY}>
            Reintentar
          </button>
        ) : !status ? (
          <div
            key="loading"
            role="status"
            className="h-12 w-full animate-pulse rounded-md bg-surface-muted"
          >
            <span className="sr-only">Cargando…</span>
          </div>
        ) : !status.available ? (
          <p className="text-base text-text">Todavía no está activada en esta app.</p>
        ) : status.minor ? (
          <p className="text-base text-text">En tu rutina dijiste que tienes menos de 18 años.</p>
        ) : (
          <div key="choice" className="w-full">
            <Switch
              label="Usar la IA"
              on={status.allowed}
              disabled={saving}
              // Encenderla pide leer el aviso; otro toque lo quita.
              onToggle={() => (status.allowed ? void change(false) : setAsking(!asking))}
            />
          </div>
        )}
      </div>
      {asking && (
        <AiNotice
          focus
          sending={saving}
          onAccept={() => void change(true)}
          onDecline={() => setAsking(false)}
        />
      )}
      {saveError && (
        <p role="alert" className="text-sm text-danger">
          No se pudo guardar. Inténtalo otra vez.
        </p>
      )}
    </section>
  );
}
