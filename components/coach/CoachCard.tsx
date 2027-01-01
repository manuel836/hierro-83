'use client';

import { ChevronRight, MessageSquare } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { MyCoach } from '../../lib/coach/types';
import { send } from './api';
import { unread } from './seen';
import { CARD, PRIMARY, SECONDARY } from './ui';

export interface CoachNews {
  name: string;
  checkIn: boolean;
  message: boolean;
  review: boolean;
  routine: boolean;
}

/** Lo pendiente con su coach. La mayoría no tiene: mientras carga o si falla, nada. */
export function useCoachNews(): CoachNews | null {
  const [news, setNews] = useState<CoachNews | null>(null);
  useEffect(() => {
    let gone = false;
    void send<MyCoach>('/api/coach/mine').then(({ ok, data }) => {
      if (gone || !ok || !data?.coach) return;
      const checkIn = Boolean(data.checkIn && !data.checkIn.answers);
      const { message, review } = unread({ messages: data.messages ?? [], reviews: data.reviews ?? [] });
      const routine = Boolean(data.routine);
      if (checkIn || message || review || routine) setNews({ name: data.coach.name, checkIn, message, review, routine });
    });
    return () => {
      gone = true;
    };
  }, []);
  return news;
}

export default function CoachCard({ news }: { news: CoachNews | null }) {
  if (!news) return null;
  return (
    <section aria-label="Tu coach" className={`${CARD} border-accent`}>
      {news.routine && (
        <>
          <h2 className="break-words text-base font-bold text-text">{news.name} te mandó una rutina</h2>
          <Link href="/ajustes/coach" className={news.checkIn ? SECONDARY : PRIMARY}>
            Verla
          </Link>
        </>
      )}
      {news.checkIn && (
        <>
          <h2 className="break-words text-base font-bold text-text">{news.name} quiere saber cómo te fue</h2>
          <Link href="/ajustes/coach" className={PRIMARY}>
            Contestar
          </Link>
        </>
      )}
      {(news.message || news.review) && (
        <Link href="/ajustes/coach" className="flex min-h-12 items-center gap-3 text-sm font-semibold text-text">
          <MessageSquare aria-hidden="true" className="h-5 w-5 shrink-0 text-accent" />
          <span className="min-w-0 flex-1 break-words">{news.message ? `Tienes un mensaje de ${news.name}` : `${news.name} revisó tu entreno`}</span>
          <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted" />
        </Link>
      )}
    </section>
  );
}
