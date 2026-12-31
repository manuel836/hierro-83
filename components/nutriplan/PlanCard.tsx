import { ChevronRight, Utensils } from 'lucide-react';
import Link from 'next/link';
import { useEffect } from 'react';
import type { NutriPlanView } from '../../lib/nutriplan/store';
import type { WeekBrief } from '../../lib/weekly/types';
import NewQuestion from './NewQuestion';
import ReviewBanner from '../weekly/ReviewBanner';
import { rememberMenu } from './NoMenuCard';

const ROW = 'flex min-h-[5.25rem] items-center gap-4 p-4';
const ICON = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-accent-soft text-accent';
const FOOT = 'flex min-h-12 items-center justify-center px-2 text-center text-sm font-semibold text-accent';

/** Entrada al plan de alimentación desde Nutrición. */
export default function PlanCard({ plan, review }: { plan: NutriPlanView | null; review: WeekBrief | null }) {
  const noMenu = Boolean(plan?.answers.noMenu);
  const menu = plan && !noMenu;

  useEffect(() => {
    if (plan) rememberMenu(noMenu);
  }, [plan, noMenu]);

  return (
    <div className="flex flex-col gap-2">
      {plan && <NewQuestion plan={plan} />}
      {plan && <ReviewBanner review={review} area="nutrition" />}
      <section aria-label="Plan de alimentación" className="rounded-lg border border-border bg-surface">
        <Link href={menu ? '/nutricion/menu' : '/nutricion/plan'} className={ROW}>
          <span className={ICON}>
            <Utensils aria-hidden="true" className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-base font-bold text-text">
              {menu ? 'Tu menú de hoy' : plan ? 'Tu plan de alimentación' : 'Crea tu plan de alimentación'}
            </span>
            <span className="block text-sm text-muted">
              {menu
                ? 'Qué y cuánto comer en cada comida'
                : plan
                  ? 'Tus metas del día; tú eliges los alimentos'
                  : 'Cuánto comer, con menús y porqués'}
            </span>
          </span>
          <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted" />
        </Link>
        {menu && (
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
