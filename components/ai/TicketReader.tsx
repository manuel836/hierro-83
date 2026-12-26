'use client';

import { ChevronDown, X } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import type { TicketLine } from '../../lib/ai/ticket';
import { MAX_BANDS, ticketBands } from '../../lib/ai/photo';
import { count } from '../../lib/format';
import type { OwnPrice } from '../../lib/market/store';
import { STORES, STORE_ORDER, type StoreId } from '../../lib/market/types';
import BottomSheet from '../BottomSheet';
import AiGate from './AiGate';
import TicketRow, { FIX_FORM } from './TicketRow';
import { useAi } from './useAi';

interface TicketReaderProps {
  /** Sus tiendas, para elegir si el ticket no la dice. */
  stores: StoreId[];
  today: string;
  onClose: () => void;
  onSaved: (prices: OwnPrice[]) => void;
  /** Fotos que ya vienen de otra pantalla: se leen solas en cuanto hay permiso. */
  start?: File[];
}

interface Answer {
  store: StoreId | null;
  date: string | null;
  cut: boolean;
  lines: TicketLine[];
}

interface Row {
  id: number;
  line: TicketLine;
  checked: boolean;
}

const MAX_PHOTOS = 3;
const UNREADABLE = 'No pude abrir esa foto. Prueba con otra.';

const FIELD = 'h-12 w-full min-w-0 rounded-md border border-border-input bg-surface px-3 text-base text-text';
const LABEL = 'flex min-w-0 flex-col gap-1 text-sm font-semibold text-text';
const PRIMARY =
  'flex min-h-14 w-full items-center justify-center rounded-md bg-accent px-5 text-base font-semibold text-on-accent disabled:opacity-50';
const SECONDARY =
  'flex min-h-12 w-full items-center justify-center rounded-md bg-surface-muted px-5 text-base font-semibold text-text';

