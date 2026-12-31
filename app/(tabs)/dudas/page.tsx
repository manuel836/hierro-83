'use client';

import { ArrowLeft, ArrowUp } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import AiGate from '../../../components/ai/AiGate';
import AnswerCard, { type AskAnswer } from '../../../components/ai/AnswerCard';
import PhotoButton from '../../../components/ai/PhotoButton';
import { useAi } from '../../../components/ai/useAi';
import { useNoMenu } from '../../../components/nutriplan/NoMenuCard';
import { hand } from '../../../lib/ai/handoff';
import { ACTIONS } from '../../../lib/ai/topics';
import { count } from '../../../lib/format';

const TRAINING = [
  '¿Cuántas series necesito para crecer?',
  '¿Cuánto descanso entre series?',
  '¿Entreno si tengo agujetas?',
  '¿Tengo que llegar al fallo?',
];
const FOOD = [
  '¿Cuánta proteína necesito?',
  'Me estanqué de peso, ¿qué hago?',
  '¿La creatina sirve?',
  '¿Qué ceno si me da hambre?',
];
const MIXED = [...TRAINING.slice(0, 2), ...FOOD.slice(0, 2)];

interface Turn {
  id: string;
  question: string;
  /** Lo que lleva escrito mientras contesta. */
  partial?: string;
  answer?: AskAnswer;
}

