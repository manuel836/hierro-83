/** Precios en internet: qué se pregunta y cómo se lee lo que contesta Google. */
import { describe, expect, test } from 'vitest';
import { pricesAsk, readPrices, searchSchema } from '../lib/ai/prices';

const bytes = (text: string) => new TextEncoder().encode(text).length;
const TEXT = 'Jamón de piña: $50 el kg en Walmart.\n\nPlátano: $30 en Soriana; $28 en Chedraui.\nAtún: sin precio en línea';
/** Lo que respalda un trozo del texto, contado en bytes como lo manda Google. */
const support = (part: string, ...groundingChunkIndices: number[]) => {
  const startIndex = bytes(TEXT.slice(0, TEXT.indexOf(part)));
  return { segment: { startIndex, endIndex: startIndex + bytes(part) }, groundingChunkIndices };
};
const page = (uri: string, title?: string) => ({ web: { uri, title } });

function reply(over: { finishReason?: string; renderedContent?: string; text?: string } = {}) {
  const { finishReason = 'STOP', renderedContent = '<div>búsquedas</div>', text = TEXT } = over;
  return searchSchema.parse({
    candidates: [
      {
        content: { parts: [{ text: text.slice(0, 10) }, { text: text.slice(10) }] },
        finishReason,
        groundingMetadata: {
          groundingChunks: [
            page('https://a.mx/1', 'a.mx'),
            page('http://b.mx/2', 'b.mx'),
            page('javascript:alert(1)', 'mala'),
            page('https://c.mx/3'),
            page('https://d.mx/4', 'd.mx'),
          ],
          groundingSupports: [
            support('$50 el kg en Walmart.', 0, 1, 2),
            support('$30 en Soriana', 3),
            support('$28 en Chedraui.', 4, 3),
          ],
          searchEntryPoint: { renderedContent },
        },
      },
    ],
  });
}

test('pide cada producto en las tiendas', () => {
  expect(pricesAsk(['Huevo', 'Arroz'], ['Walmart', 'Soriana'])).toBe('Tiendas: Walmart y Soriana.\nProductos:\n- Huevo\n- Arroz');
});

describe('lo que contesta', () => {
  test('en varias partes, cada página cae en su renglón y no en el de antes', () => {
    const [first, second] = ['Piña: $20.\n', 'Arroz: $30.'];
    const found = readPrices(
      searchSchema.parse({
        candidates: [
          {
            content: { parts: [{ text: first }, { text: second }] },
            finishReason: 'STOP',
            groundingMetadata: {
              groundingChunks: [page('https://a.mx/1', 'a.mx'), page('https://d.mx/4', 'd.mx')],
              groundingSupports: [
                { segment: { startIndex: 0, endIndex: bytes('Piña: $20.') }, groundingChunkIndices: [0] },
                { segment: { partIndex: 1, startIndex: 0, endIndex: bytes(second) }, groundingChunkIndices: [1] },
              ],
              searchEntryPoint: { renderedContent: '<div></div>' },
            },
          },
        ],
      }),
    )!;
    expect(found.lines.map(({ text, sources }) => [text, sources.map(({ title }) => title)])).toEqual([
      ['Piña: $20.', ['a.mx']],
      ['Arroz: $30.', ['d.mx']],
    ]);
  });

  test('cada renglón tal cual, con sus páginas aunque haya acentos', () => {
    expect(readPrices(reply())).toEqual({
      suggestions: '<div>búsquedas</div>',
      lines: [
        // La de http y la de javascript no salen.
        { text: 'Jamón de piña: $50 el kg en Walmart.', sources: [{ title: 'a.mx', url: 'https://a.mx/1' }] },
        {
          text: 'Plátano: $30 en Soriana; $28 en Chedraui.',
          sources: [{ title: 'Página', url: 'https://c.mx/3' }, { title: 'd.mx', url: 'https://d.mx/4' }],
        },
        { text: 'Atún: sin precio en línea', sources: [] },
      ],
    });
  });

  test.each([
    ['sin sugerencias', { renderedContent: '' }],
    ['cortado', { finishReason: 'MAX_TOKENS' }],
    ['vacío', { text: '  ' }],
  ])('%s: no sirve', (_, over) => {
    expect(readPrices(reply(over))).toBeNull();
  });
});
