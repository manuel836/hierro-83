'use client';

import { Minus, Plus, X } from 'lucide-react';
import { nudgeAmount, type FoodRow, type ScaledMacros } from '../../lib/foods/search';
import { num, parseNumber } from '../../lib/format';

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

/** Un alimento reconocido: cuánto fue, en qué medida, y quitarlo si no era. */
export default function WrittenRow({ row, food, scaled, noNumbers, onChange, onRemove }: WrittenRowProps) {
  const portions = food.portions ?? [];

  function step(direction: 1 | -1) {
    onChange({ amount: String(nudgeAmount(parseNumber(row.amount), direction, row.portion === null)) });
  }

  /** Cambiar de medida conserva los gramos, más o menos. */
  function measure(portion: number | null) {
    const now = parseNumber(row.amount);
    const grams = row.portion === null ? now : now * portions[row.portion].grams;
    const amount =
      grams > 0
        ? String(portion === null ? Math.round(grams) : round2(grams / portions[portion].grams))
        : row.amount;
    onChange({ portion, amount });
  }

  return (
    <li className="flex flex-col gap-2 rounded-lg border border-border p-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="break-words text-base font-semibold text-text">{food.name}</p>
          <p className="break-words text-sm text-muted">
            {row.seen ? row.said : `«${row.said}»`}
            {!noNumbers && scaled && ` · ${num(scaled.kcal, 0)} kcal · P ${num(scaled.proteinG, 0)} g`}
          </p>
        </div>
        <button
          type="button"
          aria-label={`Quitar ${food.name}`}
          onClick={onRemove}
          className="-mr-2 -mt-2 flex h-12 w-12 shrink-0 items-center justify-center rounded-md text-muted"
        >
          <X aria-hidden="true" className="h-5 w-5" />
        </button>
      </div>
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
            onChange={(e) => onChange({ amount: e.target.value })}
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
      {scaled === null && <p className="text-sm text-danger">Escribe una cantidad válida.</p>}
      {row.guessed && <p className="text-sm text-warning">No dijiste cuánto: revisa la cantidad.</p>}
    </li>
  );
}
