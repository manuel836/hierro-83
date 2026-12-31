'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { Draft } from '../../lib/nutriplan/draft';
import { COUNTING_PRIVATE, FOOD_HELP, SCOFF, SCOFF_CUT, SCOFF_NOTE } from '../../lib/nutriplan/safety';
import OptionList from '../planner/OptionList';
import { PRIMARY } from './Field';
import * as O from './options';
import { reveal, StudyLinks, withPhone } from './SafetyStep';

type Counting = NonNullable<Draft['counting']>;

const OPENED = 'flex scroll-mb-28 scroll-mt-20 flex-col gap-3';
const PANEL = 'flex flex-col gap-2 rounded-lg bg-accent-soft p-4';

/** No hay plan: a dónde acudir. */
function Help() {
  return (
    <div ref={reveal} className={OPENED}>
      <div role="alert" className={PANEL}>
        <p className="text-base text-text">{withPhone(FOOD_HELP.text)}</p>
        <StudyLinks ids={FOOD_HELP.evidence} />
      </div>
      <Link href="/nutricion" className={PRIMARY}>
        Volver a nutrición
      </Link>
    </div>
  );
}

interface CountingStepProps {
  value: Draft['counting'];
  /** Su meta es comer de menos. */
  cutting: boolean;
  /** Elige sin avanzar: debajo se abre algo. */
  onPick: (counting: Counting) => void;
  onOpen: () => void;
  /** Sigue; solo lleva el efecto en el plan. */
  onDone: (patch: Pick<Draft, 'counting' | 'goal' | 'goalWeightText'>) => void;
}

/** Qué siente al vigilar lo que come y, si a veces le pesa, las cinco preguntas de SCOFF. */
export default function CountingStep({ value, cutting, onPick, onOpen, onDone }: CountingStepProps) {
  /** Las cinco respuestas solo viven aquí: ni en el borrador, ni en el teléfono, ni en el servidor. */
  const [answers, setAnswers] = useState<Record<number, 'yes' | 'no'>>({});
  const [tried, setTried] = useState(false);
  const [done, setDone] = useState(false);
  const missing = SCOFF.some((_, i) => !answers[i]);
  const help = Object.values(answers).filter((a) => a === 'yes').length >= SCOFF_CUT;

  return (
    <>
      <OptionList
        label={O.QUESTIONS.counting.title}
        options={O.COUNTING}
        selected={value ?? null}
        onSelect={(counting) => {
          if (counting === value && counting !== 'no' && counting !== 'never') return;
          setAnswers({});
          setTried(false);
          setDone(false);
          if (counting === 'no' || counting === 'never') onDone({ counting });
          else onPick(counting);
        }}
      />
      {value === 'sometimes' && (
        <div ref={reveal} className={OPENED}>
          <div className={PANEL}>
            <p className="text-base text-text">{SCOFF_NOTE.intro}</p>
          </div>
          {SCOFF.map((question, i) => (
            <div key={question} className="flex flex-col gap-2">
              <p className="text-base font-semibold text-text">{question}</p>
              <OptionList
                label={question}
                options={O.YES_NO}
                columns={2}
                selected={answers[i] ?? null}
                onSelect={(answer) => {
                  // Al corregir, el resultado se vuelve a pedir.
                  setDone(false);
                  setAnswers({ ...answers, [i]: answer });
                }}
              />
            </div>
          ))}
          {!done ? (
            <>
              {tried && missing && (
                <p role="alert" className="text-sm text-danger">
                  Contesta las cinco para seguir.
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  setTried(true);
                  if (missing) return;
                  onOpen();
                  setDone(true);
                }}
                className={PRIMARY}
              >
                Siguiente
              </button>
            </>
          ) : help ? (
            <Help />
          ) : (
            <div ref={reveal} className={OPENED}>
              <div role="status" className={PANEL}>
                <p className="text-base text-text">{SCOFF_NOTE.clear}</p>
                <StudyLinks ids={SCOFF_NOTE.evidence} />
              </div>
              <button type="button" onClick={() => onDone({ counting: value })} className={PRIMARY}>
                Seguir
              </button>
            </div>
          )}
        </div>
      )}
      {value === 'yes' && <Help />}
      {value === 'private' && (
        <div ref={reveal} className={OPENED}>
          <p role="status" className="rounded-lg bg-accent-soft p-4 text-base text-text">
            {COUNTING_PRIVATE}
          </p>
          <button
            type="button"
            onClick={() => onDone({ counting: value, ...(cutting && { goal: 'maintain', goalWeightText: '' }) })}
            className={PRIMARY}
          >
            Seguir
          </button>
        </div>
      )}
    </>
  );
}
