/** La dirección que lleva de una serie del entreno a su análisis. */
import { describe, expect, test } from 'vitest';
import { analyzeHref, readSetLink, type SetLink } from '../lib/technique/link';

const LINK: SetLink = {
  setClientId: '3f0c2a1e-7b1d-4c55-9f3a-0d2b6a7c8e91',
  sessionId: '9b7d5c3a-1e2f-4a6b-8c0d-5e4f3a2b1c0d',
  lift: 'deadlift',
  style: 'sumo',
  kg: 182.5,
};
const search = (over: Record<string, string | null>) => {
  const query = new URLSearchParams(analyzeHref(LINK).split('?')[1]);
  for (const [key, value] of Object.entries(over)) {
    if (value === null) query.delete(key);
    else query.set(key, value);
  }
  return `?${query}`;
};

test('ida y vuelta, con estilo y sin él', () => {
  for (const link of [LINK, { ...LINK, lift: 'squat', style: null } as SetLink]) {
    const href = analyzeHref(link);
    expect(href.startsWith('/entreno/tecnica?')).toBe(true);
    expect(readSetLink(href.slice(href.indexOf('?')))).toEqual(link);
  }
});

describe('una dirección rara no liga nada', () => {
  test.each([
    ['vacía', ''],
    ['sin serie', search({ serie: null })],
    ['serie que no es un id', search({ serie: '../ajustes' })],
    ['entreno que no es un id', search({ de: 'https://otro.sitio' })],
    ['otro levantamiento', search({ que: 'curl' })],
    ['sin kilos', search({ kg: null })],
    ['cero kilos', search({ kg: '0' })],
    ['kilos que no son número', search({ kg: 'mucho' })],
    ['kilos imposibles', search({ kg: '5000' })],
  ])('%s', (_, text) => {
    expect(readSetLink(text)).toBeNull();
  });

  test('un estilo desconocido se ignora', () => {
    expect(readSetLink(search({ estilo: 'raro' }))).toEqual({ ...LINK, style: null });
  });
});