/** Foto con precios → la persona revisa lo leído → se guarda como sus precios. */
export default function TicketReader({ stores, today, onClose, onSaved, start }: TicketReaderProps) {
  const ai = useAi('ticket');
  const [photos, setPhotos] = useState<{ file: File; bands: string[] }[]>([]);
  const [opening, setOpening] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [cut, setCut] = useState(false);
  const [store, setStore] = useState<StoreId | ''>('');
  const [date, setDate] = useState(today);
  /** Renglón que se está corrigiendo, y el último que se corrigió. */
  const [fixing, setFixing] = useState<number | null>(null);
  const [fixed, setFixed] = useState<number | null>(null);
  /** Quiso cerrar con la revisión sin guardar. */
  const [leaving, setLeaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const busy = useRef(false);
  /** Reintentar lo mismo conserva su id; si cambió, estrena uno. */
  const ids = useRef(new Map<string, string>());
  /** Lo de `start`: se abre una sola vez y se lee solo una vez. */
  const opened = useRef(false);
  const unread = useRef(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);
  const reviewing = rows !== null;

  useEffect(() => {
    if (reviewing) titleRef.current?.focus();
  }, [reviewing]);
  useEffect(() => {
    if (done) doneRef.current?.focus();
  }, [done]);

  const tooMany = photos.length > MAX_PHOTOS;
  const options = STORE_ORDER.filter((s) => stores.includes(s) || s === store);
  const listed = rows?.filter((r) => r.line.good !== null) ?? [];
  const others = rows?.filter((r) => r.line.good === null) ?? [];
  const picked = listed.filter((r) => r.checked && r.line.grams !== null);

  function close() {
    // Un toque en el fondo no debe tirar lo leído y corregido.
    if (listed.length > 0 && !done && !leaving) {
      setLeaving(true);
      return;
    }
    ai.cancel();
    onClose();
  }

  async function addPhotos(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const files = [...(input.files ?? [])];
    // Vacío, para poder elegir la misma foto otra vez.
    input.value = '';
    // Las que elige aquí las manda la persona: puede faltarle otra parte.
    unread.current = false;
    await openPhotos(files);
  }

  async function openPhotos(files: File[]) {
    if (files.length === 0) return;
    setOpening(true);
    setPhotoError('');
    for (const file of files) {
      try {
        const bands = await ticketBands(file);
        setPhotos((prev) => [...prev, { file, bands }]);
      } catch {
        setPhotoError(UNREADABLE);
      }
    }
    setOpening(false);
  }

  async function read() {
    let bands = photos.flatMap((photo) => photo.bands);
    if (bands.length > MAX_BANDS) {
      // Varias fotos largas: cada una en menos bandas, para que quepan todas.
      const most = Math.floor(MAX_BANDS / photos.length);
      setOpening(true);
      try {
        bands = [];
        // De una en una: tres fotos abiertas a la vez no caben en la memoria de un teléfono.
        for (const { file } of photos) bands.push(...(await ticketBands(file, most)));
      } catch {
        setPhotoError(UNREADABLE);
        return;
      } finally {
        setOpening(false);
      }
    }
    const answer = await ai.ask<Answer>({ photos: bands });
    if (!answer) return;
    setStore(answer.store ?? '');
    setDate(answer.date ?? today);
    setCut(answer.cut);
    setRows(
      answer.lines.map((line, id) => ({ id, line, checked: !!line.good && !line.doubt && line.grams !== null })),
    );
  }

  useEffect(() => {
    if (opened.current || !start?.length) return;
    opened.current = true;
    unread.current = true;
    void openPhotos(start);
    // Solo al montar: lo que cambie después ya no se abre otra vez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!unread.current || opening || ai.state !== 'ready' || photos.length === 0) return;
    unread.current = false;
    if (!tooMany) void read();
    // `read` cambia en cada pintada.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opening, ai.state, photos.length]);

  function restart() {
    setLeaving(false);
    setRows(null);
    setPhotos([]);
    setPhotoError('');
  }

  const change = (id: number, next: Partial<Row>) =>
    setRows((prev) => prev && prev.map((row) => (row.id === id ? { ...row, ...next } : row)));

  async function save() {
    if (busy.current || !store) return;
    busy.current = true;
    setSending(true);
    setError('');
    const prices = picked.map(({ id, line }) => {
      const price = {
        good: line.good!,
        label: line.text.slice(0, 80),
        grams: line.grams!,
        loose: line.loose,
        price: line.price,
      };
      const key = JSON.stringify([id, store, date, price]);
      const clientId = ids.current.get(key) ?? crypto.randomUUID();
      ids.current.set(key, clientId);
      return { clientId, ...price };
    });
    try {
      const res = await fetch('/api/market/ticket', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ store, seenOn: date, prices }),
      });
      if (!res.ok) throw new Error('save_failed');
      const saved = (await res.json()) as { prices: OwnPrice[] };
      onSaved(saved.prices);
      setDone(`Listo: guardé ${count(saved.prices.length, 'precio', 'precios')} de ${STORES[store]}.`);
    } catch {
      setError('No se pudieron guardar. Inténtalo otra vez.');
    } finally {
      busy.current = false;
      setSending(false);
    }
  }

  const renderRow = (row: Row) => (
    <TicketRow
      key={row.id}
      line={row.line}
      checked={row.checked}
      focus={fixed === row.id}
      open={fixing === row.id}
      locked={fixing !== null}
      onToggle={() => change(row.id, { checked: !row.checked })}
      onOpen={() => {
        setFixing(row.id);
        setFixed(null);
      }}
      onCancel={() => {
        setFixing(null);
        setFixed(row.id);
      }}
      onFix={(line) => {
        setFixing(null);
        setFixed(row.id);
        change(row.id, { line, checked: true });
      }}
    />
  );

  function body() {
    if (done) {
      return (
        <div className="flex flex-col gap-3">
          <p role="status" className="text-base font-semibold text-success">{done}</p>
          <button ref={doneRef} type="button" onClick={close} className={PRIMARY}>
            Ver mi lista
          </button>
        </div>
      );
    }
    if (rows) {
      return (
        <div className="flex flex-col gap-3">
          <h3 ref={titleRef} tabIndex={-1} className="text-xl font-bold text-text">
            Revisa los precios
          </h3>
          {cut && (
            <p className="text-sm text-warning">
              Había mucho que leer y faltó el final. Toma otra foto de esa parte.
            </p>
          )}
          {rows.length === 0 ? (
            <>
              <p className="text-base text-text">No encontré productos en la foto.</p>
              <button type="button" onClick={restart} className={PRIMARY}>
                Probar con otra foto
              </button>
            </>
          ) : (
            <>
              <label className={LABEL}>
                Tienda
                <select value={store} onChange={(e) => setStore(e.target.value as StoreId)} className={FIELD}>
                  <option value="" disabled>
                    Elige la tienda
                  </option>
                  {options.map((s) => (
                    <option key={s} value={s}>
                      {STORES[s]}
                    </option>
                  ))}
                </select>
              </label>
              <label className={LABEL}>
                Fecha
                <input type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} className={FIELD} />
              </label>
              <div>
                <h4 className="text-base font-bold text-text">Para tu lista ({listed.length})</h4>
                <ul className="divide-y divide-border">{listed.map(renderRow)}</ul>
              </div>
              {others.length > 0 && (
                <details className="group">
                  <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 text-base font-semibold text-text">
                    Lo que no va en tu lista ({others.length})
                    <ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0 text-muted group-open:rotate-180" />
                  </summary>
                  <ul className="divide-y divide-border">{others.map(renderRow)}</ul>
                </details>
              )}
              <div className="sticky bottom-0 -mx-3 -mb-3 flex flex-col gap-2 border-t border-border bg-bg p-3">
                {error && <p role="alert" className="text-sm text-danger">{error}</p>}
                {leaving ? (
                  <>
                    <p role="alert" className="text-base text-text">
                      Si sales, se pierde lo que leí y lo que corregiste.
                    </p>
                    <button type="button" autoFocus onClick={() => setLeaving(false)} className={PRIMARY}>
                      Seguir revisando
                    </button>
                    <button type="button" onClick={close} className={SECONDARY}>
                      Salir sin guardar
                    </button>
                  </>
                ) : fixing !== null ? (
                  // Con un renglón abierto no se guarda: la corrección se perdería.
                  <button type="submit" form={FIX_FORM} className={PRIMARY}>
                    Listo
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={sending || !store || !date || date > today || picked.length === 0}
                    onClick={() => void save()}
                    className={PRIMARY}
                  >
                    {sending ? 'Guardando…' : `Guardar ${count(picked.length, 'precio', 'precios')}`}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      );
    }
    if (ai.sending) {
      return (
        <div className="flex flex-col gap-3">
          <p role="status" className="text-base text-text">Leyendo los precios… puede tardar medio minuto.</p>
          <div aria-hidden="true" className="h-2 animate-pulse rounded-full bg-accent motion-reduce:animate-none" />
          <button type="button" onClick={ai.cancel} className={SECONDARY}>
            Cancelar
          </button>
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-3">
        <p className="text-base text-text">
          Sirve tu ticket, la etiqueta del anaquel, un folleto o una captura de la app de tu tienda. De cerca y con buena
          luz. Si el ticket es largo, toma dos o tres partes, de arriba a abajo.
        </p>
        <p className="text-sm text-muted">Tapa tu nombre y los números de tu tarjeta si salen.</p>
        {ai.problem && <p role="alert" className="text-sm text-danger">{ai.problem}</p>}

        {photos.length > 0 && (
          <ul className="grid grid-cols-3 gap-2">
            {photos.map(({ bands }, i) => (
              <li key={i} className="flex min-w-0 flex-col gap-1">
                {/* eslint-disable-next-line @next/next/no-img-element -- es un data: local */}
                <img
                  src={bands[0]}
                  alt={`Foto ${i + 1}`}
                  className="h-28 w-full rounded-md border border-border object-cover object-top"
                />
                <button
                  type="button"
                  disabled={opening}
                  aria-label={`Quitar la foto ${i + 1}`}
                  onClick={() => {
                    setPhotos((prev) => prev.filter((_, at) => at !== i));
                    setPhotoError('');
                  }}
                  className="flex min-h-11 items-center justify-center gap-1 text-sm font-semibold text-accent disabled:opacity-50"
                >
                  <X aria-hidden="true" className="h-4 w-4" />
                  Quitar
                </button>
              </li>
            ))}
          </ul>
        )}

        {tooMany && <p role="alert" className="text-sm text-danger">Caben 3 fotos: quita una.</p>}
        {photoError && <p role="alert" className="text-sm text-danger">{photoError}</p>}
        {opening && <p role="status" className="text-sm text-muted">Abriendo la foto…</p>}

        {photos.length > 0 && !tooMany && (
          <button type="button" disabled={opening} onClick={() => void read()} className={PRIMARY}>
            Leer precios
          </button>
        )}
        {photos.length < MAX_PHOTOS && (
          <label
            className={`${photos.length > 0 ? SECONDARY : PRIMARY} cursor-pointer text-center focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent`}
          >
            {photos.length > 0 ? 'Añadir otra foto' : 'Tomar o elegir foto'}
            <input
              type="file"
              accept="image/*"
              multiple
              disabled={opening}
              onChange={(e) => void addPhotos(e)}
              className="sr-only"
            />
          </label>
        )}
      </div>
    );
  }

  return (
    <BottomSheet open tall title="Precios con una foto" onClose={close}>
      <div className="pt-3">
        <AiGate ai={ai} onDecline={close}>
          {body()}
        </AiGate>
      </div>
    </BottomSheet>
  );
}
