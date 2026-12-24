/** Consulta en vivo a PROFECO. Solo corre en el servidor. */
import { z } from 'zod';
import { referencesFor } from './cities';
import type { Good } from './goods';
import { offersOf, shortlist, type ProfecoRow } from './profeco';
import type { Offer } from './types';

const API = 'https://qqp.profeco.gob.mx/api/precios';
/** Lo que vale guardar una respuesta: levantan precios por semana. */
export const KEEP_SECONDS = 2 * 24 * 60 * 60;
const TIMEOUT_MS = 6000;

const rowSchema = z.object({
  producto: z.string().min(3).max(400),
  precio: z.coerce.number().positive(),
  fecha_observacion: z.string().regex(/^\d{4}-\d{2}-\d{2}/),
  cadena_comercial: z.string().min(2).max(120),
});
const bodySchema = z.object({ data: z.object({ productos: z.array(z.unknown()) }) });

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
type Reader = (city: string, search: string) => Promise<ProfecoRow[]>;

/**
 * Los renglones de una búsqueda en una ciudad; los que vengan mal se ignoran.
 * Lanza si no contesta o si no manda datos: quien guarde el resultado (la ruta)
 * solo guarda respuestas buenas.
 */
export async function rowsOf(
  city: string,
  search: string,
  fetcher: Fetcher = fetch,
): Promise<ProfecoRow[]> {
  const query = new URLSearchParams({ clave_ciudad: city, busqueda: search });
  const res = await fetcher(`${API}?${query}`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`profeco_${res.status}`);
  const { productos } = bodySchema.parse(await res.json()).data;
  const rows = productos.flatMap((row) => {
    const parsed = rowSchema.safeParse(row);
    return parsed.success ? [parsed.data] : [];
  });
  // Si cambian el formato, es un error y no «nadie vende arroz».
  if (productos.length > 0 && rows.length === 0) throw new Error('profeco_format');
  return rows;
}

/**
 * Ofertas de un producto: las de su ciudad y, para las cadenas que ahí falten,
 * las de otras ciudades, marcadas como estimado. `complete` es false si alguna
 * ciudad no contestó: sirve por ahora, pero hay que volver a preguntar.
 */
export async function liveOffers(
  good: Good,
  city: string | null,
  read: Reader = rowsOf,
): Promise<{ offers: Offer[]; complete: boolean }> {
  const { search } = good;
  if (!search) return { offers: [], complete: true };
  const ask = (cities: string[]) => Promise.allSettled(cities.map((c) => read(c, search)));
  const [own, others] = await Promise.all([
    ask(city === null ? [] : [city]),
    ask(referencesFor(good, city)),
  ]);
  const rows = (list: typeof own) => list.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  const local = offersOf(good, rows(own), 'local');
  const known = new Set(local.map((o) => o.store));
  const estimated = offersOf(good, rows(others), 'estimate').filter((o) => !known.has(o.store));
  return {
    offers: shortlist([...local, ...estimated]),
    complete: [...own, ...others].every((r) => r.status === 'fulfilled'),
  };
}
