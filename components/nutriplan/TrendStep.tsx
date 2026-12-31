'use client';

import Link from 'next/link';
import { useState } from 'react';
import { num } from '../../lib/format';
import { inRange, LIMITS, readNumber, type Draft } from '../../lib/nutriplan/draft';
import { START_ERRORS } from '../../lib/nutriplan/safety';
import OptionList from '../planner/OptionList';
import Field, { PRIMARY } from './Field';
import * as O from './options';

interface TrendStepProps {
  draft: Draft;
  onChange: (patch: Draft) => void;
  onTrend: (trend: NonNullable<Draft['trend']>) => void;
  onNext: () => void;
  /** Para suavizar el plan que ya tiene, si no se puede armar otro. */
  soften: React.ReactNode;
}

/** Qué hizo su peso en los últimos 3 meses; si bajó sin buscarlo, primero el médico. */
export default function TrendStep({ draft, onChange, onTrend, onNext, soften }: TrendStepProps) {
  const [tried, setTried] = useState(false);
  const { trend, lostOnPurpose } = draft;
  const changed = trend === 'up' || trend === 'down';
  const unintended = trend === 'down' && lostOnPurpose === false;
  const [low, high] = LIMITS.trendKg;
  // Los kilos son opcionales, pero si los escribe tienen que servir.
  const kgError =
    draft.trendKgText?.trim() && !inRange(readNumber(draft.trendKgText), LIMITS.trendKg)
      ? `Escribe un número entre ${num(low)} y ${num(high)} kg.`
      : undefined;
  const askPurpose = trend === 'down' && lostOnPurpose === undefined;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (!kgError && !askPurpose && !unintended) onNext();
  };

  return (
    <>
      <OptionList
        label={O.QUESTIONS['weight-trend'].title}
        options={O.TRENDS}
        selected={trend ?? null}
        onSelect={(value) => {
          setTried(false);
          onTrend(value);
        }}
      />
      {changed && (
        <form noValidate onSubmit={submit} className="flex flex-col gap-3">
          <Field
            label="¿Cuántos kilos?"
            unit="kg"
            hint="Si no sabes, déjalo vacío."
            inputMode="decimal"
            value={draft.trendKgText ?? ''}
            error={tried ? kgError : undefined}
            onChange={(trendKgText) => onChange({ trendKgText })}
          />
          {trend === 'down' && (
            <>
              <p className="text-sm font-semibold text-text">¿Lo buscabas?</p>
              <OptionList
                label="¿Lo buscabas?"
                options={O.YES_NO}
                columns={2}
                selected={lostOnPurpose === undefined ? null : lostOnPurpose ? 'yes' : 'no'}
                onSelect={(value) => onChange({ lostOnPurpose: value === 'yes' })}
              />
              {tried && askPurpose && (
                <p role="alert" className="text-sm text-danger">
                  Dime si lo buscabas.
                </p>
              )}
            </>
          )}
          {unintended ? (
            <>
              <div role="alert" className="rounded-lg bg-accent-soft p-4">
                <p className="text-base text-text">{START_ERRORS.unintended_loss.text}</p>
              </div>
              {soften}
              <Link href="/nutricion" className={PRIMARY}>
                Volver a nutrición
              </Link>
            </>
          ) : (
            <button type="submit" className={PRIMARY}>
              Siguiente
            </button>
          )}
        </form>
      )}
    </>
  );
}
