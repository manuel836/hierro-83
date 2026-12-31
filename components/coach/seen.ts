import type { MyCoach } from '../../lib/coach/types';

const KEY = 'h83-coach-visto';

type News = Pick<MyCoach, 'messages' | 'reviews'>;

const newest = (list: { at: string }[]) => list.reduce((last, { at }) => (at > last ? at : last), '');
const written = ({ messages }: News) => messages.filter(({ mine }) => !mine);

/** Lo que su coach escribió desde la última vez que abrió Mi coach. */
export function unread(news: News): { message: boolean; review: boolean } {
  try {
    const seen = localStorage.getItem(KEY) ?? '';
    return { message: newest(written(news)) > seen, review: newest(news.reviews) > seen };
  } catch {
    return { message: false, review: false };
  }
}

export function markSeen(news: News): void {
  const at = newest([...written(news), ...news.reviews]);
  if (!at) return;
  try {
    localStorage.setItem(KEY, at);
  } catch {
    // Modo privado: el aviso vuelve a salir.
  }
}
