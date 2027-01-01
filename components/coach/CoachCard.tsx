'use client';

import { ChevronRight, MessageSquare } from 'lucide-react';
import Link from 'next/link';
import { useLayoutEffect, useState } from 'react';
import type { MyCoach } from '../../lib/coach/types';
import { dropView, keepView, readView, viewOwner } from '../../lib/offline/view';
import { send } from './api';
import { unread } from './seen';
import { PRIMARY, SECONDARY } from './ui';

export interface CoachNews {
  name: string;
  checkIn: boolean;
  message: boolean;
  review: boolean;
  routine: boolean;
}

const VIEW = 'avisos-coach';

function newsOf(data: MyCoach): CoachNews | null {
  if (!data.coach) return null;
  const checkIn = Boolean(data.checkIn && !data.checkIn.answers);
  const { message, review } = unread({ messages: data.messages ?? [], reviews: data.reviews ?? [] });
  const routine = Boolean(data.routine);
  return checkIn || message || review || routine ? { name: data.coach.name, checkIn, message, review, routine } : null;
}

/** Recuerda qué falta, sin lo que se escribieron: así Hoy abre con el aviso en su lugar. */
export function keepNews(data: MyCoach, owner: string | null): CoachNews | null {
  const news = newsOf(data);
  keepView(VIEW, news, owner);
  return news;
}

/** Ya contestó: el aviso no vuelve a salir aunque lo de ahora no llegue. */
export const forgetNews = () => dropView(VIEW);

/** Lo pendiente con su coach: lo último que se supo y, al contestar el servidor, lo de ahora. */
export function useCoachNews(): CoachNews | null {
  const [news, setNews] = useState<CoachNews | null>(null);
  useLayoutEffect(() => {
    let gone = false;
    const owner = viewOwner();
    setNews(readView<CoachNews>(VIEW));
    void send<MyCoach>('/api/coach/mine').then(({ ok, status, data }) => {
      if (gone) return;
      if (ok && data) setNews(keepNews(data, owner));
      else if (status === 401 || status === 403) setNews(null);
    });
    return () => {
      gone = true;
    };
  }, []);
  return news;
}

/** Va dentro de la tarjeta de avisos de Hoy. */
export default function CoachCard({ news }: { news: CoachNews | null }) {
  if (!news) return null;
  return (
    <section aria-label="Tu coach" className="flex flex-col gap-3 p-4">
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
