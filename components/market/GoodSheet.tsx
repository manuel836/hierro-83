'use client';

import { useRef, useState, type FormEvent } from 'react';
import BottomSheet from '../BottomSheet';
import GoodPhoto from './GoodPhoto';
import { count } from '../../lib/format';
import { choose } from '../../lib/market/basket';
import { defaultUnit, readEntry, unitsOf, type Unit } from '../../lib/market/entry';
import type { Good } from '../../lib/market/goods';
import { amountText } from '../../lib/market/needs';
import type { OwnPrice } from '../../lib/market/store';
import { STORES, STORE_ORDER, type Need, type Offer, type StoreId } from '../../lib/market/types';
import { contentText, offerLine, pesos } from '../../lib/market/week';
import { shortDate } from '../../lib/stats/calendar';
import { toLocalDate } from '../../lib/stats/calendar';

interface GoodSheetProps {
  good: Good;
  need: Need;
  /** Publicadas y anotadas. */
  offers: Offer[];
  /** Los precios anotados de este producto. */
  mine: OwnPrice[];
  stores: StoreId[];
  today: string;
  onClose: () => void;
  onHave: () => void;
  onSaved: (price: OwnPrice) => void;
  onDeleted: (id: string) => void;
}

const FIELD = 'h-12 w-full min-w-0 rounded-md border border-border-input bg-surface px-3 text-base text-text';
const LABEL = 'flex min-w-0 flex-col gap-1 text-sm font-semibold text-text';
const SECONDARY = 'min-h-[3.5rem] rounded-md bg-surface-muted px-3 text-base font-semibold text-text';
const OFFLINE = 'Sin conexión: no se guardó. Inténtalo cuando vuelva la señal.';

/** En lo que se pide por peso, la etiqueta dice cuánto cuesta 1 kg. */
function usualUnit(good: Good, offers: Offer[]): Unit {
  if (good.piece || good.liquid || offers.length === 0) return defaultUnit(good);
  return offers.filter((offer) => offer.loose).length * 2 > offers.length ? 'loose' : 'g';
}

const seen = (offer: Offer) => {
  if (offer.source === 'mine') return `tu precio, ${shortDate(offer.seenOn)}`;
  return offer.source === 'estimate' ? `${shortDate(offer.seenOn)} · estimado` : shortDate(offer.seenOn);
};

/** Un producto: cuánto cuesta en cada tienda y los precios que la persona anota. */
export default function GoodSheet({
  good,
  need,
  offers,
  mine,
  stores,
  today,
  onClose,
  onHave,
  onSaved,
  onDeleted,
}: GoodSheetProps) {
  const allowed = STORE_ORDER.filter((store) => stores.includes(store));
  const prices = allowed.map((id) => ({ id, choice: choose(need, offers, [id], today) }));
  const unknown = prices.find(({ choice }) => !choice)?.id;
  const [adding, setAdding] = useState(false);
  const [store, setStore] = useState<StoreId>(allowed[0]);
  const [price, setPrice] = useState('');
  const [unit, setUnit] = useState<Unit>(() => usualUnit(good, offers));
  const [content, setContent] = useState(unit === 'loose' ? '1' : '');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const busy = useRef(false);
  /** Reintentar lo mismo conserva su id; si cambió, estrena uno. */
  const attempt = useRef<{ key: string; id: string } | null>(null);

  async function run(task: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setSending(true);
    setError('');
    setStatus('');
    try {
      await task();
    } catch {
      setError(OFFLINE);
    } finally {
      busy.current = false;
      setSending(false);
    }
  }

  function save(event: FormEvent) {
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
    void run(async () => {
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
      onSaved(saved.price);
      setAdding(false);
      setPrice('');
      setStatus('Precio anotado.');
    });
  }

  const remove = (id: string) =>
    run(async () => {
      const res = await fetch('/api/market/prices', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      // 404: ya no estaba.
      if (!res.ok && res.status !== 404) {
        setError('No se pudo quitar el precio. Inténtalo otra vez.');
        return;
      }
      onDeleted(id);
      setStatus('Precio quitado.');
    });

  return (
    <BottomSheet open title={good.name} onClose={onClose}>
      <div className="flex flex-col gap-3 pt-3">
        <div className="flex items-center gap-3">
          <GoodPhoto id={good.id} className="h-24 w-24 shrink-0" />
          <div className="flex min-w-0 flex-col gap-1 break-words">
            <p className="numeric text-base text-text">Te falta: {amountText(need)}</p>
            {good.freezes && good.keeps <= 5 && (
              <p className="text-sm text-muted">Congela lo que no uses en {count(good.keeps, 'día', 'días')}</p>
            )}
          </div>
        </div>

        <ul className="divide-y divide-border border-y border-border">
          {prices.map(({ id, choice }) => (
            <li key={id} className="flex items-start justify-between gap-3 py-2">
              <div className="min-w-0 break-words">
                <p className="text-base font-semibold text-text">{STORES[id]}</p>
                {choice && (
                  <>
                    {offerLine(choice) && <p className="text-sm text-text">{offerLine(choice)}</p>}
                    <p className="text-sm text-muted">{seen(choice.offer)}</p>
                  </>
                )}
              </div>
              <p className={`numeric shrink-0 text-base ${choice ? 'text-text' : 'text-muted'}`}>
                {choice ? pesos(choice.cost) : 'sin precio'}
              </p>
            </li>
          ))}
        </ul>

        {unknown && (
          <div>
            {prices.every(({ choice }) => !choice) && (
              <p className="text-base text-text">Nadie publica su precio. Anótalo, o manda una foto de su etiqueta.</p>
            )}
            <a
              href={`https://www.google.com/search?q=${encodeURIComponent(`precio ${good.name} ${STORES[unknown]}`)}`}
              target="_blank"
              rel="noreferrer"
              className="flex min-h-11 w-fit items-center text-sm font-semibold text-accent"
            >
              Buscar su precio en internet
            </a>
          </div>
        )}

        {mine.length > 0 && (
          <div>
            <h3 className="text-sm font-semibold text-muted">Tus precios</h3>
            <ul className="divide-y divide-border">
              {mine.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-1">
                  <p className="numeric min-w-0 break-words text-sm text-text">
                    {STORES[p.store]}: ${p.price.toFixed(2)} por {p.loose ? `${contentText(p)} a granel` : contentText(p)},{' '}
                    {shortDate(p.seenOn)}
                  </p>
                  <button
                    type="button"
                    disabled={sending}
                    aria-label={`Quitar el precio de ${STORES[p.store]}`}
                    onClick={() => void remove(p.id)}
                    className="min-h-11 shrink-0 px-2 text-sm font-semibold text-accent underline disabled:opacity-50"
                  >
                    Quitar
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {status && <p role="status" className="text-sm font-semibold text-success">{status}</p>}

        {adding ? (
          <form onSubmit={save} noValidate className="flex flex-col gap-3">
            <label className={LABEL}>
              Tienda
              <select value={store} onChange={(e) => setStore(e.target.value as StoreId)} className={FIELD}>
                {allowed.map((id) => (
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
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={onHave} className={SECONDARY}>
              Ya lo tengo
            </button>
            <button
              type="button"
              onClick={() => {
                setAdding(true);
                setStatus('');
              }}
              className={SECONDARY}
            >
              Anotar precio
            </button>
          </div>
        )}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </BottomSheet>
  );
}
