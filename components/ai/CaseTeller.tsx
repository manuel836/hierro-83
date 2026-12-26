'use client';

import { MessageSquareText, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { CaseKind, Understood } from '../../lib/ai/understood';
import { count } from '../../lib/format';
import { listOf } from '../../lib/planner/focus';
import BottomSheet from '../BottomSheet';
import AiGate from './AiGate';
import { useAi } from './useAi';

const PRIMARY =
  'flex min-h-14 w-full items-center justify-center rounded-md bg-accent px-5 text-base font-semibold text-on-accent disabled:opacity-50';
const SECONDARY =
  'flex min-h-12 w-full items-center justify-center rounded-md bg-surface-muted px-5 text-sm font-semibold text-text';

const PLACEHOLDERS: Record<CaseKind, string> = {
  comida:
    'Quiero bajar de 90 a 83 kilos. Tengo 27 años y mido 1.74. Entreno 5 días en la tarde y trabajo de pie. Casi no cocino y no me gusta el brócoli.',
  entreno:
    'Llevo dos años entrenando, una hora de lunes a viernes. El lunes hago pecho, el martes espalda y el jueves pierna; los otros días elígelos tú. En mi gimnasio no hay prensa.',
};

const INVITES: Record<CaseKind, string> = {
  comida: 'Escribe tu caso y me salto lo que ya dijiste.',
  entreno: 'Dime cómo te gusta entrenar y armo tu rutina con eso.',
};

interface Answer {
  items: Understood[];
  /** Dijo qué toca cada día, pero no se pudo leer. */
  missedDays?: boolean;
}

interface CaseTellerProps {
  kind: CaseKind;
  /** Aplica lo que la persona aceptó. */
  onAccept: (items: Understood[]) => void;
  /** Qué faltaría preguntarle con esas respuestas, si después va directo al resultado. */
  missing?: (items: Understood[]) => string[];
  /** Ya contó su caso y puede contarlo de otra forma. */
  again?: boolean;
}

interface PanelProps extends CaseTellerProps {
  text: string;
  onText: (text: string) => void;
  /** Lo que se entendió; null mientras escribe. */
  answer: Answer | null;
  onAnswer: (answer: Answer | null) => void;
  onClose: () => void;
}

/** Contenido del panel; solo existe abierto, para no preguntar el permiso antes. */
function Panel({ kind, text, onText, answer, onAnswer, missing, onAccept, onClose }: PanelProps) {
  const ai = useAi('case');
  const [editing, setEditing] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const items = answer?.items ?? null;
  const reviewing = items !== null;
  const ask = missing && items?.length ? missing(items) : [];

  useEffect(() => {
    if (reviewing) title.current?.focus();
  }, [reviewing]);

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    const got = await ai.ask<Answer>({ kind, text });
    if (got) onAnswer(got);
  };

  const remove = (field: string) => {
    onAnswer({ ...answer, items: (items ?? []).filter((item) => item.field !== field) });
    // El botón desaparece: el foco no debe quedarse sin lugar.
    title.current?.focus({ preventScroll: true });
  };

  return (
    <AiGate ai={ai} onDecline={onClose}>
      {items === null ? (
        <form onSubmit={(e) => void send(e)} className="flex flex-col gap-3 pt-3">
          <label htmlFor="case-text" className="text-sm font-semibold text-text">
            Con tus palabras
          </label>
          <textarea
            id="case-text"
            rows={7}
            maxLength={1500}
            autoFocus={editing}
            value={text}
            onChange={(e) => onText(e.target.value)}
            placeholder={PLACEHOLDERS[kind]}
            aria-describedby="case-help"
            className="w-full rounded-md border border-border-input bg-surface p-3 text-base text-text"
          />
          <p id="case-help" className="text-sm text-muted">
            Puedes dictarlo con el micrófono del teclado. Lo de tu salud te lo pregunto siempre
            aparte.
          </p>
          {ai.problem && (
            <p role="alert" className="text-sm text-danger">
              {ai.problem}
            </p>
          )}
          {ai.left !== null && ai.left <= 2 && (
            <p className="text-sm text-muted">
              {ai.left === 1 ? 'Te queda' : 'Te quedan'} {count(ai.left, 'uso', 'usos')} hoy.
            </p>
          )}
          <button type="submit" disabled={ai.sending || text.trim().length < 2} className={PRIMARY}>
            {ai.sending ? 'Leyendo…' : 'Entender'}
          </button>
          {ai.sending && (
            <button type="button" onClick={ai.cancel} className={SECONDARY}>
              Cancelar
            </button>
          )}
        </form>
      ) : (
        <div className="flex flex-col gap-3 pt-3">
          <h3 ref={title} tabIndex={-1} className="text-xl font-bold text-text">
            Lo entendí así
          </h3>
          {items.length === 0 ? (
            <p className="text-base text-text">
              No alcancé a entender ninguna respuesta. Cuéntame un poco más o contesta las
              preguntas.
            </p>
          ) : (
            <>
              <p className="text-base text-muted">
                Quita lo que no sea cierto{!missing && ' y te lo pregunto'}. Lo que no esté aquí, no
                lo entendí.
              </p>
              <ul className="flex flex-col gap-2">
                {items.map(({ field, label, said, always }) => (
                  <li
                    key={field}
                    className="flex items-center gap-2 rounded-md border border-border bg-surface py-2 pl-3 pr-2"
                  >
                    <div className="min-w-0 flex-1 break-words">
                      <p className="text-sm text-muted">
                        {label}
                        {always && !missing && ' · lo confirmas después'}
                      </p>
                      <p className="whitespace-pre-line text-base text-text">{said}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => remove(field)}
                      aria-label={`Quitar ${label}: ${said.replaceAll('\n', '. ')}`}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-surface-muted text-text"
                    >
                      <X aria-hidden="true" className="h-5 w-5" />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {answer?.missedDays && (
            <p role="alert" className="text-base text-text">
              No alcancé a entender qué toca cada día. Escríbelo de otra forma, como «lunes pecho,
              martes espalda», o elígelo al ver tu rutina.
            </p>
          )}
          {missing && items.length > 0 && (
            <p className="text-base text-text">
              {ask.length > 0
                ? `Para armar tu rutina solo te preguntaré ${listOf(ask)}, y lo de tu salud.`
                : 'Con esto armo tu rutina. Antes, solo una pregunta de salud.'}
            </p>
          )}
          <div className="sticky bottom-0 bg-bg py-2">
            <button
              type="button"
              disabled={items.length === 0}
              onClick={() => {
                onAccept(items);
                onClose();
              }}
              className={PRIMARY}
            >
              {missing ? 'Armar mi rutina' : 'Usar estas respuestas'}
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditing(true);
              onAnswer(null);
            }}
            className={SECONDARY}
          >
            Cambiar lo que escribí
          </button>
        </div>
      )}
    </AiGate>
  );
}

/** «Cuéntame tu caso»: contar con sus palabras en vez de contestar una por una. */
export default function CaseTeller({ kind, onAccept, missing, again }: CaseTellerProps) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  // Aquí y no en el panel: cerrarlo sin querer no debe gastar otro uso.
  const [answer, setAnswer] = useState<Answer | null>(null);
  const close = () => setOpen(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex min-h-14 w-full items-center gap-3 rounded-md border border-border bg-surface px-4 py-3 text-left"
      >
        <MessageSquareText aria-hidden="true" className="h-6 w-6 shrink-0 text-accent" />
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold text-text">
            {again ? '¿Me lo cuentas de otra forma?' : '¿Prefieres contármelo?'}
          </span>
          <span className="block text-sm text-muted">{INVITES[kind]}</span>
        </span>
      </button>
      <BottomSheet open={open} tall title="Cuéntame tu caso" onClose={close}>
        {open && (
          <Panel
            kind={kind}
            text={text}
            onText={setText}
            answer={answer}
            onAnswer={setAnswer}
            missing={missing}
            onAccept={(accepted) => {
              setAnswer(null);
              onAccept(accepted);
            }}
            onClose={close}
          />
        )}
      </BottomSheet>
    </>
  );
}
