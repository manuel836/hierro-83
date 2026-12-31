/**
 * Precios de hoy en internet: productos y tiendas → lo que encontró Google, con sus páginas. Puro.
 * Condiciones de Google: se enseña tal cual, solo a quien preguntó, con sus enlaces y sugerencias. La app
 * no lo guarda, no lo cambia ni lo usa en sus cuentas; si un precio sirve, la persona lo anota.
 */
import { z } from 'zod';

/** Lo más que se busca de una vez: cada producto cuesta una o dos búsquedas. */
export const MAX_SOUGHT = 8;
export const MAX_SHOPS = 2;

export const PRICES_SYSTEM = `Buscas en internet cuánto cuestan hoy unos productos en tiendas de México.
- Busca cada producto por separado en cada tienda.
- Un renglón por producto, en el orden dado: «Producto: $precio por presentación en Tienda; $precio por presentación en Tienda.»
- Solo precios que leíste en una página de esa misma tienda. No los calcules, no los recuerdes y no copies el de otra tienda.
- Si de una tienda no hay precio, no la menciones. Si de ninguna hay, escribe «Producto: sin precio en línea».
- Producto común y barato, no orgánico ni importado. Texto simple, sin introducción, sin asteriscos y sin consejos.`;

export const pricesAsk = (goods: string[], shops: string[]): string =>
  `Tiendas: ${shops.join(' y ')}.\nProductos:\n${goods.map((name) => `- ${name}`).join('\n')}`;

/** Lo que contesta Google cuando busca. Lo que no se usa se deja pasar. */
export const searchSchema = z.object({
  candidates: z
    .array(
      z.object({
        content: z.object({ parts: z.array(z.object({ text: z.string().nullish() })).nullish() }).nullish(),
        finishReason: z.string().nullish(),
        groundingMetadata: z
          .object({
            groundingChunks: z.array(z.object({ web: z.object({ uri: z.string(), title: z.string().nullish() }).nullish() })).nullish(),
            groundingSupports: z
              .array(
                z.object({
                  segment: z.object({ partIndex: z.number().nullish(), startIndex: z.number().nullish(), endIndex: z.number().nullish() }).nullish(),
                  groundingChunkIndices: z.array(z.number()).nullish(),
                }),
              )
              .nullish(),
            searchEntryPoint: z.object({ renderedContent: z.string().nullish() }).nullish(),
          })
          .nullish(),
      }),
    )
    .min(1),
});

export interface Source {
  title: string;
  url: string;
}
export interface PricesFound {
  /** Cada renglón como lo escribió, con las páginas que lo respaldan. */
  lines: { text: string; sources: Source[] }[];
  /** HTML de Google con sus búsquedas; hay que enseñarlo junto y sin cambios. */
  suggestions: string;
}

/** null si no buscó, si se cortó o si no trae las sugerencias que Google obliga a enseñar. */
export function readPrices(reply: z.infer<typeof searchSchema>): PricesFound | null {
  const [{ content, finishReason, groundingMetadata: found }] = reply.candidates;
  const parts = (content?.parts ?? []).map((part) => part.text ?? '');
  const text = parts.join('');
  const suggestions = found?.searchEntryPoint?.renderedContent ?? '';
  if (!text.trim() || !suggestions || (finishReason && finishReason !== 'STOP')) return null;
  const pages = (found?.groundingChunks ?? []).map(({ web }) =>
    web && /^https:\/\//.test(web.uri) ? { title: web.title || 'Página', url: web.uri } : null,
  );
  // Google cuenta en bytes, no en letras, y desde el inicio de cada parte.
  const bytes = new TextEncoder();
  const before = (part: number) => bytes.encode(parts.slice(0, part).join('')).length;
  let at = 0;
  const lines = text.split('\n').flatMap((line) => {
    const from = at;
    const until = from + bytes.encode(line).length;
    at = until + 1;
    if (!line.trim()) return [];
    const sources = new Map<string, Source>();
    for (const { segment, groundingChunkIndices } of found?.groundingSupports ?? []) {
      const base = before(segment?.partIndex ?? 0);
      const start = base + (segment?.startIndex ?? 0);
      const end = base + (segment?.endIndex ?? 0);
      if (end <= from || start >= until) continue;
      for (const index of groundingChunkIndices ?? []) {
        const page = pages[index];
        if (page) sources.set(page.url, page);
      }
    }
    return [{ text: line, sources: [...sources.values()] }];
  });
  return { lines, suggestions };
}
