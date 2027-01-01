'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { TitleBar } from '../../components/BackButton';
import { useLoad } from '../../components/coach/api';
import CodeCard from '../../components/coach/CodeCard';
import { CARD, PAGE, Waiting } from '../../components/coach/ui';
import type { AthleteRow } from '../../lib/coach/types';

function stateOf({ day, state }: AthleteRow): string {
  if (state === 'answered') return 'Contestó';
  if (state === 'open') return 'Le toca contestar';
  if (state === 'missed') return 'No contestó';
  return day === null ? 'Sin check-in' : 'Aún no le toca';
}

/** Mis atletas: el código para conectar y cómo va cada quien. */
export default function CoachPage() {
  const { status, data, retry } = useLoad<{ clients: AthleteRow[] }>('/api/coach/clients');

  return (
    <main className={PAGE}>
      <TitleBar href="/ajustes" label="Volver a Ajustes">
        Mis atletas
      </TitleBar>
      {!data ? (
        <Waiting status={status} onRetry={retry} />
      ) : (
        <>
          <CodeCard />
          {data.clients.length === 0 ? (
            <section aria-label="Cómo empezar" className={CARD}>
              <h2 className="text-lg font-bold text-text">Todavía no tienes atletas</h2>
              <ol className="list-decimal pl-5 text-sm text-text">
                <li>Tu atleta crea su cuenta.</li>
                <li>Escribe tu código en Ajustes → Mi coach.</li>
                <li>Tú eliges qué día contesta su check-in.</li>
              </ol>
            </section>
          ) : (
            <ul aria-label="Atletas" className="flex flex-col gap-2">
              {data.clients.map((athlete) => (
                <li key={athlete.clientId}>
                  <Link
                    href={`/coach/${athlete.clientId}`}
                    className="flex min-h-16 items-center gap-3 rounded-lg border border-border bg-surface p-4"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-base font-semibold text-text">
                        {athlete.name || athlete.email}
                      </span>
                      <span className="block text-sm text-muted">{stateOf(athlete)}</span>
                    </span>
                    <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </main>
  );
}
