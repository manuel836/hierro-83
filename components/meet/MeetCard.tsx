'use client';

import { ChevronRight, Trophy } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { stageOf } from '../../lib/meet/day';
import { readMeet } from '../../lib/meet/phone';
import type { Meet } from '../../lib/meet/types';
import { daysBetween } from '../../lib/stats/calendar';

/** Desde cuándo se recuerda: es la puesta a punto. */
const NEAR_DAYS = 14;

function message(meet: Meet | null, date: string | null, today: string): { title: string; text: string } | null {
  if (meet?.started && !meet.saved) {
    return stageOf(meet).name === 'end'
      ? { title: 'Guarda tu competencia', text: 'Tu resultado todavía no está en tu historial.' }
      : { title: 'Sigue tu competencia', text: 'Ahí está qué peso pedir y a qué hora te toca.' };
  }
  // Un plan de una fecha que ya pasó no tapa la que sigue.
  const own = meet && !meet.saved && meet.date && meet.date >= today ? meet.date : null;
  const when = own ?? date;
  if (!when || (meet?.saved && meet.date === when)) return null;
  const days = daysBetween(today, when);
  if (days < 0 || days > NEAR_DAYS) return null;
  return {
    title: days === 0 ? 'Hoy compites' : days === 1 ? 'Mañana compites' : `Compites en ${days} días`,
    text: 'Revisa tus tres intentos y a qué hora calentar.',
  };
}

/** En Hoy, cuando se acerca la fecha o hay una competencia a medias. `date`: la de su programa. */
export default function MeetCard({ date, today }: { date: string | null; today: string }) {
  const [meet, setMeet] = useState<Meet | null>(null);
  useEffect(() => setMeet(readMeet()), []);
  const said = message(meet, date, today);
  if (!said) return null;
  return (
    <Link href="/entreno/competencia" className="flex items-center gap-3 rounded-lg border border-border bg-surface p-4">
      <Trophy aria-hidden="true" className="h-6 w-6 shrink-0 text-accent" />
      <span className="min-w-0 flex-1">
        <span className="block text-base font-bold text-text">{said.title}</span>
        <span className="block text-sm text-muted">{said.text}</span>
      </span>
      <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-accent" />
    </Link>
  );
}
