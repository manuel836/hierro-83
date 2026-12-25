'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { LoggedSet } from '../../lib/technique/log';
import type { ShelfState } from '../../lib/technique/shelf';
import { dateParam } from '../../lib/stats/calendar';
import { useToday } from '../useToday';
import { readKg } from './PickStep';
import { closeKeyboard, FIELD, LABEL } from './styles';

interface SavedSetProps {
  set: LoggedSet;
  /** null: todavía se está guardando. */
  state: ShelfState | null;
  onChange: (set: LoggedSet) => void;
  onRemove: () => void;
}

const STATES = {
  saved: 'Se guardaron las medidas, no el video.',
  waiting: 'Quedó en tu teléfono. Se sube cuando haya señal.',
  unsafe: 'Tu teléfono no tiene espacio: no cierres la app hasta que haya señal.',
  refused: 'No se pudo guardar. Revisa el día y los kilos.',
};

/** Cómo quedó guardado, con su fecha y sus kilos a la mano: de eso depende con qué se compara. */
export default function SavedSet({ set, state, onChange, onRemove }: SavedSetProps) {
  const today = useToday();
  const [kg, setKg] = useState(set.kg === null ? '' : String(set.kg));
  const [day, setDay] = useState(set.day);
  const badKg = kg.trim() !== '' && readKg(kg) === null;
  const badDay = dateParam(day) === null || day < '2000-01-01' || (today !== '' && day > today);

  function save() {
    const next = { ...set, kg: badKg ? set.kg : readKg(kg), day: badDay ? set.day : day };
    if (next.kg !== set.kg || next.day !== set.day) onChange(next);
  }
  // Regresar sin salir del campo también guarda lo corregido.
  const latest = useRef(save);
  latest.current = save;
  const gone = useRef(false);
  useEffect(
    () => () => {
      // Lo que se quita no se vuelve a guardar.
      if (!gone.current) latest.current();
    },
    [],
  );

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <p role="status" className="min-w-0 flex-1 text-sm text-muted">
          {state === null && 'Guardando…'}
          {state === 'signed-out' && (
            <>
              <Link href="/entrar" className="font-semibold text-accent underline">
                Entra a tu cuenta
              </Link>{' '}
              para no perder estas medidas.
            </>
          )}
          {state !== null && state !== 'signed-out' && STATES[state]}
        </p>
        <button
          type="button"
          onClick={() => {
            gone.current = true;
            onRemove();
          }}
          className="min-h-11 shrink-0 px-2 text-sm font-semibold text-danger"
        >
          Quitar
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className={LABEL}>
          Día
          <input
            type="date"
            min="2000-01-01"
            max={today || undefined}
            value={day}
            aria-invalid={badDay}
            onChange={(event) => setDay(event.target.value)}
            onBlur={save}
            className={FIELD}
          />
        </label>
        <label className={LABEL}>
          Kilos
          <input
            enterKeyHint="done"
            onKeyDown={closeKeyboard}
            inputMode="decimal"
            autoComplete="off"
            maxLength={6}
            value={kg}
            aria-invalid={badKg}
            onChange={(event) => setKg(event.target.value)}
            onBlur={save}
            className={FIELD}
          />
        </label>
      </div>
      <p aria-live="polite" className="text-sm text-danger">
        {badDay && 'Ese día no puede ser. '}
        {badKg && 'Escribe los kilos como 82.5, hasta 1,000.'}
      </p>
    </div>
  );
}