/** Dudas de entreno y comida. La conversación solo vive en memoria. */
export default function DudasPage() {
  const router = useRouter();
  const ai = useAi('ask');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [examples, setExamples] = useState<string[]>([]);
  const lastTurn = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const answered = turns.filter((t) => t.answer).length;
  const noMenu = useNoMenu(turns.some((t) => t.answer && ACTIONS[t.answer.topic]?.to === 'precios'));

  // Se lee en el navegador para que la página siga siendo estática.
  useEffect(() => {
    const from = new URLSearchParams(window.location.search).get('desde');
    setExamples(from === 'entreno' ? TRAINING : from === 'comida' ? FOOD : MIXED);
  }, []);

  // Al quitar una pregunta fallida no se mueve: el aviso queda abajo.
  const shown = useRef(0);
  useEffect(() => {
    const removed = turns.length < shown.current;
    shown.current = turns.length;
    if (removed) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    lastTurn.current?.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
  }, [turns.length, answered]);

  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = 'auto';
    // +2: el borde no entra en scrollHeight.
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [draft, ai.state]);

  async function send(text: string) {
    const question = text.trim();
    if (question.length < 2 || ai.sending) return;
    const last = turns.at(-1);
    // También si fue algo delicado: el filtro necesita saber a qué se refiere.
    const before = last?.answer && {
      question: last.question,
      answer: last.answer.text.slice(0, 2000),
    };
    const id = crypto.randomUUID();
    setTurns((list) => [...list, { id, question }]);
    setDraft('');
    const patch = (next: Partial<Turn>) =>
      setTurns((list) => list.map((t) => (t.id === id ? { ...t, ...next } : t)));
    const reply = await ai.ask<{ answer: AskAnswer }>({ question, before }, (partial) =>
      patch({ partial }),
    );
    if (reply) {
      patch({ answer: reply.answer });
    } else {
      setTurns((list) => list.filter((t) => t.id !== id));
      // Si ya escribió otra cosa mientras esperaba, no se le pisa.
      setDraft((current) => current || question);
    }
  }

  /** El botón de una respuesta: la pantalla donde eso se hace. */
  function follow(to: 'comida' | 'precios', question: string) {
    if (to === 'precios') return router.push('/nutricion/super');
    hand({ to, text: question });
    router.push('/nutricion');
  }

  function back() {
    if (window.history.length <= 1) router.push('/hoy');
    else router.back();
  }

  // Con ese margen el campo queda en el mismo lugar haya mucho o poco que leer.
  return (
    <main className="mx-auto -mb-[calc(3.75rem-env(safe-area-inset-bottom))] flex min-h-[calc(100dvh-7.75rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] w-full max-w-md flex-col gap-4 bg-bg p-4">
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label="Regresar"
          onClick={back}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-surface-muted text-text"
        >
          <ArrowLeft aria-hidden="true" className="h-5 w-5" />
        </button>
        <h1 className="min-w-0 text-3xl font-extrabold text-text">Dudas</h1>
      </div>
      <p className="text-base text-muted">Contesto con los estudios en que se basa la app.</p>

      <AiGate ai={ai}>
        <>
          {turns.length === 0 && (
            <div className="flex flex-col gap-2">
              {examples.map((example) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => void send(example)}
                  className="min-h-14 w-full rounded-md border border-border bg-surface px-4 py-2 text-left text-base text-text"
                >
                  {example}
                </button>
              ))}
            </div>
          )}

          {/* aria-busy: el lector de pantalla espera a que termine de escribirse. */}
          <div
            role="log"
            aria-label="Conversación"
            aria-busy={ai.sending}
            className="flex flex-col gap-4"
          >
            {turns.map((turn, i) => {
              const action = turn.answer && ACTIONS[turn.answer.topic];
              return (
                <div
                  key={turn.id}
                  ref={i === turns.length - 1 ? lastTurn : undefined}
                  className="flex scroll-mt-20 flex-col gap-3"
                >
                  <p className="max-w-[85%] self-end whitespace-pre-wrap break-words rounded-lg bg-accent-soft px-4 py-3 text-base text-text">
                    {turn.question}
                  </p>
                  {turn.answer ? (
                    <AnswerCard
                      answer={turn.answer}
                      // Sin menú no hay lista del súper a donde llevar los precios.
                      onAction={
                        action && !(noMenu && action.to === 'precios')
                          ? () => follow(action.to, turn.question)
                          : undefined
                      }
                    />
                  ) : (
                    turn.partial && (
                      <AnswerCard
                        writing
                        answer={{ topic: 'entreno', text: turn.partial, sources: [], practical: false }}
                      />
                    )
                  )}
                  {!turn.answer && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p role="status" className="text-base text-muted">
                        {turn.partial ? 'Escribiendo…' : 'Buscando en los estudios…'}
                      </p>
                      <button
                        type="button"
                        onClick={ai.cancel}
                        className="h-11 rounded-md bg-surface-muted px-4 text-sm font-semibold text-text"
                      >
                        Cancelar
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {ai.problem && (
            <p role="alert" className="text-sm text-danger">
              {ai.problem}
            </p>
          )}
          {ai.left !== null && ai.left <= 5 && (
            <p className="text-sm text-muted">
              {ai.left === 1 ? 'Te queda' : 'Te quedan'} {count(ai.left, 'duda', 'dudas')} hoy.
            </p>
          )}
          <p className="text-sm text-muted">No es consejo médico. La app no guarda la conversación.</p>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              void send(draft);
            }}
            className="sticky bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-[11] mt-auto flex items-end gap-2 bg-bg py-2"
          >
            <PhotoButton label="Mandar una foto" />
            <label className="min-w-0 flex-1">
              <span className="sr-only">Tu duda</span>
              <textarea
                ref={field}
                rows={1}
                maxLength={400}
                value={draft}
                placeholder="Pregunta o cuéntame"
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  void send(draft);
                }}
                className="block max-h-[7.625rem] min-h-12 w-full resize-none rounded-md border border-border-input px-3 py-[11px] text-base leading-6"
              />
            </label>
            <button
              type="submit"
              aria-label="Preguntar"
              disabled={draft.trim().length < 2 || ai.sending}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent disabled:opacity-50"
            >
              <ArrowUp aria-hidden="true" className="h-5 w-5" />
            </button>
          </form>
        </>
      </AiGate>
    </main>
  );
}
