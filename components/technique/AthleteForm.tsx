'use client';

import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { parseNumber } from '../../lib/format';
import { inRange, RANGES, tapeProblem, type Measure } from '../../lib/technique/athlete';
import type { Athlete, Lift } from '../../lib/technique/types';
import Choices from './Choices';
import { closeKeyboard, FIELD, LABEL } from './styles';

const STYLES = [
  { value: 'conventional', label: 'Convencional' },
  { value: 'sumo', label: 'Sumo' },
] as const;

interface FormProps {
  athlete: Athlete;
  onChange: (patch: Partial<Athlete>) => void;
}

function NumberField({ field, label, athlete, onChange }: FormProps & { field: Measure; label: string }) {
  // Lo escrito se queda tal cual, aunque todavía no sea un número que sirva.
  const [typed, setTyped] = useState<string | null>(null);
  const text = typed ?? String(athlete[field] ?? '');
  const bad = text.trim() !== '' && !inRange(field, parseNumber(text));
  const [min, max] = RANGES[field];
  return (
    <div>
      <label className={LABEL}>
        {label}
        <input
          name={field}
          enterKeyHint="done"
          onKeyDown={closeKeyboard}
          aria-describedby={`${field}-error`}
          inputMode="decimal"
          autoComplete="off"
          maxLength={6}
          value={text}
          aria-invalid={bad}
          onChange={(event) => {
            const value = parseNumber(event.target.value);
            setTyped(event.target.value);
            onChange({ [field]: inRange(field, value) ? value : null });
          }}
          className={FIELD}
        />
      </label>
      <p id={`${field}-error`} aria-live="polite" className="text-sm text-danger">
        {bad && `Escribe un número entre ${min} y ${max}.`}
      </p>
    </div>
  );
}

function Toggle({ label, on, onToggle }: { label: string; on: boolean; onToggle: (on: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-center gap-3 text-base text-text">
      <input
        type="checkbox"
        checked={on}
        onChange={(event) => onToggle(event.target.checked)}
        className="h-5 w-5 shrink-0 accent-accent"
      />
      {label}
    </label>
  );
}

function BenchFields(props: FormProps) {
  return (
    <>
      <NumberField {...props} field="gripCm" label="De mano a mano (cm)" />
      <NumberField {...props} field="shouldersCm" label="Ancho de hombros (cm)" />
      <Toggle
        label="Me molesta el hombro"
        on={props.athlete.soreShoulder}
        onToggle={(soreShoulder) => props.onChange({ soreShoulder })}
      />
    </>
  );
}

function TapeFields(props: FormProps) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="text-base font-semibold text-text">Con cinta, si quieres más exactitud</legend>
      <p className="text-sm text-muted">De pie y sin zapatos, del piso a cada punto.</p>
      <NumberField {...props} field="kneeCm" label="Rodilla (hueso de afuera)" />
      <NumberField {...props} field="hipCm" label="Cadera (hueso que sobresale a un lado)" />
      <NumberField {...props} field="shoulderCm" label="Hombro (hueso de arriba)" />
      <p aria-live="polite" className="text-sm text-danger">
        {tapeProblem(props.athlete)}
      </p>
    </fieldset>
  );
}

/** Todo opcional y plegado: el análisis sale igual sin contestar nada. */
export default function AthleteForm({ lift, ...props }: FormProps & { lift: Lift }) {
  const { athlete, onChange } = props;
  return (
    <details className="group">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-accent [&::-webkit-details-marker]:hidden">
        Para afinar los consejos (opcional)
        <ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0 group-open:rotate-180" />
      </summary>
      <div className="flex flex-col gap-2">
        <NumberField {...props} field="heightCm" label="Tu estatura (cm)" />
        <Toggle
          label="Entreno para competir"
          on={athlete.competes}
          onToggle={(competes) => onChange({ competes })}
        />
        {lift === 'squat' && (
          <Toggle
            label="Me molesta la rodilla"
            on={athlete.soreKnee}
            onToggle={(soreKnee) => onChange({ soreKnee })}
          />
        )}
        {lift === 'deadlift' && (
          <Choices
            label="Estilo"
            options={STYLES}
            selected={athlete.style}
            onSelect={(style) => onChange({ style })}
          />
        )}
        {lift === 'bench' ? <BenchFields {...props} /> : <TapeFields {...props} />}
        <p className="text-sm text-muted">Se queda en tu teléfono.</p>
      </div>
    </details>
  );
}
