'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { newQuestion } from '../../lib/nutriplan/draft';
import type { NutriPlanView } from '../../lib/nutriplan/store';
import { SECONDARY } from './Field';

const TEXT = {
  allergy:
    'Si alguna de tus alergias te ha causado una reacción grave, o te recetaron adrenalina, tu plan debe ir sin menú.',
  cardio:
    'Si haces más de 10 horas de cardio a la semana, no te conviene comer de menos. Con más de 5, tampoco ir rápido.',
} as const;

/** Aviso a los planes de antes: hay una pregunta nueva que puede cambiarles el plan. */
export default function NewQuestion({ plan }: { plan: Pick<NutriPlanView, 'id' | 'answers' | 'startedOn'> }) {
  const kind = newQuestion(plan.answers, plan.startedOn);
  const key = `h83-pregunta-${kind}-${plan.id}`;
  /** Hasta leer el teléfono no se enseña: así no aparece y se quita. */
  const [seen, setSeen] = useState(true);

  useEffect(() => {
    try {
      setSeen(localStorage.getItem(key) !== null);
    } catch {
      setSeen(false);
    }
  }, [key]);

  if (!kind || seen) return null;
  return (
    <section aria-label="Pregunta nueva sobre tu salud" className="flex flex-col gap-3 rounded-lg bg-accent-soft p-4">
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
