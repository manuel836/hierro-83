'use client';

import { useRef, useState } from 'react';
import { softened } from '../../lib/nutriplan/draft';
import { rememberPortions } from '../../lib/nutriplan/portions';
import type { NutriAnswers } from '../../lib/nutriplan/types';
import { SECONDARY } from './Field';

interface SoftenPlanProps {
  /** Respuestas del plan que ya tiene; null si no hay uno activo. */
  active: NutriAnswers | null;
  today: string;
  /** Ya se cambió: no se vuelve a ofrecer. */
  onDone: () => void;
}

/**
 * Cuando ya no se le puede armar otro plan, el que tiene puede seguir con números y recorte. Aquí se
 * los quita. Solo dejar el plan no basta: el diario le enseñaría calorías.
 */
export default function SoftenPlan({ active, today, onDone }: SoftenPlanProps) {
  const [state, setState] = useState<'ask' | 'sending' | 'done' | 'failed'>('ask');
  const requestId = useRef('');
  const answers = active && softened(active);

  async function soften() {
    setState('sending');
    requestId.current ||= crypto.randomUUID();
    const res = await fetch('/api/nutrition/plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: requestId.current, answers, startedOn: today, replace: true }),
    }).catch(() => null);
    setState(res?.ok ? 'done' : 'failed');
    if (!res?.ok) return;
    // Que Nutrición no pinte ni un momento las calorías de antes.
    rememberPortions(true);
    onDone();
  }

  if (state === 'done') {
    return (
      <p role="status" className="rounded-lg border border-border bg-surface p-4 text-base text-text">
        Listo: tu plan va por porciones, sin números y sin recortar comida.
      </p>
    );
  }
  if (!answers) return null;
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4">
      <p className="text-base text-text">
        Ya tienes un plan. ¿Le quito los números y el recorte de comida mientras consultas?
      </p>
      {state === 'failed' && (
        <p role="alert" className="text-sm text-danger">
          No se pudo guardar. Inténtalo de nuevo.
        </p>
      )}
      <button type="button" onClick={() => void soften()} disabled={state === 'sending'} className={SECONDARY}>
        {state === 'sending' ? 'Guardando…' : 'Sí, quitarlos de mi plan'}
      </button>
    </div>
  );
}
