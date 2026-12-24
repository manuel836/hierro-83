/** PostgREST limita las filas por respuesta: se pide por páginas. */
const PAGE_SIZE = 500;

interface PagedQuery extends PromiseLike<{ data: unknown; error: unknown }> {
  range?: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>;
}

/** `build` crea una consulta nueva cada vez, con un orden total. */
export async function fetchAll<T>(build: () => PagedQuery, code: string): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const query = build();
    const paged = typeof query.range === 'function';
    const { data, error } = await (paged
      ? query.range!(from, from + PAGE_SIZE - 1)
      : query);
    if (error) throw new Error(code);
    const page = (data ?? []) as T[];
    rows.push(...page);
    if (!paged || page.length < PAGE_SIZE) return rows;
  }
}

/** Lotes para `.in()`: la URL no admite listas largas. */
export function chunks<T>(values: T[], size = 150): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < values.length; i += size) out.push(values.slice(i, i + size));
  return out;
}
