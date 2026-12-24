'use client';

import { MessageSquareText, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { CaseKind, Understood } from '../../lib/ai/understood';
import { count } from '../../lib/format';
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
    'Llevo dos años entrenando, 4 días por semana, una hora. Quiero más espalda y hombros. En mi gimnasio no hay prensa. Prefiero las mancuernas.',
};

interface CaseTellerProps {
  kind: CaseKind;
  /** Aplica lo que la persona aceptó. */
  onAccept: (items: Understood[]) => void;
}

interface PanelProps extends CaseTellerProps {
  text: string;
  onText: (text: string) => void;
  /** Lo que se entendió; null mientras escribe. */
  items: Understood[] | null;
  onItems: (items: Understood[] | null) => void;
  onClose: () => void;
}

/** Contenido del panel; solo existe abierto, para no preguntar el permiso antes. */
function Panel({ kind, text, onText, items, onItems, onAccept, onClose }: PanelProps) {
  const ai = useAi('case');
  const [editing, setEditing] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const reviewing = items !== null;

  useEffect(() => {
    if (reviewing) title.current?.focus();
  }, [reviewing]);

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    const answer = await ai.ask<{ items: Understood[] }>({ kind, text });
    if (answer) onItems(answer.items);
  };

  const remove = (field: string) => {
    onItems((items ?? []).filter((item) => item.field !== field));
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
              <p className="text-base text-muted">Quita lo que no sea cierto y te lo pregunto.</p>
              <ul className="flex flex-col gap-2">
                {items.map(({ field, label, said, always }) => (
                  <li
                    key={field}
                    className="flex items-center gap-2 rounded-md border border-border bg-surface py-2 pl-3 pr-2"
                  >
                    <div className="min-w-0 flex-1 break-words">
                      <p className="text-sm text-muted">
                        {label}
                        {always && ' · lo confirmas después'}
                      </p>
                      <p className="text-base text-text">{said}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => remove(field)}
                      aria-label={`Quitar ${label}: ${said}`}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-surface-muted text-text"
                    >
                      <X aria-hidden="true" className="h-5 w-5" />
                    </button>
                  </li>
                ))}
              </ul>
            </>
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
              Usar estas respuestas
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditing(true);
              onItems(null);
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
export default function CaseTeller({ kind, onAccept }: CaseTellerProps) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  // Aquí y no en el panel: cerrarlo sin querer no debe gastar otro uso.
  const [items, setItems] = useState<Understood[] | null>(null);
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
          <span className="block text-base font-semibold text-text">¿Prefieres contármelo?</span>
          <span className="block text-sm text-muted">
            Escribe tu caso y me salto lo que ya dijiste.
          </span>
        </span>
      </button>
      <BottomSheet open={open} tall title="Cuéntame tu caso" onClose={close}>
        {open && (
          <Panel
            kind={kind}
            text={text}
            onText={setText}
            items={items}
            onItems={setItems}
            onAccept={(accepted) => {
              setItems(null);
              onAccept(accepted);
            }}
            onClose={close}
          />
        )}
      </BottomSheet>
    </>
  );
}
