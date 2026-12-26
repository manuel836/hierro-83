import { Fragment, type ReactNode } from 'react';
import type { Answer } from '../../lib/ai/ask';
import { ACTIONS, isFixed, type AskTopic } from '../../lib/ai/topics';
import type { Source } from '../../lib/ai/studies';

export type AskAnswer = Answer & { topic: AskTopic };

const LEVEL_WORDS = {
  A: 'evidencia alta',
  B: 'un ensayo clínico',
  C: 'evidencia limitada',
} as const;

const PHONES = /(800 911 2000|\b911\b)/g;
const CITES = /(\s*\[\d+(?:\s*,\s*\d+)*\])/g;
const BULLET = /^\s*[-*]\s+/;

// El borde invisible agranda el toque sin separar la cita de su frase.
const TAP = "relative after:absolute after:-inset-x-2.5 after:-inset-y-3.5 after:content-['']";
const CITE_LINK = `${TAP} px-px font-semibold text-accent underline`;

/** Cada «[1, 3]» pasa a superíndices con enlace a su estudio. */
function withCites(line: string, sources: Source[]): ReactNode[] {
  return line.split(CITES).map((part, i) => {
    if (i % 2 === 0) return part;
    return (
      <sup key={i} className="text-xs">
        {(part.match(/\d+/g) ?? []).map((n, at) => {
          const source = sources[Number(n) - 1];
          return source ? (
            <Fragment key={n}>
              {at > 0 && ', '}
            <a
              href={source.url}
              target="_blank"
              rel="noreferrer"
              aria-label={`Estudio ${n}: ${source.cite}`}
              className={CITE_LINK}
            >
              {n}
            </a>
            </Fragment>
          ) : null;
        })}
      </sup>
    );
  });
}

function withPhones(line: string): ReactNode[] {
  return line.split(PHONES).map((part, i) =>
    i % 2 === 0 ? (
      part
    ) : (
      <a
        key={i}
        href={`tel:${part.replaceAll(' ', '')}`}
        className={`${TAP} whitespace-nowrap font-semibold text-accent underline`}
      >
        {part}
      </a>
    ),
  );
}

/** Párrafos y listas, en el orden en que vienen. */
function blocks(text: string): { list: boolean; lines: string[] }[] {
  const out: { list: boolean; lines: string[] }[] = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const list = BULLET.test(line);
    const last = out.at(-1);
    if (list && last?.list) last.lines.push(line.replace(BULLET, ''));
    else out.push({ list, lines: [line.replace(BULLET, '')] });
  }
  return out;
}

interface AnswerCardProps {
  answer: AskAnswer;
  /** Todavía se está escribiendo: sin estudios ni avisos. */
  writing?: boolean;
  /** Lo que se hace en otra pantalla (`ACTIONS`); sin esto no hay botón. */
  onAction?: () => void;
}

export default function AnswerCard({ answer, writing = false, onAction }: AnswerCardProps) {
  const fixed = isFixed(answer.topic);
  const action = ACTIONS[answer.topic];
  const rich = (line: string) => (fixed ? withPhones(line) : withCites(line, answer.sources));
  return (
    <article
      className={`flex min-w-0 flex-col gap-3 break-words rounded-lg border bg-surface p-4 ${
        fixed && !action ? 'border-accent' : 'border-border'
      }`}
    >
      {blocks(answer.text).map((block, i) =>
        block.list ? (
          <ul key={i} className="flex list-disc flex-col gap-1 pl-5 text-base text-text">
            {block.lines.map((line, j) => (
              <li key={j}>{rich(line)}</li>
            ))}
          </ul>
        ) : (
          <p key={i} className="text-base text-text">
            {rich(block.lines[0])}
          </p>
        ),
      )}

      {action && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="flex min-h-14 w-full items-center justify-center rounded-md bg-accent px-5 text-base font-semibold text-on-accent"
        >
          {action.label}
        </button>
      )}

      {!fixed && answer.sources.length > 0 && (
        <div className="border-t border-border pt-3">
          <h2 className="text-sm font-semibold text-text">Estudios</h2>
          <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm text-muted">
            {answer.sources.map((source) => (
              <li key={source.url}>
                <a
                  href={source.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex min-h-11 flex-col justify-center py-1"
                >
                  <span className="font-semibold text-accent underline">{source.cite}</span>
                  <span>{LEVEL_WORDS[source.level]}</span>
                </a>
              </li>
            ))}
          </ol>
        </div>
      )}

      {!fixed && !writing && answer.sources.length === 0 && (
        <p className="text-sm text-muted">
          Consejo general: esto no viene en los estudios que revisé.
        </p>
      )}
      {!fixed && answer.practical && (
        <p className="text-sm text-muted">
          Una parte es criterio práctico de la app, sin estudio que lo fije.
        </p>
      )}
    </article>
  );
}
