import { Play } from 'lucide-react';
import Link from 'next/link';
import type { ActiveProgram } from '../lib/programs/store';

interface ProgramCardProps {
  program: ActiveProgram;
  onStart: () => void;
  busy?: boolean;
  /** Sin fondo destacado, cuando la pantalla ya destaca otra cosa. */
  plain?: boolean;
}

/** Programa activo: avance y el siguiente día por entrenar. */
export default function ProgramCard({ program, onStart, busy, plain }: ProgramCardProps) {
  const next = program.nextDay;
  const week = next?.week ?? program.weeks;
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
            ? `${next.status === 'in_progress' ? 'En curso' : 'Sigue'}: ${next.title}`
            : 'Completaste todos los días'}
        </h2>
        <p className="text-sm text-muted">
          Semana {week} de {program.weeks}
          {next && ` · Día ${next.day}`} · {program.doneDays} de {program.totalDays}{' '}
          {program.totalDays === 1 ? 'día' : 'días'}
        </p>
      </div>
      {next && (next.prescription.length > 0 || next.status === 'in_progress') && (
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
