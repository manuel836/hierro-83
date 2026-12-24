'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { TicketLine } from '../../lib/ai/ticket';
import { parseNumber } from '../../lib/format';
import { AISLES, GOODS, GOOD_BY_ID, type Aisle, type Good } from '../../lib/market/goods';
import { contentText } from '../../lib/market/week';

/** `loose`: se paga por peso; las demás, por el paquete completo. */
type Unit = 'loose' | 'kg' | 'g' | 'pieces';

interface TicketRowProps {
  line: TicketLine;
  checked: boolean;
  /** Recién corregido: el foco vuelve a su botón, aunque haya cambiado de lista. */
  focus: boolean;
  onToggle: () => void;
  onFix: (line: TicketLine) => void;
}

const FIELD = 'h-12 w-full min-w-0 rounded-md border border-border-input bg-surface px-3 text-base text-text';
const LABEL = 'flex min-w-0 flex-col gap-1 text-sm font-semibold text-text';
const AISLE_ORDER = Object.keys(AISLES) as Aisle[];
const WEIGHED: Aisle[] = ['carnes', 'pescados', 'verduras', 'frutas'];

function priceText({ good, price, grams, loose }: TicketLine): string {
  const cost = `$${price.toFixed(2)}`;
  if (loose && (grams === null || grams === 1000)) return `${cost} el kilo`;
  if (grams === null) return cost;
  const content = contentText({ good: good ?? '', grams });
  return loose ? `${cost} por ${content} a granel` : `${cost} por ${content}`;
}

interface Draft {
  good: string;
  price: string;
  content: string;
  unit: Unit;
}

/** Los campos como si la persona escribiera el precio desde cero. */
function draftOf(line: TicketLine): Draft {
  const good = line.good ? GOOD_BY_ID.get(line.good) : undefined;
  const { grams } = line;
  let unit: Unit = 'g';
  if (line.loose) unit = 'loose';
  else if (good?.piece && (grams === null || grams % good.piece.grams === 0)) unit = 'pieces';
  // Sin contenido impreso, la fruta o la carne se pagó por peso.
  else if (grams === null && good && WEIGHED.includes(good.aisle)) unit = 'loose';
  const per = unit === 'loose' ? 1000 : unit === 'pieces' ? good!.piece!.grams : 1;
  return {
    good: line.good ?? '',
    price: line.price.toFixed(2),
    content: grams === null ? '' : String(grams / per),
    unit,
  };
}

/** Un renglón leído del ticket: se marca para guardarlo o se corrige ahí mismo. */
export default function TicketRow({ line, checked, focus, onToggle, onFix }: TicketRowProps) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const fixRef = useRef<HTMLButtonElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const editing = draft !== null;
  const good: Good | undefined = line.good ? GOOD_BY_ID.get(line.good) : undefined;
  const chosen = draft ? GOOD_BY_ID.get(draft.good) : undefined;

  useEffect(() => {
    if (focus && !editing) fixRef.current?.focus();
  }, [focus, editing]);
  // Los campos se abren debajo: sin esto quedan tapados por el botón de guardar.
  useEffect(() => {
    if (editing) formRef.current?.scrollIntoView({ block: 'center' });
  }, [editing]);

  function done(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    const cost = Math.round(parseNumber(draft.price) * 100) / 100;
    const perUnit = draft.unit === 'g' ? 1 : draft.unit === 'pieces' ? (chosen?.piece?.grams ?? 1) : 1000;
    const grams = parseNumber(draft.content) * perUnit;
    if (!chosen) {
      setError('Elige el producto.');
      return;
    }
    if (!(cost > 0 && cost <= 20000)) {
      setError('Escribe el precio en pesos, por ejemplo 32.50.');
      return;
    }
    if (!(grams > 0 && grams <= 50000)) {
      setError('Escribe cuánto trae, con números. Lo máximo son 50 kg.');
      return;
    }
    setDraft(null);
    onFix({ ...line, good: chosen.id, grams, loose: draft.unit === 'loose', price: cost, doubt: false });
  }

  const printed = <span className="block break-words text-sm text-muted">{line.text}</span>;
  const amount = <span className="numeric block text-base text-text">{priceText(line)}</span>;

  return (
    <li className="py-1">
      <div className="flex items-start gap-2">
        {good ? (
          <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-start gap-3 py-1">
            <input
              type="checkbox"
              checked={checked}
              disabled={line.grams === null}
              onChange={onToggle}
              className="mt-0.5 h-5 w-5 shrink-0 accent-accent"
            />
            <span className="min-w-0 flex-1">
              <span className="block break-words text-base font-semibold text-text">{good.name}</span>
              {printed}
              {amount}
              {line.doubt && <span className="block text-sm text-warning">Revisa este: el precio no cuadra</span>}
              {line.grams === null && <span className="block text-sm text-warning">Falta cuánto trae</span>}
            </span>
          </label>
        ) : (
          <div className="min-w-0 flex-1 py-1">
            {printed}
            {amount}
          </div>
        )}
        {!draft && (
          <button
            ref={fixRef}
            type="button"
            aria-label={`Corregir ${line.text}`}
            onClick={() => {
              setDraft(draftOf(line));
              setError('');
            }}
            className="min-h-11 shrink-0 px-1 text-sm font-semibold text-accent underline"
          >
            Corregir
          </button>
        )}
      </div>

      {draft && (
        <form ref={formRef} onSubmit={done} noValidate className="flex flex-col gap-3 py-2">
          <label className={LABEL}>
            Producto
            <select
              autoFocus
              value={draft.good}
              onChange={(e) => {
                const piece = GOOD_BY_ID.get(e.target.value)?.piece;
                // Las piezas de un producto no son las de otro: se vuelve a escribir cuánto trae.
                const reset = draft.unit === 'pieces';
                setDraft({
                  ...draft,
                  good: e.target.value,
                  unit: reset ? (piece ? 'pieces' : 'g') : draft.unit,
                  content: reset ? '' : draft.content,
                });
              }}
              className={FIELD}
            >
              <option value="" disabled>
                Elige el producto
              </option>
              {AISLE_ORDER.map((aisle) => (
                <optgroup key={aisle} label={AISLES[aisle]}>
                  {GOODS.filter((g) => g.aisle === aisle).map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label className={LABEL}>
            Precio en pesos
            <input
              inputMode="decimal"
              autoComplete="off"
              value={draft.price}
              onChange={(e) => setDraft({ ...draft, price: e.target.value })}
              className={FIELD}
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className={LABEL}>
              Cuánto trae
              <input
                inputMode="decimal"
                autoComplete="off"
                value={draft.content}
                onChange={(e) => setDraft({ ...draft, content: e.target.value })}
                className={FIELD}
              />
            </label>
            <label className={LABEL}>
              Unidad
              <select
                value={draft.unit}
                onChange={(e) => setDraft({ ...draft, unit: e.target.value as Unit })}
                className={FIELD}
              >
                <option value="loose">kg a granel</option>
                <option value="kg">kg, paquete</option>
                <option value="g">g, paquete</option>
                {chosen?.piece && <option value="pieces">{chosen.piece.many}</option>}
              </select>
            </label>
          </div>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <button type="submit" className="min-h-12 rounded-md bg-surface-muted px-3 text-base font-semibold text-text">
            Listo
          </button>
        </form>
      )}
    </li>
  );
}
