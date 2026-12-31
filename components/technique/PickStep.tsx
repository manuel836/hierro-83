'use client';

import { ChevronRight, Video } from 'lucide-react';
import Link from 'next/link';
import { count, num, parseNumber } from '../../lib/format';
import type { Athlete, Lift } from '../../lib/technique/types';
import AthleteForm from './AthleteForm';
import Choices from './Choices';
import { closeKeyboard, FIELD, LABEL, PRIMARY, SECONDARY } from './styles';

const LIFTS = [
  { value: 'squat', label: 'Sentadilla' },
  { value: 'bench', label: 'Banca' },
  { value: 'deadlift', label: 'Peso muerto' },
] as const;

const STYLES = [
  { value: 'conventional', label: 'Convencional' },
  { value: 'sumo', label: 'Sumo' },
] as const;

const TIPS = [
  'De lado, con el teléfono fijo a la altura de la cadera.',
  'Que se vean completos tu cuerpo y el disco de tu lado, todo el tiempo.',
  'Con ropa pegada se mide mejor tu cuerpo.',
  'Video normal, sin cámara lenta.',
];

/** Los kilos son opcionales: lo que no se entiende o no puede ser se deja fuera. */
export function readKg(text: string): number | null {
  const kg = parseNumber(text);
  return Number.isFinite(kg) && kg > 0 && kg <= 1000 ? kg : null;
}

interface PickStepProps {
  lift: Lift;
  kg: string;
  athlete: Athlete;
  /** null mientras se pregunta al teléfono. */
  supported: boolean | null;
  opening: boolean;
  /** Ya hay un video abierto, con sus marcas. */
  canResume: boolean;
  /** Viene de una serie del entreno: su levantamiento y sus kilos ya se saben. */
  linked: boolean;
  /** Cuántos análisis tiene guardados. */
  saved: number;
  onLift: (lift: Lift) => void;
  onKg: (kg: string) => void;
  onAthlete: (patch: Partial<Athlete>) => void;
  onFile: (file: File) => void;
  onResume: () => void;
}

export default function PickStep(props: PickStepProps) {
  const { lift, kg, athlete, supported, opening, canResume, linked, saved } = props;
  const { onLift, onKg, onAthlete, onFile, onResume } = props;
  const badKg = kg.trim() !== '' && readKg(kg) === null;
  return (
    <>
      <p className="text-base text-muted">
        Sube un video de tu serie y te lo regreso con el trazo de la barra, tu cuerpo dibujado y qué
        mejorar. El video no sale de tu teléfono; solo se guardan las medidas. Si le pides ayuda a la
        IA, le llegan unas imágenes.
      </p>
      {saved > 0 && !linked && (
        <Link
          href="/entreno/tecnica/analisis"
          className="flex min-h-12 items-center gap-2 rounded-md border border-border bg-surface px-3 text-base font-semibold text-text"
        >
          <span className="min-w-0 flex-1">Tus análisis</span>
          <span className="text-sm font-normal text-muted">{count(saved, 'guardado', 'guardados')}</span>
          <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted" />
        </Link>
      )}
      {linked ? (
        <p className="text-base font-semibold text-text">
          Tu serie: {LIFTS.find(({ value }) => value === lift)!.label.toLowerCase()} con {num(readKg(kg) ?? 0)} kg
        </p>
      ) : (
        <Choices label="Levantamiento" options={LIFTS} selected={lift} onSelect={onLift} />
      )}
      {/* A la vista: de esto depende lo que se dice de su arranque. */}
      {lift === 'deadlift' && (
        <Choices
          label="Estilo"
          options={STYLES}
          selected={athlete.style}
          onSelect={(style) => onAthlete({ style })}
        />
      )}
      {!linked && (
        <div>
          <label className={LABEL}>
            Kilos en la barra (opcional)
            <input
              name="kilos"
              enterKeyHint="done"
              onKeyDown={closeKeyboard}
              aria-describedby="kilos-error"
              inputMode="decimal"
              autoComplete="off"
              maxLength={6}
              value={kg}
              aria-invalid={badKg}
              onChange={(event) => onKg(event.target.value)}
              className={FIELD}
            />
          </label>
          <p id="kilos-error" aria-live="polite" className="text-sm text-danger">
            {badKg && 'Escribe un número de hasta 1,000, como 82.5. Si no, se analiza sin kilos.'}
          </p>
        </div>
      )}
      <AthleteForm lift={lift} athlete={athlete} onChange={onAthlete} />
      <section aria-label="Para que salga bien">
        <h2 className="text-base font-semibold text-text">Para que salga bien</h2>
        <ul className="mt-1 list-disc pl-5 text-base text-muted">
          {TIPS.map((tip) => (
            <li key={tip}>{tip}</li>
          ))}
        </ul>
      </section>
      {supported === false ? (
        <p role="alert" className="text-base text-text">
          Este navegador no puede analizar videos. En iPhone necesitas iOS 16.4 o más nuevo.
        </p>
      ) : (
        <label
          className={`${PRIMARY} cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent ${opening ? 'opacity-50' : ''}`}
        >
          <Video aria-hidden="true" className="h-5 w-5 shrink-0" />
          <span role="status">{opening ? 'Abriendo tu video…' : 'Elegir video'}</span>
          <input
            type="file"
            accept="video/*"
            disabled={opening}
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              // Vacío otra vez: así se puede escoger el mismo video.
              event.target.value = '';
              if (file) onFile(file);
            }}
          />
        </label>
      )}
      {canResume && !opening && (
        <button type="button" onClick={onResume} className={SECONDARY}>
          Seguir con el mismo video
        </button>
      )}
    </>
  );
}
