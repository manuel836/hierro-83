'use client';

import { goalAdvice } from '../../lib/nutriplan/body';
import { toAnswers, type Draft } from '../../lib/nutriplan/draft';
import type { NutriGoal } from '../../lib/nutriplan/types';
import { PRIMARY, SECONDARY } from './Field';
import { StudyLinks } from './SafetyStep';

const CHANGE: Record<NutriGoal, string> = {
  gain: 'Cambiar a ganar músculo',
  recomp: 'Cambiar a las dos cosas a la vez',
  lose: 'Cambiar a bajar grasa',
  maintain: 'Cambiar a mantenerme',
};

interface GoalAdviceStepProps {
  draft: Draft;
  heading: (text: string) => React.ReactNode;
  onAccept: (goal: NutriGoal) => void;
  onKeep: () => void;
  /** Por salud no puede quedarse con la suya: la elige otra vez. */
  onChoose: () => void;
}

/** La meta que le conviene más y por qué; decide la persona. */
export default function GoalAdviceStep({ draft, heading, onAccept, onKeep, onChoose }: GoalAdviceStepProps) {
  const advice = goalAdvice(toAnswers(draft));
  if (!advice) return null;
  return (
    <>
      {heading(advice.title)}
      <div className="flex flex-col gap-2 rounded-lg bg-accent-soft p-4">
        <p className="text-base text-text">{advice.text}</p>
        <StudyLinks ids={advice.evidence} />
      </div>
      <button type="button" onClick={() => onAccept(advice.goal)} className={PRIMARY}>
        {CHANGE[advice.goal]}
      </button>
      <button type="button" onClick={advice.required ? onChoose : onKeep} className={SECONDARY}>
        {advice.required ? 'Elegir otro objetivo' : 'Seguir con mi objetivo'}
      </button>
    </>
  );
}
