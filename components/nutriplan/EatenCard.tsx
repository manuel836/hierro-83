'use client';

import { Check, ChevronDown } from 'lucide-react';
import Link from 'next/link';
import { num } from '../../lib/format';
import { ateTitle, type Ate } from '../../lib/nutriplan/ate';

interface EatenCardProps {
  id: string;
  label: string;
  ate: Ate;
  /** El diario del día que se está viendo. */
  diaryHref: string;
  open: boolean;
  /** Por porciones no se muestran calorías. */
  showKcal: boolean;
  /** Lo del menú ya estaba cocinado y en el refri. */
  cooked: boolean;
  onToggle: () => void;
  onBack: () => void;
}

/** Una comida que fue otra cosa: qué comió, y cómo corregirlo o volver al menú. */
export default function EatenCard({ id, label, ate, diaryHref, open, showKcal, cooked, onToggle, onBack }: EatenCardProps) {
  const panel = `comida-${id}`;
  return (
    <section aria-label={label} className="rounded-lg border border-border bg-surface px-4">
      <h2>
        <button
          id={`abrir-${id}`}
          type="button"
          aria-expanded={open}
          aria-controls={panel}
          onClick={onToggle}
          className="flex min-h-[4.5rem] w-full items-center gap-3 py-3 text-left"
        >
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2 text-sm font-semibold text-muted">
              {label}
              {ate.foods.length > 0 && (
                <span className="flex items-center gap-1 text-success">
                  <Check aria-hidden="true" className="h-4 w-4" />
                  Fue otra cosa
                </span>
              )}
            </span>
            <span className="block break-words text-lg font-bold text-text">{ateTitle(ate)}</span>
          </span>
          {showKcal && ate.foods.length > 0 && (
            <span className="numeric shrink-0 text-base text-text">{num(ate.macros.kcal, 0)} kcal</span>
          )}
          <ChevronDown
            aria-hidden="true"
            className={`h-5 w-5 shrink-0 text-muted ${open ? 'rotate-180' : ''}`}
          />
        </button>
      </h2>

      {open && (
        <div id={panel} className="flex flex-col gap-3 pb-4">
          {ate.foods.length > 0 && (
            <ul className="divide-y divide-border border-y border-border">
              {ate.foods.map(({ name, grams }, i) => (
                <li key={i} className="flex min-h-[3rem] items-center justify-between gap-3 py-2 text-base text-text">
                  <span className="min-w-0 flex-1 break-words">{name}</span>
                  {grams !== null && <span className="numeric shrink-0">{num(grams, 0)} g</span>}
                </li>
              ))}
            </ul>
          )}
          {cooked && (
            <p className="text-sm text-muted">
              Lo que ya tenías cocinado para esta comida te sirve otro día si lo congelas hoy.
            </p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onBack}
              className="min-h-[3.5rem] rounded-md bg-surface-muted px-3 text-base font-semibold text-text"
            >
              Volver al menú
            </button>
            <Link
              href={diaryHref}
              className="flex min-h-[3.5rem] items-center justify-center rounded-md bg-surface-muted px-3 text-center text-base font-semibold text-text"
            >
              {ate.foods.length > 0 ? 'Corregir en el diario' : 'Ver diario'}
            </Link>
          </div>
        </div>
      )}
    </section>
  );
}
