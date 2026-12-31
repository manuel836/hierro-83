'use client';

import { useRef, useState, type FormEvent } from 'react';
import { defaultUnit, readEntry, unitsOf, type Unit } from '../../lib/market/entry';
import type { Good } from '../../lib/market/goods';
import type { OwnPrice } from '../../lib/market/store';
import { STORES, type Offer, type StoreId } from '../../lib/market/types';
import { toLocalDate } from '../../lib/stats/calendar';

const FIELD = 'h-12 w-full min-w-0 rounded-md border border-border-input bg-surface px-3 text-base text-text';
const LABEL = 'flex min-w-0 flex-col gap-1 text-sm font-semibold text-text';
export const OFFLINE = 'Sin conexión: no se guardó. Inténtalo cuando vuelva la señal.';

/** En lo que se pide por peso, la etiqueta dice cuánto cuesta 1 kg. */
function usualUnit(good: Good, offers: Offer[]): Unit {
  if (good.piece || good.liquid || offers.length === 0) return defaultUnit(good);
  return offers.filter((offer) => offer.loose).length * 2 > offers.length ? 'loose' : 'g';
}

interface PriceFormProps {
  good: Good;
  /** Las de ese producto: dicen en qué unidad se suele vender. */
  offers: Offer[];
  stores: StoreId[];
  /** La que sale elegida; sin ella, la primera. */
  initialStore?: StoreId;
  /** Cerrado no pinta nada, pero recuerda tienda, unidad y cuánto trae. */
  open?: boolean;
  /** Empieza a guardar: lo que se dijo antes ya no vale. */
  onStart: () => void;
  onBusy?: (busy: boolean) => void;
  onSaved: (price: OwnPrice) => void;
}

/** Anotar el precio de un producto. */
export default function PriceForm({ good, offers, stores, initialStore, open = true, onStart, onBusy, onSaved }: PriceFormProps) {
  const [store, setStore] = useState<StoreId>(initialStore ?? stores[0]);
  const [price, setPrice] = useState('');
  const [unit, setUnit] = useState<Unit>(() => usualUnit(good, offers));
  const [content, setContent] = useState(unit === 'loose' ? '1' : '');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);
  /** Reintentar lo mismo conserva su id; si cambió, estrena uno. */
  const attempt = useRef<{ key: string; id: string } | null>(null);

  async function save(event: FormEvent) {
    event.preventDefault();
    const paid = readEntry(good, { price, content, unit });
    if ('error' in paid) {
      setError(paid.error);
      return;
    }
    const body = { store, good: good.id, label: '', ...paid };
    const key = JSON.stringify(body);
    if (attempt.current?.key !== key) attempt.current = { key, id: crypto.randomUUID() };
    const clientId = attempt.current.id;
    if (busy.current) return;
    busy.current = true;
    setSending(true);
    onBusy?.(true);
    setError('');
    onStart();
    try {
      const res = await fetch('/api/market/prices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body, clientId, seenOn: toLocalDate(new Date()) }),
      });
      if (!res.ok) {
        setError('No se pudo guardar el precio. Inténtalo otra vez.');
        return;
      }
      const saved = (await res.json()) as { price: OwnPrice };
      attempt.current = null;
      setPrice('');
      onSaved(saved.price);
    } catch {
      setError(OFFLINE);
    } finally {
      busy.current = false;
      setSending(false);
      onBusy?.(false);
    }
  }

  if (!open) return null;

  return (
    <>
      <form onSubmit={save} noValidate className="flex flex-col gap-3">
        <label className={LABEL}>
          Tienda
          <select value={store} onChange={(e) => setStore(e.target.value as StoreId)} className={FIELD}>
            {stores.map((id) => (
              <option key={id} value={id}>
                {STORES[id]}
              </option>
            ))}
          </select>
        </label>
        <label className={LABEL}>
          Precio en pesos
          <input
            inputMode="decimal"
            autoComplete="off"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className={FIELD}
          />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className={LABEL}>
            Cuánto trae
            <input
              inputMode="decimal"
              autoComplete="off"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className={FIELD}
            />
          </label>
          <label className={LABEL}>
            Unidad
            <select value={unit} onChange={(e) => setUnit(e.target.value as Unit)} className={FIELD}>
              {unitsOf(good).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <button
          type="submit"
          disabled={sending}
          className="min-h-[3.5rem] rounded-md bg-accent px-3 text-base font-semibold text-on-accent disabled:opacity-50"
        >
          {sending ? 'Guardando…' : 'Guardar precio'}
        </button>
      </form>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </>
  );
}
