'use client';

import { Check, ChevronDown } from 'lucide-react';
import Link from 'next/link';
import { count, num } from '../../lib/format';
import { costText, type RecipeCost } from '../../lib/market/cost';
import type { MenuItem, MenuMeal } from '../../lib/nutriplan/types';
import type { Meal } from '../../lib/validation/nutrition';

const DIARY_LABELS: Record<Meal, string> = {
  desayuno: 'Desayuno',
  comida: 'Comida',
  'pre-entreno': 'Pre-entreno',
  cena: 'Cena',
  snack: 'Snack',
  otro: 'Otro',
};

interface MenuMealCardProps {
  meal: MenuMeal;
  /** El diario del día que se está viendo. */
  diaryHref: string;
  open: boolean;
  /** Por porciones no se muestran calorías. */
  showKcal: boolean;
  /** Ya se registró desde aquí: queda como se mandó. */
  logged: boolean;
  /** Lleva otra cantidad porque una comida fue otra cosa. */
  moved: boolean;
  /** Lo que el diario ya tiene de esa comida; vacío si nada. */
  noted: string;
  sending: boolean;
  error: string;
  /** null mientras no haya con qué calcularlo. */
  cost: RecipeCost | null;
  /** Ver el precio de cada ingrediente. */
  onCost: () => void;
  /** null si no hay otro platillo posible. */
  onOther: (() => void) | null;
  /** Decir que comió otra cosa; null en un día que todavía no llega. */
  onAte: (() => void) | null;
  /** Lo anotado en el diario fue esta comida. */
  onNoted: () => void;
  onToggle: () => void;
  onItem: (item: MenuItem) => void;
  onLog: () => void;
}

const QUIET = 'min-h-12 rounded-md px-2 text-sm font-semibold text-accent disabled:opacity-50';

/** Una comida del menú: plegada dice qué es; abierta, cuánto servir. */
export default function MenuMealCard({
  meal,
  diaryHref,
  open,
  showKcal,
  logged,
  moved,
  noted,
  sending,
  error,
  cost,
  onCost,
  onOther,
  onAte,
  onNoted,
  onToggle,
  onItem,
  onLog,
}: MenuMealCardProps) {
  const id = `comida-${meal.slot}`;
  const diary = DIARY_LABELS[meal.meal];
  const already = (
    <p className="break-words text-sm text-muted">
      Ya anotaste en {diary}: {noted}.
    </p>
  );
  const priced = !!cost && cost.missing.length < cost.items.length;
  const about = priced
    ? `Cuesta ${cost.total < 1 ? '' : 'unos '}${costText(cost.total)}` +
      (cost.missing.length > 0
        ? `, sin contar ${count(cost.missing.length, 'ingrediente', 'ingredientes')}`
        : '')
    : '';
  const row = 'flex min-h-[3rem] w-full items-center justify-between gap-3 py-2 text-left';

  return (
    <section aria-label={meal.label} className="rounded-lg border border-border bg-surface px-4">
      <h2>
        <button
          id={`abrir-${meal.slot}`}
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={onToggle}
          className="flex min-h-[4.5rem] w-full items-center gap-3 py-3 text-left"
        >
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2 text-sm font-semibold text-muted">
              {meal.label}
              {logged && (
                <span className="flex items-center gap-1 text-success">
                  <Check aria-hidden="true" className="h-4 w-4" />
                  Registrada
                </span>
              )}
              {moved && <span className="text-accent">Acomodada</span>}
            </span>
            <span className="block break-words text-lg font-bold text-text">{meal.title}</span>
          </span>
          {showKcal && (
            <span className="numeric shrink-0 text-base text-text">{num(meal.macros.kcal, 0)} kcal</span>
          )}
          <ChevronDown
            aria-hidden="true"
            className={`h-5 w-5 shrink-0 text-muted ${open ? 'rotate-180' : ''}`}
          />
        </button>
      </h2>

      {/* Si ya la anotó en el diario, se pregunta sin tener que abrirla. */}
      {!open && !logged && noted && onAte && (
        <div className="flex flex-col pb-2">
          {already}
          <button type="button" onClick={onNoted} className={`${QUIET} -ml-2 w-fit`}>
            Eso fue lo que comí
          </button>
        </div>
      )}

      {open && (
        <div id={id} className="flex flex-col gap-3 pb-4">
          <ul className="divide-y divide-border border-y border-border">
            {meal.items.map((item, i) => {
              const content = (
                <>
                  <span className="min-w-0 flex-1 break-words text-base text-text">{item.name}</span>
                  <span className="numeric max-w-[50%] shrink-0 text-right text-base text-text">
                    {item.measure}
                  </span>
                </>
              );
              // La llave es el lugar: al cambiar el alimento, el foco vuelve al mismo renglón.
              return (
                <li key={i}>
                  {logged ? (
                    <div className={row}>{content}</div>
                  ) : (
                    <button type="button" onClick={() => onItem(item)} className={row}>
                      {content}
                      <span className="sr-only">, cambiar</span>
                    </button>
                  )}
                </li>
              );
            })}
          </ul>

          {/* Guarda su lugar desde que se abre: el precio puede llegar después. */}
          {meal.items.length > 0 && (
            <div className="min-h-11">
              {cost && (
                <button
                  type="button"
                  onClick={onCost}
                  className="flex min-h-11 w-full items-center justify-between gap-3 text-left"
                >
                  {about && <span className="numeric min-w-0 break-words text-sm text-text">{about}</span>}
                  <span className="shrink-0 text-sm font-semibold text-accent">Ver precios</span>
                </button>
              )}
            </div>
          )}

          {logged ? (
            // Mismo alto y lugar que los botones: un segundo toque no abre el diario.
            <div className="grid min-h-[3.5rem] grid-cols-[1fr_auto] items-center gap-2">
              <p role="status" className="text-base font-semibold text-success">
                Registrado en {diary}
              </p>
              <Link
                href={diaryHref}
                className="flex h-14 items-center px-3 text-sm font-semibold text-accent"
              >
                Ver diario
              </Link>
            </div>
          ) : (
            <>
              {noted && already}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onLog}
                  disabled={sending || meal.items.length === 0}
                  className="min-h-[3.5rem] rounded-md bg-accent px-3 text-base font-semibold text-on-accent disabled:opacity-50"
                >
                  {sending ? 'Guardando…' : 'Registrar'}
                </button>
                <button
                  type="button"
                  onClick={onOther ?? undefined}
                  disabled={!onOther || sending}
                  className="min-h-[3.5rem] rounded-md bg-surface-muted px-3 text-base font-semibold text-text disabled:opacity-50"
                >
                  Otra opción
                </button>
              </div>
              {onAte && (
                <div className={`grid gap-2 ${noted ? 'grid-cols-2' : ''}`}>
                  {noted && (
                    <button type="button" onClick={onNoted} disabled={sending} className={QUIET}>
                      Eso fue lo que comí
                    </button>
                  )}
                  <button type="button" onClick={onAte} disabled={sending} className={QUIET}>
                    {noted ? 'Comí algo más' : 'Comí fuera u otra cosa'}
                  </button>
                </div>
              )}
            </>
          )}
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
