'use client';

import { Minus, Plus, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { servedAs } from '../../lib/ai/plate';
import { nudgeAmount, type FoodRow, type ScaledMacros } from '../../lib/foods/search';
import { num, parseNumber } from '../../lib/format';
import SwapFood from './SwapFood';

/** Un renglón en revisión; `portion` null son gramos. */
export interface Row {
  key: number;
  /** Lo que escribió, o lo que se vio en la foto. */
  said: string;
  /** Salió de una foto. */
  seen: boolean;
  foodId: string | null;
  portion: number | null;
  amount: string;
  guessed: boolean;
}

interface WrittenRowProps {
  row: Row;
  food: FoodRow;
  foods: FoodRow[];
  recentIds?: string[];
  /** Porciones que suele anotar de este alimento. */
  usual?: number;
  /** Null: la cantidad no se entiende. */
  scaled: ScaledMacros | null;
  noNumbers: boolean;
  onChange: (patch: Partial<Row>) => void;
  onRemove: () => void;
}

const STEP_BUTTON =
  'flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-surface-muted text-text';
const FIELD = 'h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text';

const round2 = (n: number) => Math.round(n * 100) / 100;
const round1 = (n: number) => Math.round(n * 10) / 10;
/** Más cerca que esto de lo de siempre, no se ofrece. */
const SAME = 0.1;
/** Al cambiar de alimento los gramos no se mueven: la medida solo va si cae exacta. */
const EXACT = 0.01;

/** Un alimento reconocido: cuánto fue, en qué medida, y quitarlo si no era. */
export default function WrittenRow({
  row,
  food,
  foods,
  recentIds,
  usual,
  scaled,
  noNumbers,
  onChange,
  onRemove,
}: WrittenRowProps) {
  const portions = food.portions ?? [];
  const [swapping, setSwapping] = useState(false);
  /** Acaba de aceptar lo de siempre: su lugar se queda, para que nada brinque. */
  const [applied, setApplied] = useState(false);
  const swapButton = useRef<HTMLButtonElement>(null);
  const done = useRef<HTMLParagraphElement>(null);
  /** Ya la corrigió a mano: esa es la buena. */
  const [edited, setEdited] = useState(false);
  const typed = parseNumber(row.amount);
  /** Los gramos del renglón; 0 si la cantidad no se entiende. */
  const grams = typed > 0 ? round1(row.portion === null ? typed : typed * portions[row.portion].grams) : 0;
  const offer = usualOffer();

  /** Lo de siempre, si se aleja de lo que calculó la app. Lo que dijo la persona no se discute. */
  function usualOffer() {
    if (!usual || (grams > 0 && (edited || !(row.seen || row.guessed)))) return null;
    const wanted = round1(usual * Number(food.serving_g));
    if (!(wanted > 0) || (grams > 0 && Math.abs(wanted - grams) <= grams * SAME)) return null;
    const served = servedAs(food, wanted);
    // Una medida que no dejara «ya coincide» volvería a ofrecer lo mismo: entonces van los gramos.
    if (served.portion === null || Math.abs(wanted - served.grams!) > served.grams! * SAME) {
      return { portion: null, amount: wanted, text: `${num(wanted)} g` };
    }
    const { label } = portions[served.portion];
    const measure = served.amount === 1 ? label : `${num(served.amount!)} × ${label}`;
    return { portion: served.portion, amount: served.amount!, text: `${measure} (${num(served.grams!)} g)` };
  }

  function takeUsual() {
    if (!offer) return;
    flushSync(() => {
      setApplied(true);
      onChange({ portion: offer.portion, amount: String(offer.amount) });
    });
    // Al campo no: abriría el teclado.
    done.current?.focus({ preventScroll: true });
  }

  function closeSwap() {
    flushSync(() => setSwapping(false));
    swapButton.current?.focus({ preventScroll: true });
  }

  function swap(next: FoodRow) {
    const near = grams > 0 ? servedAs(next, grams) : null;
    const served = near && Math.abs(near.grams! - grams) > grams * EXACT ? { portion: null, amount: grams } : near;
    setApplied(false);
    onChange({
      foodId: next.id!,
      portion: served?.portion ?? null,
      amount: served ? String(served.amount) : row.amount,
      guessed: row.guessed,
    });
    closeSwap();
  }

  function edit(patch: Partial<Row>) {
    setApplied(false);
    setEdited(true);
    onChange(patch);
  }

  function step(direction: 1 | -1) {
    edit({ amount: String(nudgeAmount(parseNumber(row.amount), direction, row.portion === null)) });
  }

  /** Cambiar de medida conserva los gramos, más o menos. */
  function measure(portion: number | null) {
    const now = parseNumber(row.amount);
    const grams = row.portion === null ? now : now * portions[row.portion].grams;
    const amount =
      grams > 0
        ? String(portion === null ? Math.round(grams) : round2(grams / portions[portion].grams))
        : row.amount;
    // Cambiar de medida no cambia cuánto fue.
    onChange({ portion, amount, guessed: row.guessed });
  }

  return (
    <li className="flex flex-col gap-2 rounded-lg border border-border p-3">
      <div className="flex items-start gap-2">
        <p className="min-w-0 flex-1 break-words text-base font-semibold text-text">{food.name}</p>
        <button
          ref={swapButton}
          type="button"
          aria-label={`Cambiar ${food.name}`}
          aria-expanded={swapping}
          onClick={() => setSwapping(true)}
          className="-mt-2 flex h-12 shrink-0 items-center justify-center rounded-md px-2 text-sm font-semibold text-accent"
        >
          Cambiar
        </button>
        <button
          type="button"
          aria-label={`Quitar ${food.name}`}
          onClick={onRemove}
          className="-mr-2 -mt-2 flex h-12 w-12 shrink-0 items-center justify-center rounded-md text-muted"
        >
          <X aria-hidden="true" className="h-5 w-5" />
        </button>
      </div>
      <p className="break-words text-sm text-muted">
        {row.seen ? row.said : `«${row.said}»`}
        {!noNumbers && scaled && ` · ${num(scaled.kcal, 0)} kcal · P ${num(scaled.proteinG, 0)} g`}
      </p>
      {swapping && (
        <SwapFood food={food} foods={foods} recentIds={recentIds} onPick={swap} onCancel={closeSwap} />
      )}
      {/* En pantallas angostas la medida baja a su propio renglón. */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <button type="button" aria-label={`Menos ${food.name}`} onClick={() => step(-1)} className={STEP_BUTTON}>
            <Minus aria-hidden="true" className="h-5 w-5" />
          </button>
          <input
            type="text"
            inputMode="decimal"
            value={row.amount}
            onChange={(e) => edit({ amount: e.target.value })}
            aria-label={`Cantidad de ${food.name}`}
            aria-invalid={scaled === null}
            className={`${FIELD} w-16 min-w-0 px-1 text-center`}
          />
          <button type="button" aria-label={`Más ${food.name}`} onClick={() => step(1)} className={STEP_BUTTON}>
            <Plus aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
        <select
          value={row.portion ?? 'grams'}
          onChange={(e) => measure(e.target.value === 'grams' ? null : Number(e.target.value))}
          aria-label={`Medida de ${food.name}`}
          className={`${FIELD} min-w-[8.5rem] flex-1`}
        >
          {portions.map((p, i) => (
            <option key={i} value={i}>
              {p.label} ({num(p.grams)} g)
            </option>
          ))}
          <option value="grams">gramos</option>
        </select>
      </div>
      {offer ? (
        <button
          type="button"
          onClick={takeUsual}
          className="min-h-12 w-full rounded-md bg-accent-soft px-3 text-sm font-semibold text-accent"
        >
          Sueles anotar {offer.text}
        </button>
      ) : (
        applied && (
          <p ref={done} tabIndex={-1} role="status" className="flex min-h-12 items-center justify-center text-sm text-muted outline-none">
            Puse lo que sueles anotar.
          </p>
        )
      )}
      {scaled === null && <p className="text-sm text-danger">Escribe una cantidad válida.</p>}
      {row.guessed && <p className="text-sm text-warning">No dijiste cuánto: revisa la cantidad.</p>}
    </li>
  );
}
