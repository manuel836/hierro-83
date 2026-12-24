'use client';

import { useCallback, useEffect, useState } from 'react';
import { forgetAiStatus } from './useAi';

const CHOICE_ON = 'h-12 min-w-0 flex-1 rounded-md bg-accent text-sm font-semibold text-on-accent';
const CHOICE_OFF = 'h-12 min-w-0 flex-1 rounded-md bg-surface-muted text-sm font-semibold text-text';

interface Status {
  available: boolean;
  allowed: boolean;
}

/** Encender o apagar la IA desde Ajustes. */
export default function AiSetting() {
  const [status, setStatus] = useState<Status | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const res = await fetch('/api/ai');
      if (!res.ok) throw new Error('status_failed');
      setStatus((await res.json()) as Status);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function change(allowed: boolean) {
    if (!status || status.allowed === allowed) return;
    setSaving(true);
    setSaveError(false);
    setStatus({ ...status, allowed });
    try {
      const res = await fetch('/api/ai', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ allowed }),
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
        Escribe tu comida, lee tickets, cuenta tu caso y resuelve dudas. Corre en Cloudflare, que
        no guarda lo que mandas.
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
                onClick={() => void change(value)}
                className={status.allowed === value ? CHOICE_ON : CHOICE_OFF}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      {saveError && (
        <p role="alert" className="text-sm text-danger">
          No se pudo guardar. Inténtalo otra vez.
        </p>
      )}
    </section>
  );
}
