'use client';

import { useEffect, useRef } from 'react';
import { num } from '../../lib/format';
import { FAT_LIMITS, fatIsPlausible, tapePct } from '../../lib/nutriplan/body';
import { inRange, LIMITS, readNumber, type Draft } from '../../lib/nutriplan/draft';
import type { Sex } from '../../lib/nutriplan/types';
import OptionList from '../planner/OptionList';
import Field, { PRIMARY } from './Field';
import * as O from './options';

export type FatErrors = Partial<Record<'pct' | 'from' | 'waist' | 'neck' | 'hip' | 'tape', string>>;

interface BodyFatStepProps {
  draft: Draft;
  errors: FatErrors;
  onChange: (patch: Draft) => void;
  onMode: (mode: NonNullable<Draft['fatMode']>) => void;
  /** A ojo: se elige y se sigue. */
  onEye: (bodyFat: NonNullable<Draft['bodyFat']>) => void;
  /** Sigue solo si no hay errores. */
  onSubmit: (event: React.FormEvent, found: FatErrors) => void;
}

const rangeError = (text: string | undefined, limits: readonly [number, number], unit: string) =>
  inRange(readNumber(text), limits)
    ? undefined
    : `Escribe un número entre ${num(limits[0])} y ${num(limits[1])} ${unit}.`;

/** ¿Cabe esa grasa en su peso y su estatura? */
const fits = (draft: Draft, sex: Sex, pct: number, from: 'scan' | 'device' | 'tape') =>
  fatIsPlausible(
    { sex, heightCm: readNumber(draft.heightText) ?? 0, weightKg: readNumber(draft.weightText) ?? 0 },
    { pct, from },
  );

/** Lo que sale con la cinta; null mientras falte una medida. */
function measure(draft: Draft, sex: Sex): { pct: number | null } | null {
  const heightCm = readNumber(draft.heightText);
  const waistCm = readNumber(draft.waistText);
  const neckCm = readNumber(draft.neckText);
  const hipCm = readNumber(draft.hipText);
  if (!heightCm || !inRange(waistCm, LIMITS.waistCm) || !inRange(neckCm, LIMITS.neckCm)) return null;
  if (sex !== 'male' && !inRange(hipCm, LIMITS.hipCm)) return null;
  const pct = tapePct(sex, { heightCm, waistCm: waistCm!, neckCm: neckCm!, hipCm });
  return { pct: pct !== null && fits(draft, sex, pct, 'tape') ? pct : null };
}

/** Su grasa corporal: la que ya sabe, con cinta o a ojo. */
export default function BodyFatStep({ draft, errors, onChange, onMode, onEye, onSubmit }: BodyFatStepProps) {
  const sex = draft.sex ?? 'unspecified';
  const mode = draft.fatMode;
  const opened = useRef<HTMLDivElement>(null);
  const first = useRef(mode);
  const tape = mode === 'tape' ? measure(draft, sex) : null;

  // Al elegir un camino se lleva a la vista; al volver a la pregunta, no.
  useEffect(() => {
    if (mode === first.current) return;
    first.current = mode;
    opened.current?.scrollIntoView({ block: 'start' });
  }, [mode]);

  const pctError = () => {
    const range = rangeError(draft.fatPctText, FAT_LIMITS[sex], '%');
    if (range || fits(draft, sex, readNumber(draft.fatPctText)!, draft.fatFrom ?? 'scan')) return range;
    return 'No cuadra con tu peso y tu estatura. Revísalo, mídete con cinta o elige «A ojo».';
  };
  const submitKnown = (event: React.FormEvent) =>
    onSubmit(event, {
      pct: pctError(),
      from: draft.fatFrom ? undefined : 'Elige con qué lo mediste.',
    });
  const submitTape = (event: React.FormEvent) =>
    onSubmit(event, {
      waist: rangeError(draft.waistText, LIMITS.waistCm, 'cm'),
      neck: rangeError(draft.neckText, LIMITS.neckCm, 'cm'),
      hip: sex === 'male' ? undefined : rangeError(draft.hipText, LIMITS.hipCm, 'cm'),
      // Se explica en el resultado, no en un campo.
      tape: tape && tape.pct === null ? 'invalid' : undefined,
    });

  return (
    <>
      <OptionList
        label="¿Cuánta grasa corporal tienes?"
        options={O.FAT_MODES}
        selected={mode ?? null}
        onSelect={onMode}
      />
      {mode && (
        <div ref={opened} className="flex scroll-mt-20 flex-col gap-3">
          {mode === 'known' && (
            <form noValidate onSubmit={submitKnown} className="flex flex-col gap-3">
              <Field
                label="Porcentaje de grasa"
                unit="%"
                inputMode="decimal"
                value={draft.fatPctText ?? ''}
                error={errors.pct}
                onChange={(fatPctText) => onChange({ fatPctText })}
              />
              <p className="text-sm font-semibold text-text">¿Con qué lo mediste?</p>
              <OptionList
                label="¿Con qué lo mediste?"
                options={O.FAT_FROM}
                selected={draft.fatFrom ?? null}
                onSelect={(fatFrom) => onChange({ fatFrom })}
              />
              {errors.from && !draft.fatFrom && (
                <p role="alert" className="text-sm text-danger">
                  {errors.from}
                </p>
              )}
              <button type="submit" className={PRIMARY}>
                Siguiente
              </button>
            </form>
          )}
          {mode === 'tape' && (
            <form noValidate onSubmit={submitTape} className="flex flex-col gap-3">
              <p className="text-sm text-muted">Mide sin apretar y soltando el aire.</p>
              <Field
                label="Cintura"
                unit="cm"
                inputMode="decimal"
                hint={sex === 'female' ? 'En la parte más angosta.' : 'A la altura del ombligo.'}
                value={draft.waistText ?? ''}
                error={errors.waist}
                onChange={(waistText) => onChange({ waistText })}
              />
              <Field
                label="Cuello"
                unit="cm"
                inputMode="decimal"
                hint={sex === 'male' ? 'Justo debajo de la manzana de Adán.' : 'A la mitad del cuello.'}
                value={draft.neckText ?? ''}
                error={errors.neck}
                onChange={(neckText) => onChange({ neckText })}
              />
              {sex !== 'male' && (
                <Field
                  label="Cadera"
                  unit="cm"
                  inputMode="decimal"
                  hint="En la parte más ancha."
                  value={draft.hipText ?? ''}
                  error={errors.hip}
                  onChange={(hipText) => onChange({ hipText })}
                />
              )}
              {/* El lugar queda apartado: el botón no brinca al salir el resultado. */}
              <p
                role="status"
                className={`min-h-12 text-base ${tape && tape.pct === null ? 'text-danger' : 'text-text'}`}
              >
                {tape &&
                  (tape.pct === null
                    ? 'Revisa tus medidas: no cuadran.'
                    : `Te sale cerca de ${num(tape.pct, 0)} %. La cinta puede fallar unos 4 puntos.`)}
              </p>
              <button type="submit" className={PRIMARY}>
                Siguiente
              </button>
            </form>
          )}
          {mode === 'eye' && (
            <>
              <p className="text-sm font-semibold text-text">¿Cómo ves tu cuerpo hoy?</p>
              <OptionList
                label="¿Cómo ves tu cuerpo hoy?"
                options={O.BODY_FAT}
                selected={draft.bodyFat ?? null}
                onSelect={onEye}
              />
            </>
          )}
        </div>
      )}
    </>
  );
}
