import { bodyNote } from '../../lib/technique/advice';
import type { Athlete, RunResult } from '../../lib/technique/types';
import { bodyProblemText } from '../../lib/technique/view';

interface BodyResultProps {
  result: RunResult;
  athlete: Athlete;
  kg: number | null;
}

/** Lo que le toca a ese cuerpo y lo medido; si no se pudo medir, por qué. En banca no sale. */
export default function BodyResult({ result, athlete, kg }: BodyResultProps) {
  const { analysis, body, bodyProblem } = result;
  if (analysis.lift === 'bench') return null;
  const note = bodyNote(analysis, body, athlete, kg);
  if (!note && !bodyProblem) return null;
  return (
    <section>
      <h2 className="text-base font-semibold text-text">Tu cuerpo</h2>
      {note && <p className="mt-1 text-base text-muted">{note}</p>}
      {bodyProblem && (
        <p role="status" className="mt-1 text-base text-muted">
          {bodyProblemText(bodyProblem, body !== null)}
        </p>
      )}
    </section>
  );
}
