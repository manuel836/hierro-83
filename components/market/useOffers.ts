'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { referencesFor } from '../../lib/market/cities';
import { GOOD_BY_ID } from '../../lib/market/goods';
import { savedOffers } from '../../lib/market/snapshot';
import type { Offer } from '../../lib/market/types';
import { mergeLate, priceChunks, type Published } from '../../lib/market/week';

type ByGood = Record<string, Published>;

/** PROFECO admite 60 consultas por minuto; se deja margen para otra persona. */
const QUERIES_PER_WINDOW = 50;
const WINDOW_MS = 60_000;
/** Lo que ya se preguntó en este minuto, entre todas las pantallas. */
let spent = { from: 0, queries: 0 };
const TIMEOUT_MS = 20_000;

interface Options {
  /** `Good.id` de toda la lista, separados por coma. */
  goods: string;
  city: string | null;
  /** AAAA-MM-DD. */
  today: string;
  /** false: sin conexión, solo se usa lo guardado. */
  online: boolean;
  /** Lo que ya se tenía de esa ciudad en el teléfono. */
  known: ByGood;
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Consultas a PROFECO que cuesta preguntar por esos productos. */
const queriesFor = (goods: string[], city: string | null) =>
  goods.reduce((n, id) => n + referencesFor(GOOD_BY_ID.get(id)!, city).length + (city ? 1 : 0), 0);

/** null si no hubo respuesta. */
async function ask(goods: string[], city: string | null) {
  const query = new URLSearchParams({ goods: goods.join(','), ...(city && { city }) });
  try {
    const res = await fetch(`/api/market/prices?${query}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    return res.ok ? ((await res.json()) as { offers: Offer[]; late: string[] }) : null;
  } catch {
    return null;
  }
}

const listOf = (goods: string, byGood: ByGood): Offer[] =>
  goods.split(',').flatMap((good) => byGood[good]?.offers ?? savedOffers(good));

/**
 * Precios publicados de la lista. Los guardados salen al instante; los de hoy se
 * piden por detrás y esperan en `newer` hasta que la pantalla llame a `apply`: si
 * entraran solos, los productos cambiarían de tienda bajo el dedo.
 */
export function useOffers({ goods, city, today, online, known }: Options) {
  const [asked, setAsked] = useState<{ city: string | null; byGood: ByGood }>({ city, byGood: {} });
  const [waiting, setWaiting] = useState<{ city: string | null; byGood: ByGood } | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  /** PROFECO no contestó por todos: quedan precios de otro día. */
  const [missed, setMissed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  /** Lo que va llegando. Si la lista cambia a media búsqueda, no se pide otra vez. */
  const arriving = useRef<{ city: string | null; byGood: ByGood }>({ city, byGood: {} });

  const byGood = useMemo(
    () => ({ ...known, ...(asked.city === city ? asked.byGood : {}) }),
    [known, asked, city],
  );

  useEffect(() => {
    if (!online || !goods) return;
    if (arriving.current.city !== city) arriving.current = { city, byGood: {} };
    const fresh = arriving.current.byGood;
    const published = goods.split(',').filter((good) => GOOD_BY_ID.get(good)?.search);
    const pending = published.filter((good) => (fresh[good] ?? byGood[good])?.on !== today);
    if (pending.length === 0 && Object.keys(fresh).length === 0) return;
    let stopped = false;

    async function refresh() {
      let incomplete = false;
      let silent = 0;
      let done = published.length - pending.length;
      for (const chunk of priceChunks(pending)) {
        setProgress({ done, total: published.length });
        const queries = queriesFor(chunk, city);
        if (Date.now() - spent.from >= WINDOW_MS) spent = { from: Date.now(), queries: 0 };
        if (spent.queries + queries > QUERIES_PER_WINDOW) {
          await sleep(spent.from + WINDOW_MS - Date.now());
          spent = { from: Date.now(), queries: 0 };
        }
        spent.queries += queries;
        const answer = stopped ? null : await ask(chunk, city);
        if (stopped) return;
        const late = answer?.late ?? chunk;
        for (const good of chunk) {
          const offers = answer?.offers.filter((offer) => offer.good === good) ?? [];
          if (!late.includes(good)) fresh[good] = { on: today, offers };
          else if (offers.length > 0) {
            const before = (fresh[good] ?? byGood[good])?.offers ?? savedOffers(good);
            fresh[good] = { on: '', offers: mergeLate(before, offers) };
          }
        }
        done += chunk.length;
        incomplete ||= late.length > 0;
        silent = late.length > 0 && !answer?.offers.length ? silent + 1 : 0;
        // Dos grupos sin un solo precio: no está contestando y no hay que insistirle.
        if (silent === 2) break;
      }
      setWaiting({ city, byGood: { ...byGood, ...fresh } });
      setMissed(incomplete);
      setProgress(null);
    }

    void refresh();
    return () => {
      stopped = true;
      setProgress(null);
    };
    // `byGood` cambia al terminar y no debe reiniciar la búsqueda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goods, city, today, online, attempt]);

  const next = waiting?.city === city ? waiting.byGood : null;
  return {
    offers: useMemo(() => listOf(goods, byGood), [goods, byGood]),
    /** Las de hoy, si ya llegaron y no se están enseñando. */
    newer: useMemo(() => next && listOf(goods, next), [goods, next]),
    apply: useCallback(() => {
      if (waiting) setAsked(waiting);
      setWaiting(null);
    }, [waiting]),
    /** Lo más reciente que se sabe, para guardarlo en el teléfono. */
    byGood: next ?? byGood,
    progress,
    missed,
    retry: () => setAttempt((n) => n + 1),
  };
}
