'use client';

import { Play } from 'lucide-react';
import Link from 'next/link';
import { WEEKDAY_NAMES } from '../lib/planner/focus';
import type { ActiveProgram } from '../lib/programs/store';
import { useOpenWorkout } from './session/useOpenWorkout';

interface ProgramCardProps {
  program: ActiveProgram;
  onStart: () => void;
  busy?: boolean;
  /** Sin fondo destacado, cuando la pantalla ya destaca otra cosa. */
  plain?: boolean;
}

/** Programa activo: avance y el siguiente día por entrenar. */
export default function ProgramCard({ program, onStart, busy, plain }: ProgramCardProps) {
  const { finishedDay } = useOpenWorkout();
  const next = program.nextDay;
  // Terminado aquí: esto que se ve es de antes de que el servidor lo supiera.
  const finished = next !== null && finishedDay(next.id);
  const week = next?.week ?? program.weeks;
  const weekday = next && program.config?.weekdays?.[next.day - 1];
  return (
    <section
      aria-label={`Programa activo: ${program.name}`}
      className={`flex flex-col gap-3 rounded-lg p-5 ${
        plain ? 'border border-border bg-surface' : 'bg-accent-soft'
      }`}
    >
      <div className="flex flex-col gap-1">
        <p className="break-words text-sm font-semibold text-accent">{program.name}</p>
        <h2 className="break-words text-xl font-bold text-text">
          {next
            ? `${finished ? 'Terminaste' : next.status === 'in_progress' ? 'En curso' : 'Sigue'}: ${next.title}`
            : 'Completaste todos los días'}
        </h2>
        <p className="text-sm text-muted">
          Semana {week} de {program.weeks}
          {next && ` · ${typeof weekday === 'number' ? WEEKDAY_NAMES[weekday] : `Día ${next.day}`}`} · {program.doneDays} de {program.totalDays}{' '}
          {program.totalDays === 1 ? 'día' : 'días'}
        </p>
      </div>
      {finished && (
        <p className="text-base text-muted">
          Ya quedó guardado. Lo que sigue aparece en cuanto haya señal.
        </p>
      )}
      {next && !finished && (next.prescription.length > 0 || next.status === 'in_progress') && (
        <button
          type="button"
          onClick={onStart}
          disabled={busy}
          className="flex h-14 items-center justify-center gap-2 rounded-md bg-accent px-4 text-base font-semibold text-on-accent disabled:opacity-50"
        >
          <Play aria-hidden="true" className="h-5 w-5 shrink-0" />
          {next.status === 'in_progress'
            ? 'Continuar entreno del programa'
            : 'Empezar entreno del programa'}
        </button>
      )}
      <Link
        href={`/programas/${program.id}`}
        className="flex h-12 items-center justify-center text-sm font-semibold text-accent"
      >
        {next ? 'Ver programa' : 'Cerrar ciclo'}
      </Link>
    </section>
  );
}
