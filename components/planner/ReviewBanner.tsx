import { ChevronRight, ClipboardCheck } from 'lucide-react';
import Link from 'next/link';
import type { ReviewState } from '../../lib/planner/store';

interface ReviewBannerProps {
  programId: string;
  review: Pick<ReviewState, 'status' | 'week'> | null;
}

/** Aviso de que toca la revisión semanal, o de que faltó decidirla. */
export default function ReviewBanner({ programId, review }: ReviewBannerProps) {
  if (review?.status !== 'questions' && review?.status !== 'suggestions') return null;
  const pending = review.status === 'suggestions';
  return (
    <Link
      href={`/programas/${programId}/revision`}
      className="flex items-center gap-4 rounded-lg border border-accent bg-surface p-4"
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-accent-soft text-accent">
        <ClipboardCheck aria-hidden="true" className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-bold text-text">
          {pending ? 'Tienes ajustes por decidir' : `¿Cómo te fue en la semana ${review.week}?`}
        </span>
        <span className="block text-sm text-muted">
          {pending
            ? 'Elige qué cambia en tus próximos entrenos'
            : 'Contesta en un minuto y ajusto tu rutina'}
        </span>
      </span>
      <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted" />
    </Link>
  );
}
