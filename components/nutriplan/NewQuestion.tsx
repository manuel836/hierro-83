'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { newQuestions } from '../../lib/nutriplan/draft';
import type { NutriPlanView } from '../../lib/nutriplan/store';
import { SECONDARY } from './Field';

const TEXT = {
  allergy:
    'Si alguna de tus alergias te ha causado una reacción grave, o te recetaron adrenalina, tu plan debe ir sin menú.',
  cardio:
    'Si haces más de 10 horas de cardio a la semana, no te conviene comer de menos. Con más de 5, tampoco ir rápido.',
} as const;
const LABEL = { allergy: 'Pregunta nueva sobre tus alergias', cardio: 'Pregunta nueva sobre tu cardio' } as const;

function Notice({ kind, planId }: { kind: keyof typeof TEXT; planId: string }) {
  const key = `h83-pregunta-${kind}-${planId}`;
  /** Hasta leer el teléfono no se enseña: así no aparece y se quita. */
  const [seen, setSeen] = useState(true);

  useEffect(() => {
    try {
      setSeen(localStorage.getItem(key) !== null);
    } catch {
      setSeen(false);
    }
  }, [key]);

  if (seen) return null;
  return (
    <section aria-label={LABEL[kind]} className="flex flex-col gap-3 rounded-lg bg-accent-soft p-4">
      <p className="text-base text-text">{TEXT[kind]}</p>
      <Link href="/nutricion/plan?rehacer=1" className={SECONDARY}>
        Es mi caso: rehacer mi plan
      </Link>
      <button
        type="button"
        onClick={() => {
          setSeen(true);
          try {
            localStorage.setItem(key, '1');
          } catch {
            // Sin almacenamiento vuelve a salir la próxima vez.
          }
        }}
        className="h-12 text-sm font-semibold text-text"
      >
        No es mi caso
      </button>
    </section>
  );
}

/** Avisos a los planes de antes: hay preguntas nuevas que pueden cambiarles el plan. */
export default function NewQuestion({ plan }: { plan: Pick<NutriPlanView, 'id' | 'answers' | 'startedOn'> }) {
  return newQuestions(plan.answers, plan.startedOn).map((kind) => (
    <Notice key={`${kind}-${plan.id}`} kind={kind} planId={plan.id} />
  ));
}
