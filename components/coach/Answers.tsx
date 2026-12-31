import { ENERGY, SORENESS, STRESS, type CheckInAnswers } from '../../lib/coach/week';

/** Lo contestado, en palabras. */
export default function Answers({ answers }: { answers: CheckInAnswers }) {
  return (
    <>
      <p className="text-sm text-text">
        Energía: {ENERGY[answers.energy]} · Dolor muscular: {SORENESS[answers.soreness]} · Estrés:{' '}
        {STRESS[answers.stress]}
      </p>
      {answers.note && <p className="whitespace-pre-wrap break-words text-sm text-muted">{answers.note}</p>}
    </>
  );
}
