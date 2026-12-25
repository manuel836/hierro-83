import { ChevronDown } from 'lucide-react';
import { duration, hourText, listText } from '../../lib/kitchen/text';
import type { Step } from '../../lib/kitchen/types';
import Check from './Check';

/** Menos que esto no es esperar. */
const WAIT_MINUTES = 5;
const MINUTE = 60_000;

const inside = ({ centre }: Step) => centre && `al centro, ${centre}\u00a0°C`;

/** Cómo se cuece, cuánto rinde y cuánto tarda. */
function How({ step }: { step: Step }) {
  const { how, yields, hands, alone, rounds } = step;
  const facts = [
    `Salen ${yields}`,
    `${duration(hands)} de trabajo`,
    alone > 0 && `${duration(alone)} se cuece solo${rounds > 1 ? `, en ${rounds} rondas` : ''}`,
    inside(step),
  ];
  return (
    <>
      <span className="block text-base text-text">{how}</span>
      <span className="flex flex-wrap gap-x-3 text-sm text-muted">
        {facts.map((fact) => fact && <span key={fact}>{fact}</span>)}
      </span>
    </>
  );
}

/** Lo que se va a cocer, en orden: qué y cuánto. Al tocarlo, cómo. */
export function StepPreview({ steps }: { steps: Step[] }) {
  return (
    <ol className="divide-y divide-border">
      {steps.map((step, index) => (
        <li key={step.id}>
          <details className="group">
            <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-2">
              <span aria-hidden="true" className="numeric w-5 shrink-0 text-base text-muted">
                {index + 1}
              </span>
              <span className="min-w-0 flex-1 break-words">
                <span className="block text-base font-semibold text-text">{step.name}</span>
                <span className="block text-sm text-text">{step.raw}</span>
              </span>
              <ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0 text-muted group-open:rotate-180" />
            </summary>
            <div className="flex flex-col gap-1 pb-3 pl-8">
              <How step={step} />
            </div>
          </details>
        </li>
      ))}
    </ol>
  );
}

interface StepListProps {
  steps: Step[];
  /** Cuándo se marcó cada paso. */
  done: Record<string, number>;
  /** Con qué nombre se marca cada paso, si no es el suyo. */
  idOf?: (id: string) => string;
  onToggle: (id: string) => void;
}

/** «Sale a las 1:25 p. m.»; si no cupo todo en el horno, cada ronda a su hora. */
function outText({ alone, rounds }: Step, since: number): string {
  const hours = Array.from({ length: rounds }, (_, i) => hourText(since + (alone / rounds) * (i + 1) * MINUTE));
  return `Sale a las ${listText(hours)}`;
}

/** Los pasos con su casilla. Lo ya puesto se encoge y dice a qué hora sale. */
export default function StepList({ steps, done, idOf = (id) => id, onToggle }: StepListProps) {
  return (
    <ol className="divide-y divide-border">
      {steps.map((step) => {
        const { name, raw, wait, alone } = step;
        const id = idOf(step.id);
        const since = done[id];
        return (
          <li key={id}>
            {wait >= WAIT_MINUTES && !since && (
              <p className="pt-3 text-sm text-muted">Antes espera unos {duration(wait)} a que algo salga de la lumbre.</p>
            )}
            <Check done={!!since} onToggle={() => onToggle(id)}>
              <span className={`text-lg font-bold ${since && !alone ? 'text-muted line-through' : 'text-text'}`}>{name}</span>
              {!since ? (
                <>
                  <span className="text-base font-semibold text-text">{raw}</span>
                  <How step={step} />
                </>
              ) : (
                alone > 0 && (
                  <span className="text-base text-text">
                    {[outText(step, since), inside(step)].filter(Boolean).join(' · ')}
                  </span>
                )
              )}
            </Check>
          </li>
        );
      })}
    </ol>
  );
}
