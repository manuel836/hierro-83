'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { TicketLine } from '../../lib/ai/ticket';
import { defaultUnit, entryOf, readEntry, unitsOf, type Entry, type Unit } from '../../lib/market/entry';
import { AISLES, GOODS, GOOD_BY_ID, type Aisle } from '../../lib/market/goods';
import { contentText } from '../../lib/market/week';

/** El formulario abierto: el botón fijo de abajo lo envía. */
export const FIX_FORM = 'corregir-renglon';

interface TicketRowProps {
  line: TicketLine;
  checked: boolean;
  /** Recién corregido: el foco vuelve a su botón, aunque haya cambiado de lista. */
  focus: boolean;
  /** Se está corrigiendo este renglón. */
  open: boolean;
  /** Se está corrigiendo otro: de uno en uno, para no perder lo escrito. */
  locked: boolean;
  onToggle: () => void;
  onOpen: () => void;
  onCancel: () => void;
  onFix: (line: TicketLine) => void;
}

const FIELD = 'h-12 w-full min-w-0 rounded-md border border-border-input bg-surface px-3 text-base text-text';
const LABEL = 'flex min-w-0 flex-col gap-1 text-sm font-semibold text-text';
const AISLE_ORDER = Object.keys(AISLES) as Aisle[];

function priceText({ good, price, grams, loose }: TicketLine): string {
  const cost = `$${price.toFixed(2)}`;
  if (loose && (grams === null || grams === 1000)) return `${cost} el kilo`;
  if (grams === null) return cost;
  const content = contentText({ good: good ?? '', grams });
  return loose ? `${cost} por ${content} a granel` : `${cost} por ${content}`;
}

/** Los campos de un renglón, como si la persona los escribiera desde cero. */
function FixForm({ line, onCancel, onFix }: Pick<TicketRowProps, 'line' | 'onCancel' | 'onFix'>) {
  const [id, setId] = useState(line.good ?? '');
  const good = GOOD_BY_ID.get(id);
  const [entry, setEntry] = useState<Entry>(() => entryOf(good, line));
  const [error, setError] = useState('');
  const form = useRef<HTMLFormElement>(null);

  // Se abre debajo del renglón: sin esto queda tapado por el botón fijo.
  useEffect(() => {
    form.current?.scrollIntoView({ block: 'center' });
  }, []);

  function choose(next: string) {
    setId(next);
    const chosen = GOOD_BY_ID.get(next)!;
    // Las piezas o los litros de un producto no son los de otro.
    const same = entry.unit !== 'pieces' && unitsOf(chosen).some(([unit]) => unit === entry.unit);
    if (!same) setEntry({ ...entry, unit: defaultUnit(chosen), content: '' });
  }

  function done(event: FormEvent) {
    event.preventDefault();
    if (!good) {
      setError('Elige el producto.');
      return;
    }
    const paid = readEntry(good, entry);
    if ('error' in paid) setError(paid.error);
    else onFix({ ...line, ...paid, good: good.id, doubt: false });
  }

  return (
    <form id={FIX_FORM} ref={form} onSubmit={done} noValidate className="flex flex-col gap-3 py-2">
      <label className={LABEL}>
        Producto
        <select autoFocus value={id} onChange={(e) => choose(e.target.value)} className={FIELD}>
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
          value={entry.price}
          onChange={(e) => setEntry({ ...entry, price: e.target.value })}
          className={FIELD}
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className={LABEL}>
          Cuánto trae
          <input
            inputMode="decimal"
            autoComplete="off"
            value={entry.content}
            onChange={(e) => setEntry({ ...entry, content: e.target.value })}
            className={FIELD}
          />
        </label>
        <label className={LABEL}>
          Unidad
          <select
            value={entry.unit}
            onChange={(e) => setEntry({ ...entry, unit: e.target.value as Unit })}
            className={FIELD}
          >
            {unitsOf(good).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <button type="button" onClick={onCancel} className="min-h-11 text-sm font-semibold text-accent">
        Dejarlo como estaba
      </button>
    </form>
  );
}

/** Un renglón leído del ticket: se marca para guardarlo o se corrige ahí mismo. */
export default function TicketRow(props: TicketRowProps) {
  const { line, checked, focus, open, locked, onToggle, onOpen, onCancel, onFix } = props;
  const fixRef = useRef<HTMLButtonElement>(null);
  const good = line.good ? GOOD_BY_ID.get(line.good) : undefined;

  useEffect(() => {
    if (focus && !open) fixRef.current?.focus();
  }, [focus, open]);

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
        {!open && (
          <button
            ref={fixRef}
            type="button"
            disabled={locked}
            aria-label={`Corregir ${line.text}`}
            onClick={onOpen}
            className="min-h-11 shrink-0 px-1 text-sm font-semibold text-accent underline disabled:opacity-50"
          >
            Corregir
          </button>
        )}
      </div>
      {open && <FixForm line={line} onCancel={onCancel} onFix={onFix} />}
    </li>
  );
}
