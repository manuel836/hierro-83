'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { TargetsByDay } from '../../lib/foods/store';
import { num } from '../../lib/format';
import { toAnswers, type Draft } from '../../lib/nutriplan/draft';
import { methodBlock, METHODS } from '../../lib/nutriplan/methods';
import { buildNutriPlan } from '../../lib/nutriplan/plan';
import { START_ERRORS } from '../../lib/nutriplan/safety';
import type { NutriStart } from '../../lib/nutriplan/store';
import { rememberPortions } from '../../lib/nutriplan/portions';
import type { NutriAnswers } from '../../lib/nutriplan/types';
import PlanDetails from './PlanDetails';
import { StudyLinks } from './SafetyStep';

const PRIMARY =
  'flex h-14 w-full items-center justify-center gap-2 rounded-md bg-accent px-5 text-base font-semibold text-on-accent disabled:opacity-50';
const SECONDARY =
  'flex h-12 w-full items-center justify-center rounded-md bg-surface-muted px-5 text-sm font-semibold text-text';
const CARD = 'rounded-lg border border-border bg-surface p-4';

const SAVE_ERRORS: Record<string, string> = {
  unauthorized: 'Entra con tu correo para guardar el plan. Tus respuestas se conservan.',
};

const sameTargets = (a: TargetsByDay, b: TargetsByDay) =>
  (['default', 'training', 'rest'] as const).every((day) =>
    (['kcal', 'proteinG', 'carbsG', 'fatG'] as const).every((key) => a[day][key] === b[day][key]),
  );

interface PlanProposalProps {
  draft: Draft;
  start: NutriStart | null;
  today: string;
  heading: (text: string, help?: string) => React.ReactNode;
  onDone: () => void;
}

/** El plan propuesto, sus porqués y el botón para empezarlo. */
export default function PlanProposal({ draft, start, today, heading, onDone }: PlanProposalProps) {
  const [saving, setSaving] = useState(false);
  /** El mismo id al reintentar: si la primera sí se guardó, no crea otro. */
  const requestId = useRef('');
  const [error, setError] = useState('');
  const [replacing, setReplacing] = useState(false);

  const answers = toAnswers(draft);
  const key = JSON.stringify(answers);
  const measured = start?.measured ?? null;
  const plan = useMemo(() => {
    try {
      return buildNutriPlan(JSON.parse(key) as NutriAnswers, { today, measured });
    } catch (e) {
      return e instanceof Error ? e.message : 'server_error';
    }
  }, [key, today, measured]);

  useEffect(() => {
    // Otras respuestas son otro plan.
    requestId.current = crypto.randomUUID();
  }, [key]);

  if (typeof plan === 'string') {
    const known = START_ERRORS[plan];
    return (
      <>
        {heading('No pude armar tu plan')}
        <p role="alert" className="text-base text-text">
          {known?.text ?? 'Regresa y revisa tus respuestas.'}
        </p>
        {known && <StudyLinks ids={known.evidence} />}
      </>
    );
  }

  // Al cambiar la dieta, la forma de comer elegida puede dejar de valer.
  const blocked =
    draft.method &&
    (methodBlock(draft.method, answers) ??
      (answers.noMenu && draft.method === 'structured' ? 'Tu plan va sin menú.' : null));
  const notices = blocked
    ? [`Usé la forma «${METHODS.flexible.name}» y no «${METHODS[draft.method!].name}». ${blocked}`]
    : [];
  const current = start?.currentTargets;

  async function save(replace: boolean) {
    setError('');
    setSaving(true);
    try {
      const res = await fetch('/api/nutrition/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: requestId.current, answers, startedOn: today, replace }),
      });
      const body = (await res.json().catch(() => ({}))) as { plan?: unknown; error?: string };
      if (res.ok && body.plan) {
        // Nutrición pinta primero lo que recuerda: que ni un momento enseñe calorías a quien ya no quiere verlas.
        rememberPortions(answers.tracking === 'portions');
        onDone();
        return;
      }
      if (body.error === 'active_plan_exists') setReplacing(true);
      else {
        const code = res.status === 401 ? 'unauthorized' : (body.error ?? '');
        setError(
          SAVE_ERRORS[code] ??
            START_ERRORS[code]?.text ??
            'No se pudo guardar. Inténtalo de nuevo.',
        );
      }
    } catch {
      setError('Sin conexión. Tus respuestas siguen aquí; inténtalo de nuevo.');
    }
    setSaving(false);
  }

  return (
    <>
      {heading('Tu plan está listo')}
      <PlanDetails
        plan={plan}
        tracking={answers.tracking}
        goalWeightKg={answers.goalWeightKg}
        today={today}
        notices={notices}
      />

      <p className="text-sm text-muted">
        Cada semana te haré unas preguntas para ajustar tu plan. Tú decides qué cambia.
      </p>

      {current && !sameTargets(current, plan.targets) && (
        <p className={`${CARD} text-sm text-text`}>
          {answers.tracking === 'portions'
            ? 'Tus metas de ahora se cambian por las de este plan.'
            : `Tus metas de ahora (${num(current.default.kcal, 0)} kcal · P ${num(current.default.proteinG, 0)} g) se cambian por estas.`}
        </p>
      )}

      {replacing ? (
        <div role="alert" className={`${CARD} flex flex-col gap-3`}>
          <p className="text-base text-text">
            Ya tienes un plan activo. Si empiezas este, el otro se archiva.
          </p>
          <button type="button" onClick={() => void save(true)} disabled={saving} className={PRIMARY}>
            {saving ? 'Guardando…' : 'Archivar el otro y empezar'}
          </button>
          <button type="button" onClick={() => setReplacing(false)} className={SECONDARY}>
            Seguir con el que tengo
          </button>
        </div>
      ) : null}
      <p className="text-xs text-muted">
        Guía general de alimentación, no consejo médico. Si te sientes mal, detente y consulta.
      </p>
      {!replacing && (
        <div className="sticky bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-[11] flex flex-col gap-2 bg-bg py-2">
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <button type="button" onClick={() => void save(false)} disabled={saving} className={PRIMARY}>
            {saving ? 'Guardando…' : 'Empezar este plan'}
          </button>
        </div>
      )}
    </>
  );
}
