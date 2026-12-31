'use client';

import { useCallback, useEffect, useState } from 'react';
import { AI_NOTICE } from '../../lib/ai/store';
import AiNotice from './AiNotice';
import { forgetAiStatus, type AiStatus } from './useAi';

const CHOICE_ON = 'h-12 min-w-0 flex-1 rounded-md bg-accent text-sm font-semibold text-on-accent';
const CHOICE_OFF = 'h-12 min-w-0 flex-1 rounded-md bg-surface-muted text-sm font-semibold text-text';

/** Encender o apagar la IA desde Ajustes. */
export default function AiSetting() {
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  /** Tocó «Encendida»: antes de encenderla se le enseña el aviso. */
  const [asking, setAsking] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const res = await fetch('/api/ai');
      if (!res.ok) throw new Error('status_failed');
      setStatus((await res.json()) as AiStatus);
    } catch {
      setFailed(true);
    }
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
      setStatus(status);
      setSaveError(true);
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
          <button type="button" onClick={() => void load()} className={CHOICE_OFF}>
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
          <div key="choice" role="group" aria-label="Ayuda con IA" className="flex w-full gap-2">
            {[
              [true, 'Encendida'] as const,
              [false, 'Apagada'] as const,
            ].map(([value, label]) => (
              <button
                key={label}
                type="button"
                aria-pressed={status.allowed === value}
                disabled={saving}
                onClick={() => (value && !status.allowed ? setAsking(true) : void change(value))}
                className={status.allowed === value ? CHOICE_ON : CHOICE_OFF}
              >
                {label}
              </button>
            ))}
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
