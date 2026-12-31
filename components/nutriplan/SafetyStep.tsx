'use client';

import { Check, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { Draft } from '../../lib/nutriplan/draft';
import { NUTRI_EVIDENCE } from '../../lib/nutriplan/evidence';
import { SAFETY_ITEMS, type SafetyItem } from '../../lib/nutriplan/safety';
import type { NutriEvidenceId, NutriGoal, Sex } from '../../lib/nutriplan/types';
import { PRIMARY, SECONDARY } from './Field';

const PHONE = '800 911 2000';

/** Enlaces a los estudios que respaldan un texto suelto. */
export function StudyLinks({ ids }: { ids: NutriEvidenceId[] }) {
  if (ids.length === 0) return null;
  return (
    <ul className="flex flex-col">
      {ids.map((id) => (
        <li key={id}>
          <a
            href={NUTRI_EVIDENCE[id].url}
            target="_blank"
            rel="noreferrer"
            className="flex min-h-11 items-center gap-2 text-sm font-semibold text-accent"
          >
            <ExternalLink aria-hidden="true" className="h-4 w-4 shrink-0" />
            {NUTRI_EVIDENCE[id].cite}
          </a>
        </li>
      ))}
    </ul>
  );
}

/** Lo que se abre queda a la vista, sin meterse bajo el encabezado ni el menú. Va como `ref`. */
export const reveal = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'nearest' });

/** Además lleva el foco: lo que se tocó ya no está. */
export const arrive = (el: HTMLElement | null) => {
  reveal(el);
  el?.focus({ preventScroll: true });
};

/** El teléfono de ayuda se puede tocar para llamar. */
export function withPhone(text: string) {
  const [before, after] = text.split(PHONE);
  if (after === undefined) return text;
  return (
    <>
      {before}
      <a href={`tel:${PHONE.replaceAll(' ', '')}`} className="font-semibold text-accent underline">
        {PHONE}
      </a>
      {after}
    </>
  );
}

interface SafetyStepProps {
  sex: Sex;
  goal: NutriGoal;
  /** Lo marcado vive en el cuestionario y nunca se guarda. */
  marked: string[];
  onMark: (marked: string[]) => void;
  /** Solo el efecto en el plan, sin decir por qué; y la meta, si decide no bajar. */
  /** Para suavizar el plan que ya tiene, si no se puede armar otro. */
  soften: React.ReactNode;
  onDone: (effect: Pick<Draft, 'gentle' | 'lowSodium' | 'goal' | 'goalWeightText'>) => void;
}

/** Preguntas de seguridad: decide si se puede armar el plan y con qué cuidado. */
export default function SafetyStep({ sex, goal, marked, soften, onMark, onDone }: SafetyStepProps) {
  const [reviewing, setReviewing] = useState(false);
  /** Aún no tiene el visto bueno: no se arma el plan. */
  const [waiting, setWaiting] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const items = SAFETY_ITEMS.filter((item) => !item.onlyFor || item.onlyFor.includes(sex));
  const chosen = items.filter((item) => marked.includes(item.id));
  const blocks = chosen.filter((item) => item.effect === 'block');
  const has = (effect: SafetyItem['effect']) => chosen.some((item) => item.effect === effect);
  const gentle = has('gentle');
  // Con presión alta, bajar también pide visto bueno.
  const cutting = has('low-sodium') && (goal === 'lose' || goal === 'recomp');
  const effect = { gentle, lowSodium: has('low-sodium') };

  useEffect(() => {
    if (!reviewing) return;
    window.scrollTo({ top: 0 });
    panel.current?.focus({ preventScroll: true });
  }, [reviewing]);

  if (reviewing) {
    const shown = blocks.length > 0 ? blocks : chosen;
    return (
      <>
        <div
          ref={panel}
          tabIndex={-1}
          role="alert"
          className="flex flex-col gap-3 rounded-lg bg-accent-soft p-4"
        >
          {blocks.length > 0 && (
            <p className="text-base font-semibold text-text">Con esto no puedo armarte un plan.</p>
          )}
          {shown.map((item) => (
            <div key={item.id} className="flex flex-col gap-1">
              <h2 className="text-base font-bold text-text">{item.label}</h2>
              <p className="text-base text-text">{withPhone(item.text)}</p>
              <StudyLinks ids={item.evidence} />
            </div>
          ))}
        </div>
        {/* Con el riñón enfermo, quitar el recorte no arregla la proteína: eso lo decide su médico. */}
        {(blocks.length > 0 || waiting) && !blocks.some((item) => item.id === 'kidney') && soften}
        {blocks.length > 0 ? (
          <Link href="/nutricion" className={PRIMARY}>
            Volver a nutrición
          </Link>
        ) : waiting ? (
          <>
            <p role="status" className="text-base text-text">
              Habla primero con tu médico. Mientras, puedes seguir registrando tu comida y tu peso.
            </p>
            <Link href="/nutricion" className={PRIMARY}>
              Volver a nutrición
            </Link>
          </>
        ) : (
          <>
            <button type="button" onClick={() => onDone(effect)} className={PRIMARY}>
              {gentle || cutting ? 'Ya tengo el visto bueno de mi médico' : 'Entendido, seguir'}
            </button>
            {gentle ? (
              <button type="button" onClick={() => setWaiting(true)} className={SECONDARY}>
                Todavía no lo tengo
              </button>
            ) : (
              cutting && (
                <button
                  type="button"
                  onClick={() => onDone({ ...effect, goal: 'maintain', goalWeightText: '' })}
                  className={SECONDARY}
                >
                  Todavía no: hacerlo sin bajar
                </button>
              )
            )}
          </>
        )}
        <button
          type="button"
          onClick={() => {
            setReviewing(false);
            setWaiting(false);
          }}
          className={SECONDARY}
        >
          Me equivoqué, corregir
        </button>
      </>
    );
  }

  return (
    <>
      <div role="group" aria-label="Tu salud" className="flex flex-col gap-2">
        {items.map((item) => {
          const on = marked.includes(item.id);
          return (
            <button
              key={item.id}
              type="button"
              role="checkbox"
              aria-checked={on}
              onClick={() =>
                onMark(on ? marked.filter((id) => id !== item.id) : [...marked, item.id])
              }
              className={`flex min-h-14 items-center gap-3 rounded-md border px-4 py-3 text-left ${
                on ? 'border-accent bg-accent-soft' : 'border-border bg-surface'
              }`}
            >
              <span
                aria-hidden="true"
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-sm border ${
                  on ? 'border-accent bg-accent text-on-accent' : 'border-border-input'
                }`}
              >
                {on && <Check className="h-4 w-4" />}
              </span>
              <span className="min-w-0 flex-1 text-base font-semibold text-text">{item.label}</span>
            </button>
          );
        })}
      </div>
      {/* A la vista desde el principio: casi todos contestan «Nada de esto». */}
      <div className="sticky bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-[11] bg-bg py-2">
        {chosen.length > 0 ? (
          <button type="button" onClick={() => setReviewing(true)} className={PRIMARY}>
            Seguir
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onDone({ gentle: false, lowSodium: false })}
            className={PRIMARY}
          >
            Nada de esto
          </button>
        )}
      </div>
    </>
  );
}
