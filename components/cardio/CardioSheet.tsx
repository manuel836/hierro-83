'use client';

import { Minus, Plus } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import {
  EFFORT_NAMES,
  EFFORTS,
  KIND_NAMES,
  KINDS,
  MAX_KM,
  MAX_MINUTES,
  type CardioLog,
  type LegDay,
} from '../../lib/cardio/cardio';
import { parseNumber } from '../../lib/format';
import BottomSheet from '../BottomSheet';

const STEP = 'flex h-12 w-14 shrink-0 items-center justify-center rounded-md bg-surface-muted text-text disabled:opacity-50';
const INPUT = 'h-12 w-full min-w-0 rounded-md border bg-surface px-3 text-base text-text';

interface CardioSheetProps {
  open: boolean;
  /** El que se corrige; null: se anota uno nuevo. */
  log: CardioLog | null;
  /** Lo anotado, de nuevo a viejo: de ahí sale lo que viene marcado. */
  logs: CardioLog[];
  today: string;
  legs?: LegDay;
  onSave: (log: CardioLog) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
}

/** Anotar o corregir cardio. Se cierra sin esperar la red: primero queda en el teléfono. */
export default function CardioSheet({ open, log, onClose, ...rest }: CardioSheetProps) {
  return (
    <BottomSheet open={open} title={log ? 'Corregir cardio' : 'Anotar cardio'} onClose={onClose}>
      <Form log={log} onClose={onClose} {...rest} />
    </BottomSheet>
  );
}

