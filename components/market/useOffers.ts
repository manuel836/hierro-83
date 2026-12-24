'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { GOOD_BY_ID } from '../../lib/market/goods';
import { savedOffers } from '../../lib/market/snapshot';
import type { Offer } from '../../lib/market/types';
import { priceChunks, type Published } from '../../lib/market/week';

type ByGood = Record<string, Published>;

/** Con ciudad propia hacen falta más consultas y PROFECO admite 60 por minuto. */
const PACE_MS = 7000;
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

/**
 * Precios publicados de la lista. Los guardados salen al instante; los de hoy se
 * piden por detrás y entran todos juntos al final, para que la recomendación no
 * cambie varias veces mientras se lee.
 */
export function useOffers({ goods, city, today, online, known }: Options) {
  const [asked, setAsked] = useState<{ city: string | null; byGood: ByGood }>({ city, byGood: {} });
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
    let stopped = false;

    async function refresh() {
      let incomplete = false;
      let silent = 0;
      let done = published.length - pending.length;
      for (const [i, chunk] of priceChunks(pending).entries()) {
        setProgress({ done, total: published.length });
        if (i > 0 && city) await sleep(PACE_MS);
        const answer = stopped ? null : await ask(chunk, city);
        if (stopped) return;
        const late = answer?.late ?? chunk;
        for (const good of chunk) {
          const offers = answer?.offers.filter((offer) => offer.good === good) ?? [];
          if (!late.includes(good)) fresh[good] = { on: today, offers };
          // Lo incompleto no pisa los precios completos de otro día.
          else if (offers.length > 0 && !byGood[good]) fresh[good] = { on: '', offers };
        }
        done += chunk.length;
        incomplete ||= late.length > 0;
        silent = late.length === chunk.length ? silent + 1 : 0;
        // Dos grupos sin respuesta: no está contestando y no hay que insistirle.
        if (silent === 2) break;
      }
      setAsked({ city, byGood: { ...byGood, ...fresh } });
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

  const offers = useMemo(
    () => goods.split(',').flatMap((good) => byGood[good]?.offers ?? savedOffers(good)),
    [goods, byGood],
  );
  return { offers, byGood, progress, missed, retry: () => setAttempt((n) => n + 1) };
}
