import { ExternalLink } from 'lucide-react';
import { EVIDENCE } from '../../lib/planner/evidence';
import type { Reason } from '../../lib/planner/types';

const LEVELS = {
  A: 'Evidencia alta: metaanálisis, revisión sistemática o guía oficial',
  B: 'Ensayo clínico aleatorizado',
  C: 'Evidencia limitada',
} as const;

/** Por qué se decidió cada cosa, con su estudio o como criterio práctico. */
export default function ReasonList({ reasons }: { reasons: Reason[] }) {
  return (
    <ul className="flex flex-col">
      {reasons.map((reason) => (
        <li key={reason.title} className="border-t border-border first:border-t-0">
          <details className="group">
            <summary className="flex min-h-12 cursor-pointer flex-col justify-center py-3">
              <span className="text-base font-semibold text-text">{reason.title}</span>
              <span className="text-sm text-muted">{reason.text}</span>
              <span className="mt-1 text-sm font-semibold text-accent group-open:hidden">
                {reason.evidence.length > 0 ? 'Ver estudios' : 'De dónde sale'}
              </span>
            </summary>
            {reason.evidence.length === 0 ? (
              <p className="pb-3 text-sm text-muted">
                Criterio práctico: ningún estudio fija esta cifra.
              </p>
            ) : (
              <ul className="flex flex-col gap-3 pb-3">
                {reason.evidence.map((id) => {
                  const study = EVIDENCE[id];
                  return (
                    <li key={id}>
                      <a
                        href={`https://doi.org/${study.doi}`}
                        target="_blank"
                        rel="noreferrer"
                        className="flex min-h-11 items-start gap-2 text-sm text-text"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold">{study.cite}</span>
                          <span lang="en" className="block text-muted">
                            {study.title}
                          </span>
                          <span className="block text-muted">{LEVELS[study.level]}</span>
                        </span>
                        <ExternalLink aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}
          </details>
        </li>
      ))}
    </ul>
  );
}
