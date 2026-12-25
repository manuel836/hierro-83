import { ChevronRight, ClipboardCheck, Utensils } from 'lucide-react';
import Link from 'next/link';
import type { NutriPlanView, NutriReviewSummary } from '../../lib/nutriplan/store';

const ROW = 'flex min-h-[5.25rem] items-center gap-4 p-4';
const ICON = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-accent-soft text-accent';
const FOOT = 'flex min-h-12 items-center justify-center px-2 text-center text-sm font-semibold text-accent';

/** Aviso de que toca revisar el plan de alimentación, o de que faltó decidir. */
export function NutriReviewBanner({ review }: { review: NutriReviewSummary | null }) {
  if (review?.status !== 'questions' && review?.status !== 'suggestions') return null;
  const pending = review.status === 'suggestions';
  return (
    <Link href="/nutricion/revision" className="flex items-center gap-4 rounded-lg border border-accent bg-surface p-4">
      <span className={ICON}>
        <ClipboardCheck aria-hidden="true" className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-bold text-text">
          {pending ? 'Tienes ajustes por decidir' : '¿Cómo te fue con la comida esta semana?'}
        </span>
        <span className="block text-sm text-muted">
          {pending ? 'Elige qué cambia en tu plan' : 'Contesta en un minuto y ajusto tu plan'}
        </span>
      </span>
      <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted" />
    </Link>
  );
}

/** Entrada al plan de alimentación desde Nutrición. */
export default function PlanCard({ plan }: { plan: NutriPlanView | null }) {
  return (
    <div className="flex flex-col gap-2">
      {plan && <NutriReviewBanner review={plan.review} />}
      <section aria-label="Plan de alimentación" className="rounded-lg border border-border bg-surface">
        <Link href={plan ? '/nutricion/menu' : '/nutricion/plan'} className={ROW}>
          <span className={ICON}>
            <Utensils aria-hidden="true" className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-base font-bold text-text">
              {plan ? 'Tu menú de hoy' : 'Crea tu plan de alimentación'}
            </span>
            <span className="block text-sm text-muted">
              {plan ? 'Qué y cuánto comer en cada comida' : 'Cuánto comer, con menús y porqués'}
            </span>
          </span>
          <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted" />
        </Link>
        {plan && (
          <div className="grid grid-cols-3 divide-x divide-border border-t border-border">
            <Link href="/nutricion/super" className={FOOT}>
              Lista del súper
            </Link>
            <Link href="/nutricion/cocina" className={FOOT}>
              Cocina de la semana
            </Link>
            <Link href="/nutricion/plan" className={FOOT}>
              Mi plan
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}
