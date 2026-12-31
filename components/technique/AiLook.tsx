'use client';

import { CircleCheck, EyeOff, Sparkles, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { canLook, type SeenLift, type SetLook } from '../../lib/ai/set';
import { MAX_LOOK_REPS, shotsOf } from '../../lib/technique/shots';
import type { RunResult } from '../../lib/technique/types';
import AiGate from '../ai/AiGate';
import { useAi } from '../ai/useAi';
import { frameJpeg } from './AiDisc';
import { SECONDARY } from './styles';

const TONES = {
  good: { Icon: CircleCheck, color: 'text-success', label: 'Bien: ' },
  warn: { Icon: TriangleAlert, color: 'text-warning', label: 'Ojo: ' },
  unseen: { Icon: EyeOff, color: 'text-muted', label: 'Sin ver: ' },
};

const within = (value: number, most: number) => Math.min(Math.max(value, 0), most);

interface AiLookProps {
  run: RunResult;
  frame: (t: number) => Promise<ImageBitmap | null>;
}

/** La segunda mirada: solo donde se midió que sirve y con repeticiones en las que confiar. */
export default function AiLook({ run, frame }: AiLookProps) {
  const { lift } = run.analysis;
  const shots = shotsOf(run);
  if (!canLook(lift) || !shots.length) return null;
  return <Look run={run} frame={frame} lift={lift} shots={shots} />;
}

interface LookProps extends AiLookProps {
  lift: SeenLift;
  shots: ReturnType<typeof shotsOf>;
}

function Look({ run, frame, lift, shots }: LookProps) {
  const ai = useAi('set');
  /** Tocó el botón: si falta el permiso u otra cosa, aquí se dice. */
  const [open, setOpen] = useState(false);
  const [wanted, setWanted] = useState(false);
  const [phase, setPhase] = useState<'idle' | 'preparing' | 'waiting'>('idle');
  const [look, setLook] = useState<SetLook | null>(null);
  /** No se pudieron sacar las imágenes. */
  const [broken, setBroken] = useState(false);
  /** Cancelar o salir: lo que venga de antes ya no cuenta. */
  const turn = useRef(0);
  useEffect(() => () => void turn.current++, []);

  // El botón que tenía el foco ya no está: sigue en lo que lo reemplazó, si no se fue a otro lado.
  const here = useRef<HTMLElement>(null);
  useEffect(() => {
    if ((phase !== 'idle' || look) && document.activeElement === document.body) here.current?.focus({ preventScroll: true });
  }, [phase, look]);

  async function send() {
    const mine = ++turn.current;
    setBroken(false);
    setPhase('preparing');
    const photos: string[] = [];
    try {
      // De uno en uno: pedir otro antes descartaría el anterior.
      for (const { t } of shots) {
        const bitmap = await frame(t);
        try {
          if (turn.current !== mine) return;
          if (!bitmap) throw new Error('no_frame');
          photos.push(frameJpeg(bitmap));
        } finally {
          bitmap?.close();
        }
      }
    } catch (error) {
      if (turn.current !== mine) return;
      console.error('No se pudieron sacar las imágenes', error);
      setBroken(true);
      setPhase('idle');
      return;
    }
    setPhase('waiting');
    const answer = await ai.ask<{ look: SetLook }>({
      lift,
      reps: run.analysis.reps.slice(0, MAX_LOOK_REPS).map(({ rangeCm, speed, stickPct }) => ({
        cm: within(rangeCm, 150),
        up: within(speed, 3),
        stick: stickPct === null ? null : within(stickPct, 100),
      })),
      shots: shots.map(({ rep, moment }, i) => ({ rep, moment, photo: photos[i] })),
    });
    if (turn.current !== mine) return;
    setPhase('idle');
    if (answer) setLook(answer.look);
  }

  // Al aceptar el aviso se sigue con lo que pidió.
  useEffect(() => {
    if (!wanted || ai.state !== 'ready') return;
    setWanted(false);
    void send();
  }, [wanted, ai.state]);

  function start() {
    setOpen(true);
    setWanted(true);
  }

  function cancel() {
    turn.current++;
    ai.cancel();
    setPhase('idle');
  }

  const failed = broken ? 'No pude sacar las imágenes del video. Inténtalo otra vez.' : ai.problem;
  return (
    <section ref={here} tabIndex={-1} aria-labelledby="ai-look" className="flex flex-col gap-2 outline-none">
      <h2 id="ai-look" className="text-base font-semibold text-text">
        Segunda mirada
      </h2>
      {look ? (
        <div role="status" className="flex flex-col gap-2">
          {look.summary && <p className="break-words text-base text-text">{look.summary}</p>}
          <ul className="flex flex-col gap-2">
            {look.notes.map((note) => {
              const { Icon, color, label } = TONES[note.tone];
              return (
                <li key={note.text} className="flex items-start gap-2 text-base text-text">
                  <Icon aria-hidden="true" className={`mt-0.5 h-5 w-5 shrink-0 ${color}`} />
                  <span>
                    <span className="sr-only">{label}</span>
                    {note.text}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="text-sm text-muted">Puede equivocarse. Tus medidas no cambian.</p>
        </div>
      ) : (
        <>
          <p className="text-sm text-muted">
            La IA ve {shots.length} imágenes de tu serie y tus medidas. El video no se manda.
          </p>
          {open && ai.state !== 'ready' ? (
            <AiGate
              ai={ai}
              focus
              onDecline={() => {
                setOpen(false);
                setWanted(false);
              }}
            >
              {null}
            </AiGate>
          ) : phase !== 'idle' ? (
            <>
              <p role="status" className="text-base text-muted">
                {phase === 'preparing' ? 'Preparando las imágenes…' : 'La IA está viendo tu serie…'}
              </p>
              <button type="button" onClick={cancel} className={SECONDARY}>
                Cancelar
              </button>
            </>
          ) : (
            <>
              {failed && (
                <p role="alert" className="text-sm text-danger">
                  {failed}
                </p>
              )}
              {/* Sin usos no hay nada que reintentar hasta mañana. */}
              {!(failed && ai.left === 0) && (
                <button type="button" disabled={wanted} onClick={start} className={SECONDARY}>
                  {failed ? (
                    'Reintentar'
                  ) : (
                    <>
                      <Sparkles aria-hidden="true" className="h-5 w-5 shrink-0" />
                      Que la IA la revise
                    </>
                  )}
                </button>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