function Form({ log, logs, today, legs, onSave, onRemove, onClose }: Omit<CardioSheetProps, 'open'>) {
  const usual = log ?? logs[0];
  const [kind, setKind] = useState(usual?.kind ?? 'caminata');
  const [minutes, setMinutes] = useState(String(usual?.minutes ?? 30));
  const [effort, setEffort] = useState(usual?.effort ?? 'medium');
  const [km, setKm] = useState(log?.km ? String(log.km) : '');
  const [day, setDay] = useState(log?.day ?? today);
  const [errors, setErrors] = useState<{ minutes?: string; km?: string; day?: string }>({});

  const step = (by: number) =>
    setMinutes(String(Math.min(MAX_MINUTES, Math.max(1, (Math.round(parseNumber(minutes)) || 0) + by))));

  function submit(event: FormEvent) {
    event.preventDefault();
    const time = parseNumber(minutes);
    const far = km.trim() === '' ? null : Math.round(parseNumber(km) * 100) / 100;
    const found = {
      minutes:
        Number.isInteger(time) && time >= 1 && time <= MAX_MINUTES
          ? undefined
          : `Escribe los minutos, de 1 a ${MAX_MINUTES}.`,
      km:
        far === null || (far > 0 && far <= MAX_KM)
          ? undefined
          : `Escribe los km, hasta ${MAX_KM}, o déjalo vacío.`,
      day: day && day <= today ? undefined : 'Elige hoy o un día anterior.',
    };
    setErrors(found);
    if (Object.values(found).some(Boolean)) return;
    onSave({ id: log?.id ?? crypto.randomUUID(), day, kind, minutes: time, effort, km: far, at: new Date().toISOString() });
    onClose();
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4 pt-3">
      {legs && !log && (
        <div className="rounded-md bg-surface-muted p-3 text-sm text-text">
          <p>
            {legs === 'done'
              ? 'Hoy ya hiciste pierna. Si puedes, deja pasar 3 horas antes del cardio'
              : 'Hoy te toca pierna. Si puedes, haz el cardio 3 horas aparte de las pesas'}
            : en la misma sesión puede frenar tu fuerza.
          </p>
          <a
            href="https://doi.org/10.1007/s40279-021-01426-9"
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-11 w-fit items-center font-semibold text-accent"
          >
            Ver el estudio
          </a>
        </div>
      )}

      <fieldset className="min-w-0">
        <legend className="mb-2 text-sm font-semibold text-text">Tipo</legend>
        <div className="grid grid-cols-2 gap-2">
          {KINDS.map((value) => (
            <Radio key={value} name="kind" checked={kind === value} onChange={() => setKind(value)}>
              {KIND_NAMES[value]}
            </Radio>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-1">
        <label htmlFor="cardio-minutes" className="text-sm font-semibold text-text">
          Minutos
        </label>
        <div className="flex items-center gap-2">
          <button type="button" aria-label="5 minutos menos" onClick={() => step(-5)} className={STEP}>
            <Minus aria-hidden="true" className="h-6 w-6" />
          </button>
          <input
            id="cardio-minutes"
            inputMode="numeric"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
            aria-invalid={Boolean(errors.minutes)}
            aria-describedby={errors.minutes ? 'cardio-minutes-error' : undefined}
            className={`${INPUT} numeric text-center text-xl ${errors.minutes ? 'border-danger' : 'border-border-input'}`}
          />
          <button type="button" aria-label="5 minutos más" onClick={() => step(5)} className={STEP}>
            <Plus aria-hidden="true" className="h-6 w-6" />
          </button>
        </div>
        <Problem id="cardio-minutes-error" text={errors.minutes} />
      </div>

      <fieldset className="min-w-0">
        <legend className="mb-2 text-sm font-semibold text-text">¿Qué tan fuerte?</legend>
        <div className="grid grid-cols-3 gap-2">
          {EFFORTS.map((value) => (
            <Radio key={value} name="effort" checked={effort === value} onChange={() => setEffort(value)}>
              <span>{EFFORT_NAMES[value].label}</span>
              <span className="text-xs font-medium text-muted">{EFFORT_NAMES[value].hint}</span>
            </Radio>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-1">
        <label htmlFor="cardio-km" className="text-sm font-semibold text-text">
          Distancia en km (opcional)
        </label>
        <input
          id="cardio-km"
          inputMode="decimal"
          value={km}
          onChange={(e) => setKm(e.target.value)}
          aria-invalid={Boolean(errors.km)}
          aria-describedby={errors.km ? 'cardio-km-error' : undefined}
          className={`${INPUT} ${errors.km ? 'border-danger' : 'border-border-input'}`}
        />
        <Problem id="cardio-km-error" text={errors.km} />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="cardio-day" className="text-sm font-semibold text-text">
          Día
        </label>
        <input
          id="cardio-day"
          type="date"
          max={today}
          value={day}
          onChange={(e) => setDay(e.target.value)}
          aria-invalid={Boolean(errors.day)}
          aria-describedby={errors.day ? 'cardio-day-error' : undefined}
          className={`${INPUT} ${errors.day ? 'border-danger' : 'border-border-input'}`}
        />
        <Problem id="cardio-day-error" text={errors.day} />
      </div>

      {/* Pegado abajo: con la hoja larga, guardar lo de la última vez sigue a un toque. */}
      <div className="sticky bottom-0 flex gap-2 bg-bg py-2">
        {log && (
          <button
            type="button"
            onClick={() => {
              if (!window.confirm('¿Borrar este cardio?')) return;
              onRemove(log.id);
              onClose();
            }}
            className="h-14 flex-1 rounded-md px-3 text-base font-semibold text-danger"
          >
            Borrar
          </button>
        )}
        <button type="submit" className="h-14 flex-1 rounded-md bg-accent px-5 text-base font-semibold text-on-accent">
          Guardar
        </button>
      </div>
    </form>
  );
}

function Radio({
  name,
  checked,
  onChange,
  children,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  children: ReactNode;
}) {
  return (
    <label
      className={`flex min-h-12 min-w-0 flex-col items-center justify-center rounded-md border px-2 py-1 text-center text-sm font-semibold has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${
        checked ? 'border-accent bg-accent-soft text-accent' : 'border-border bg-surface text-text'
      }`}
    >
      <input type="radio" name={name} checked={checked} onChange={onChange} className="sr-only" />
      {children}
    </label>
  );
}

function Problem({ id, text }: { id: string; text?: string }) {
  if (!text) return null;
  return (
    <p id={id} role="alert" className="text-sm text-danger">
      {text}
    </p>
  );
}
