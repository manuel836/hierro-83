import Link from 'next/link';
import type { ActiveProgram } from '../lib/programs/store';

interface ProgramCardProps {
  program: ActiveProgram;
  onStart: () => void;
  busy?: boolean;
}

/** Programa activo: avance y el siguiente día por entrenar. */
export default function ProgramCard({ program, onStart, busy }: ProgramCardProps) {
  const next = program.nextDay;
  const week = next?.week ?? program.weeks;
  return (
    <section
      aria-label={`Programa activo: ${program.name}`}
      className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4"
    >
      <div className="flex flex-col gap-1">
        <p className="text-sm font-semibold text-muted">{program.name}</p>
        <h2 className="break-words text-lg font-semibold text-text">
          {next
            ? `Hoy toca: Semana ${next.week} · Día ${next.day} — ${next.title}`
            : 'Completaste todos los días'}
        </h2>
        <p className="text-sm text-muted">
          Semana {week} de {program.weeks} · {program.doneDays} de{' '}
          {program.totalDays} días
        </p>
      </div>
      {next && (next.prescription.length > 0 || next.status === 'in_progress') && (
        <button
          type="button"
          onClick={onStart}
          disabled={busy}
          className="h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
        >
          {next.status === 'in_progress'
            ? 'Continuar entreno del programa'
            : 'Empezar entreno del programa'}
        </button>
      )}
      <Link
        href={`/programas/${program.id}`}
        className="flex h-12 items-center justify-center rounded-md border border-border bg-surface px-5 text-sm font-semibold text-text"
      >
        {next ? 'Ver programa' : 'Cerrar ciclo'}
      </Link>
    </section>
  );
}
