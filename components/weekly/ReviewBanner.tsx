import { ChevronRight, ClipboardCheck } from 'lucide-react';
import Link from 'next/link';
import { isOpen } from '../../lib/weekly/due';
import type { Area, WeekBrief } from '../../lib/weekly/types';

const WHAT: Record<Area, string> = { training: 'tu rutina', nutrition: 'tu plan de comida' };

interface ReviewBannerProps {
  review: WeekBrief | null | undefined;
  /** Solo sale si la revisión incluye esta parte. */
  area?: Area;
  /** Dentro de otra tarjeta: sin su borde. */
  flat?: boolean;
}

/** Aviso de que toca la revisión de la semana, o de que faltó decidirla. */
export default function ReviewBanner({ review, area, flat = false }: ReviewBannerProps) {
  if (!review || !isOpen(review.status) || (area && !review.areas.includes(area))) return null;
  const pending = review.status === 'suggestions';
  const what = review.areas.length > 1 ? 'tu rutina y tu comida' : WHAT[review.areas[0]];
  return (
    <Link
      href="/revision"
      className={`flex items-center gap-4 p-4 ${flat ? '' : 'rounded-lg border border-accent bg-surface'}`}
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-accent-soft text-accent">
        <ClipboardCheck aria-hidden="true" className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-bold text-text">
          {pending ? 'Tienes ajustes por decidir' : '¿Cómo te fue esta semana?'}
        </span>
        <span className="block text-sm text-muted">
          {pending ? `Elige qué cambia en ${what}` : `Contesta y ajusto ${what}`}
        </span>
      </span>
      <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted" />
    </Link>
  );
}
