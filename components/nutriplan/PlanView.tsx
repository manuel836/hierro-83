'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { num } from '../../lib/format';
import { describePlan } from '../../lib/nutriplan/plan';
import type { NutriPlanView } from '../../lib/nutriplan/store';
import ExplainPlan from '../ai/ExplainPlan';
import { rememberMenu } from './NoMenuCard';
import PlanDetails, { longDate } from './PlanDetails';

const PRIMARY =
  'flex h-14 w-full items-center justify-center gap-2 rounded-md bg-accent px-5 text-base font-semibold text-on-accent';
const SECONDARY =
  'flex h-12 w-full items-center justify-center rounded-md bg-surface-muted px-5 text-sm font-semibold text-text';
const ROUND =
  'flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-surface-muted text-text';

/** El plan vigente, explicado con sus metas de hoy. */
export default function PlanView({ plan, today }: { plan: NutriPlanView; today: string }) {
  const router = useRouter();
  const [leaving, setLeaving] = useState<'no' | 'asking' | 'sending' | 'failed'>('no');
  const { answers, state, targets } = plan;
  const described = describePlan(answers, state, targets, today);
  const pause = state.break;
  const noMenu = Boolean(answers.noMenu);

  useEffect(() => rememberMenu(noMenu), [noMenu]);

  async function leave() {
    setLeaving('sending');
    const res = await fetch('/api/nutrition/plan', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ planId: plan.id }),
    }).catch(() => null);
    if (res?.ok) {
      rememberMenu(false);
      router.push('/nutricion');
    } else setLeaving('failed');
  }

  return (
    <>
      <div className="flex items-center gap-3">
        <Link href="/nutricion" aria-label="Volver a nutrición" className={ROUND}>
          <ArrowLeft aria-hidden="true" className="h-5 w-5" />
        </Link>
        <h1 className="min-w-0 flex-1 text-3xl font-extrabold text-text">Tu plan</h1>
      </div>

      {pause && (
        <p role="note" className="rounded-lg border border-border bg-surface p-4 text-sm text-text">
          <span className="font-semibold">
            Descanso de dieta {pause.until < today ? 'que terminaba' : 'hasta'} el{' '}
            {longDate(pause.until, today)}.
          </span>{' '}
          Comes lo que gastas.
          {answers.tracking !== 'portions' &&
            ` Después vuelves a ${num(pause.resume.default.kcal, 0)} kcal.`}
        </p>
      )}

      {/* A eso se viene casi siempre; los porqués se leen una vez. */}
      {!noMenu && (
        <Link href="/nutricion/menu" className={PRIMARY}>
          Ver mi menú
        </Link>
      )}

      <ExplainPlan />

      <PlanDetails
        plan={described}
        tracking={answers.tracking}
        goalWeightKg={answers.goalWeightKg}
        today={today}
      />

      {noMenu && (
        <Link href="/nutricion" className={PRIMARY}>
          Ir a mi diario
        </Link>
      )}
      <Link href="/nutricion/plan?rehacer=1" className={SECONDARY}>
        Rehacer mi plan
      </Link>
      {leaving === 'no' ? (
        <button
          type="button"
          onClick={() => setLeaving('asking')}
          className="h-12 text-sm font-semibold text-muted"
        >
          Dejar este plan
        </button>
      ) : (
        <div role="alert" className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4">
          <p className="text-base text-text">
            Dejas de ver {noMenu ? '' : 'el menú y '}las revisiones. Tus metas del diario se quedan como están.
          </p>
          {leaving === 'failed' && (
            <p className="text-sm text-danger">No se pudo guardar. Inténtalo de nuevo.</p>
          )}
          <button
            type="button"
            onClick={() => void leave()}
            disabled={leaving === 'sending'}
            className={PRIMARY}
          >
            {leaving === 'sending' ? 'Guardando…' : 'Sí, dejar el plan'}
          </button>
          <button type="button" onClick={() => setLeaving('no')} className={SECONDARY}>
            Seguir con mi plan
          </button>
        </div>
      )}
      <p className="text-xs text-muted">
        Guía general de alimentación, no consejo médico. Si te sientes mal, detente y consulta.
      </p>
    </>
  );
}
