'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import PlanView from '../../../../components/nutriplan/PlanView';
import Questionnaire from '../../../../components/nutriplan/Questionnaire';
import type { NutriPlanView, NutriStart } from '../../../../lib/nutriplan/store';
import { todayLocal } from '../../../../lib/programs/format';

interface Loaded {
  plan: NutriPlanView | null;
  start: NutriStart | null;
}

const EMPTY: Loaded = { plan: null, start: null };

function Skeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-5">
      <span className="sr-only">Cargando…</span>
      <div className="h-12 animate-pulse rounded-lg bg-surface-muted" />
      <div className="h-20 animate-pulse rounded-lg bg-surface-muted" />
      <div className="h-80 animate-pulse rounded-lg bg-surface-muted" />
    </div>
  );
}

function Content() {
  const redo = useSearchParams().has('rehacer');
  const [data, setData] = useState<Loaded | null>(null);

  useEffect(() => {
    let cancelled = false;
    // Sin sesión o sin red el cuestionario funciona igual, desde cero.
    void fetch('/api/nutrition/plan', { signal: AbortSignal.timeout(8000) })
      .then((res) => (res.ok ? (res.json() as Promise<Loaded>) : EMPTY))
      .catch(() => EMPTY)
      .then((body) => {
        if (!cancelled) setData(body);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!data) return <Skeleton />;
  if (data.plan && !redo) return <PlanView plan={data.plan} today={todayLocal()} />;
  return <Questionnaire start={data.start} redo={redo} active={data.plan?.answers ?? null} />;
}

/** Plan de alimentación: el vigente o el cuestionario para armarlo. */
export default function NutriPlanPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-5 bg-bg p-4">
      <Suspense fallback={<Skeleton />}>
        <Content />
      </Suspense>
    </main>
  );
}
