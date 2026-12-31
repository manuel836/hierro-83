'use client';

import { Camera, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import PriceForm from './PriceForm';
import { hand } from '../../lib/ai/handoff';
import type { PricesFound } from '../../lib/ai/prices';
import type { Good } from '../../lib/market/goods';
import type { OwnPrice } from '../../lib/market/store';
import { STORES, type Offer, type StoreId } from '../../lib/market/types';
import AiGate from '../ai/AiGate';
import { useAi } from '../ai/useAi';
import { SECONDARY } from '../technique/styles';

/** Los mismos topes que valida el servidor (lib/ai/prices.ts). */
const MAX_SOUGHT = 8;
export const MAX_SHOPS = 2;

interface WebPricesProps {
  /** `Good.id` de cada ingrediente, sin repetir. */
  goods: string[];
  /** Tiendas con página, la de sus precios primero. */
  stores: StoreId[];
  /** Lo que se puede hacer con lo encontrado; va debajo, fuera del bloque de Google. */
  children?: ReactNode;
}

/**
 * Precios de hoy buscados en internet. Condiciones de Google: se enseña tal cual, en su propio bloque y con
 * sus búsquedas; no se guarda en ningún lado, así que al cerrar la hoja se borra.
 */
export default function WebPrices({ goods, stores, children }: WebPricesProps) {
  if (!stores.length) return null;
  return (
    <WebSearch goods={goods.slice(0, MAX_SOUGHT)} stores={stores.slice(0, MAX_SHOPS)}>
      {children}
    </WebSearch>
  );
}

function WebSearch({ goods, stores, children }: WebPricesProps) {
  const ai = useAi('prices');
  /** Tocó el botón: si falta el permiso u otra cosa, aquí se dice. */
  const [open, setOpen] = useState(false);
  const [wanted, setWanted] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [found, setFound] = useState<PricesFound | null>(null);
  /** Cancelar o salir: lo que venga de antes ya no cuenta. */
  const turn = useRef(0);
  useEffect(() => () => void turn.current++, []);

  // El botón que tenía el foco ya no está: sigue en lo que lo reemplazó, si no se fue a otro lado.
  const here = useRef<HTMLElement>(null);
  useEffect(() => {
    if ((waiting || found) && document.activeElement === document.body) here.current?.focus({ preventScroll: true });
  }, [waiting, found]);

  async function send() {
    const mine = ++turn.current;
    setWaiting(true);
    const answer = await ai.ask<{ found: PricesFound }>({ goods, stores });
    if (turn.current !== mine) return;
    setWaiting(false);
    if (answer) setFound(answer.found);
  }

  // Al aceptar el aviso se sigue con lo que pidió.
  useEffect(() => {
    if (!wanted || ai.state !== 'ready') return;
    setWanted(false);
    void send();
  }, [wanted, ai.state]);

  function start() {
    setOpen(true);
    setWanted(true);
  }

  function cancel() {
    turn.current++;
    ai.cancel();
    setWaiting(false);
  }

  return (
    <section ref={here} tabIndex={-1} aria-label="Precios en internet" className="flex min-w-0 flex-col gap-2 outline-none">
      {found ? (
        <>
          <p role="status" className="sr-only">
            Llegaron los precios.
          </p>
          <h3 className="text-base font-semibold text-text">Lo que encontró Google</h3>
          <div>
            <ul className="flex flex-col gap-2">
              {found.lines.map((line, i) => (
                <li key={i} className="min-w-0 break-words">
                  <p className="whitespace-pre-wrap text-base text-text">{line.text}</p>
                  {line.sources.length > 0 && (
                    <div className="flex flex-wrap gap-x-4">
                      {line.sources.map(({ title, url }) => (
                        <a
                          key={url}
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex min-h-11 min-w-11 max-w-full items-center break-all text-sm font-semibold text-accent"
                        >
                          {title}
                        </a>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {/* HTML de Google: aislado, sin guiones ni acceso a la app; sus enlaces abren aparte. */}
            <iframe
              title="Búsquedas de Google"
              srcDoc={`<base target="_blank">${found.suggestions}`}
              sandbox="allow-popups allow-popups-to-escape-sandbox"
              className="block h-24 w-full border-0"
            />
          </div>
          <p className="text-sm text-muted">
            Puede equivocarse y no cambia tu costo. Si un precio te sirve, guárdalo:
          </p>
          {children}
        </>
      ) : open && ai.state !== 'ready' ? (
        <AiGate
          ai={ai}
          focus
          onDecline={() => {
            setOpen(false);
            setWanted(false);
          }}
        >
          {null}
        </AiGate>
      ) : waiting ? (
        <>
          <p role="status" className="text-base text-muted">
            Buscando en las tiendas… puede tardar 20 segundos.
          </p>
          <button type="button" onClick={cancel} className={SECONDARY}>
            Cancelar
          </button>
        </>
      ) : (
        <>
          {ai.problem && (
            <p role="alert" className="text-sm text-danger">
              {ai.problem}
            </p>
          )}
          {/* Sin usos no hay nada que reintentar hasta mañana. */}
          {!(ai.problem && ai.left === 0) && (
            <button type="button" disabled={wanted} onClick={start} className={SECONDARY}>
              {ai.problem ? (
                'Reintentar'
              ) : (
                <>
                  <Search aria-hidden="true" className="h-5 w-5 shrink-0" />
                  Buscar en internet
                </>
              )}
            </button>
          )}
          <p className="text-sm text-muted">
            La IA pregunta a Google por estos ingredientes en {stores.map((id) => STORES[id]).join(' y ')}.
          </p>
        </>
      )}
    </section>
  );
}

const CHOICE =
  'flex min-h-12 items-center justify-center gap-2 rounded-md bg-surface-muted px-2 text-center text-sm font-semibold text-text';

interface KeepPricesProps {
  /** Cada ingrediente de la comida y el precio con que se calcula su costo. */
  options: { good: Good; offer: Offer | null }[];
  /** Las tiendas en las que se buscó. */
  sought: StoreId[];
  /** Las de la persona. */
  stores: StoreId[];
  offers: Offer[];
  onSaved: (price: OwnPrice) => void;
}

/**
 * Guardar un precio que sirvió: escrito por la persona, o leído de una captura de la página de la tienda.
 * Nada sale de lo que contestó Google.
 */
export function KeepPrices({ options, sought, stores, offers, onSaved }: KeepPricesProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState(options[0].good.id);
  const [saved, setSaved] = useState<OwnPrice | null>(null);
  /** Cambiar de ingrediente a medio guardar perdería el aviso si falla. */
  const [sending, setSending] = useState(false);
  const picker = useRef<HTMLSelectElement>(null);
  const { good, offer } = options.find((option) => option.good.id === chosen) ?? options[0];
  // Lo que acaba de ver es de una tienda buscada: el mercado saldría elegido por error.
  const store = offer && sought.includes(offer.store) ? offer.store : sought[0];
  /** Lo anotado no movió el costo: a la semana le sigue conviniendo otra. */
  const elsewhere = saved && offer && offer.store !== saved.store ? STORES[offer.store] : null;

  useEffect(() => {
    if (open) picker.current?.focus();
  }, [open]);

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2">
        <button type="button" aria-expanded={open} onClick={() => setOpen(true)} className={CHOICE}>
          Anotar precio
        </button>
        <label className={`${CHOICE} cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent`}>
          <Camera aria-hidden="true" className="h-5 w-5 shrink-0" />
          Leer una captura
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(event) => {
              const photo = event.target.files?.[0];
              // Vacío, se puede elegir otra vez la misma foto.
              event.target.value = '';
              if (!photo) return;
              hand({ to: 'precios', photo });
              router.push('/nutricion/super');
            }}
          />
        </label>
      </div>
      <p className="text-sm text-muted">Abre la página de la tienda, haz una captura de sus precios y la app los lee.</p>
      {saved && (
        <p role="status" className="text-sm font-semibold text-success">
          Precio anotado.{elsewhere && ` Tu compra sigue conviniendo en ${elsewhere}.`}
        </p>
      )}
      {open && (
        <div className="flex flex-col gap-3">
          <label className="flex min-w-0 flex-col gap-1 text-sm font-semibold text-text">
            Ingrediente
            <select
              ref={picker}
              value={good.id}
              disabled={sending}
              onChange={(e) => {
                setChosen(e.target.value);
                setSaved(null);
              }}
              className="h-12 w-full min-w-0 rounded-md border border-border-input bg-surface px-3 text-base text-text"
            >
              {options.map((option) => (
                <option key={option.good.id} value={option.good.id}>
                  {option.good.name}
                </option>
              ))}
            </select>
          </label>
          {/* Con otro ingrediente empieza de cero, con su tienda y su unidad. */}
          <PriceForm
            key={good.id}
            good={good}
            offers={offers.filter((offer) => offer.good === good.id)}
            stores={stores}
            initialStore={store}
            onStart={() => setSaved(null)}
            onBusy={setSending}
            onSaved={(price) => {
              onSaved(price);
              setSaved(price);
            }}
          />
        </div>
      )}
    </div>
  );
}
