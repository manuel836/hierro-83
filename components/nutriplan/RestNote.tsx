import type { Ref } from 'react';
import { REST_REASONS, type RestNote as Note } from '../../lib/nutriplan/ate';
import { NUTRI_EVIDENCE } from '../../lib/nutriplan/evidence';
import ReasonList from '../planner/ReasonList';

/** Qué cambió de lo que falta del día, y por qué. */
export default function RestNote({ note, headingRef }: { note: Note; headingRef: Ref<HTMLHeadingElement> }) {
  return (
    <section aria-labelledby="lo-que-falta" className="flex flex-col gap-2 rounded-lg bg-accent-soft p-4">
      <h2 id="lo-que-falta" ref={headingRef} tabIndex={-1} className="text-lg font-bold text-text">
        {note.title}
      </h2>
      {note.changes.length > 0 && (
        <ul className="flex flex-col gap-1">
          {note.changes.map(({ label, text }) => (
            <li key={label} className="text-base text-text">
              <span className="font-semibold">{label}:</span> <span className="numeric">{text}</span>
            </li>
          ))}
        </ul>
      )}
      {note.notes.map((text) => (
        <p key={text} className="text-sm text-text">
          {text}
        </p>
      ))}
      <details className="group/porque">
        <summary className="flex min-h-11 w-fit cursor-pointer items-center text-sm font-semibold text-accent">
          ¿Por qué así?
        </summary>
        <ReasonList reasons={REST_REASONS} studies={NUTRI_EVIDENCE} />
      </details>
    </section>
  );
}
