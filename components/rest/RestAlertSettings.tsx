'use client';

import { useEffect, useId, useState } from 'react';
import {
  checkPush,
  disablePush,
  enablePush,
  pushOn,
  pushSupport,
  restPrefs,
  saveRestPrefs,
  testAlert,
  type EnableResult,
} from '../../lib/rest/push';
import { unlockTone } from '../../lib/rest/tone';

type State = EnableResult | 'enabling' | 'tested' | 'untested' | 'lost';

const NOTES: Partial<Record<State, string>> = {
  enabling: 'Activando…',
  on: 'Activado.',
  tested: 'Bloquea el teléfono: en unos segundos te llega uno de prueba.',
  untested: 'Activado, pero no salió la prueba. Revisa tu señal.',
  off: 'Apagado.',
  lost: 'Tu teléfono lo apagó. Tócalo para activarlo otra vez.',
  'needs-install': 'Para esto, agrega la app a tu pantalla de inicio: Compartir → Agregar a inicio.',
  blocked: 'Está bloqueado en los ajustes de tu iPhone: Ajustes → Notificaciones → Hierro 83.',
  unsupported: 'Este navegador no puede avisarte así.',
  failed: 'No se pudo activar. Toca otra vez para reintentar.',
};

function Switch({
  label,
  on,
  disabled = false,
  note,
  onToggle,
}: {
  label: string;
  on: boolean;
  disabled?: boolean;
  note?: string;
  onToggle: () => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-describedby={note ? id : undefined}
        disabled={disabled}
        onClick={onToggle}
        className="flex min-h-12 items-center justify-between gap-3 text-left text-sm font-semibold text-text disabled:opacity-50"
      >
        {label}
        <span
          aria-hidden="true"
          className={`flex h-7 w-12 shrink-0 items-center rounded-full border px-0.5 ${
            on ? 'justify-end border-accent bg-accent' : 'justify-start border-border-input bg-surface-muted'
          }`}
        >
          <span className={`h-5 w-5 rounded-full ${on ? 'bg-on-accent' : 'bg-border-input'}`} />
        </span>
      </button>
      <p id={id} aria-live="polite" className="text-sm text-muted">
        {note}
      </p>
    </div>
  );
}

/** Cómo te enteras de que acabó el descanso: en el panel del descanso y en Ajustes. */
export default function RestAlertSettings() {
  const [tone, setTone] = useState(true);
  const [state, setState] = useState<State>('off');

  // Se lee ya en el teléfono: al compilar no hay almacenamiento.
  useEffect(() => {
    setTone(restPrefs().tone);
    const now = () => {
      const support = pushSupport();
      if (support !== 'ready') return support;
      return pushOn() ? 'on' : restPrefs().lost ? 'lost' : 'off';
    };
    setState(now());
    void checkPush().then((works) => {
      if (!works) setState((before) => (before === 'on' || before === 'off' ? now() : before));
    });
  }, []);

  const pushed = state === 'on' || state === 'tested' || state === 'untested';

  function toggleTone() {
    saveRestPrefs({ tone: !tone });
    if (!tone) unlockTone();
    setTone(!tone);
  }

  async function togglePush() {
    if (pushed) {
      setState('off');
      await disablePush();
      return;
    }
    // Sin `await` antes: el permiso solo se puede pedir dentro del toque.
    const enabling = enablePush();
    setState('enabling');
    const result = await enabling;
    if (result !== 'on') return setState(result);
    setState((await testAlert()) ? 'tested' : 'untested');
  }

  return (
    <div className="flex flex-col">
      <Switch label="Tono al terminar" on={tone} onToggle={toggleTone} />
      <Switch
        label="Avisarme con el teléfono bloqueado"
        on={pushed}
        disabled={
          state === 'enabling' ||
          state === 'needs-install' ||
          state === 'blocked' ||
          state === 'unsupported'
        }
        note={NOTES[state]}
        onToggle={() => void togglePush()}
      />
    </div>
  );
}
