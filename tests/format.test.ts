import { describe, expect, test } from 'vitest';
import { parseNumber } from '../lib/format';

describe('números escritos a mano', () => {
  test.each([
    ['12.50', 12.5],
    ['12,50', 12.5],
    ['1,250', 1250],
    ['1,250.5', 1250.5],
    ['12,500,000', 12_500_000],
    ['0,5', 0.5],
    ['0,750', 0.75],
    [' 900 ', 900],
    ['1250', 1250],
  ])('«%s» es %d', (text, value) => {
    expect(parseNumber(text)).toBe(value);
  });

  test.each(['', '  ', 'doce', '1.2.3', '12 kg'])('«%s» no es un número', (text) => {
    expect(parseNumber(text)).toBeNaN();
  });
});
