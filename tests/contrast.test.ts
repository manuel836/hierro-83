/**
 * Tests de contraste WCAG AA — Hierro 83 (T0).
 *
 * Lee los tokens del frontmatter de DESIGN.md (fuente normativa) y
 * calcula el ratio de contraste (luminancia relativa) para los pares
 * exigidos. Debe coincidir con scripts/contrast.mjs.
 * Objetivo: >= 4.5:1 texto de cuerpo, >= 3.0:1 borde de input.
 */
import { describe, expect, test } from 'vitest';
import { readDesignTokens } from './design-tokens';

/** Pares a verificar: [primer plano, fondo, ratio mínimo]. */
const PAIRS: Array<[string, string, number]> = [
  ['text', 'bg', 4.5],
  ['text', 'surface', 4.5],
  ['text', 'surface-muted', 4.5],
  ['text', 'accent-soft', 4.5],
  ['text-muted', 'bg', 4.5],
  ['text-muted', 'surface', 4.5],
  ['text-muted', 'surface-muted', 4.5],
  ['text-muted', 'accent-soft', 4.5],
  ['on-accent', 'accent', 4.5],
  ['on-accent', 'danger', 4.5],
  ['accent', 'bg', 4.5],
  ['accent', 'surface', 4.5],
  ['accent', 'surface-muted', 4.5],
  ['accent', 'accent-soft', 4.5],
  ['success', 'surface', 4.5],
  ['warning', 'surface', 4.5],
  ['danger', 'surface', 4.5],
  ['border-input', 'surface', 3.0],
];

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

describe.each(['colors', 'colors-dark'])('contraste WCAG AA (%s de DESIGN.md)', (block) => {
  test.each(PAIRS)('%s sobre %s >= %s:1', (fgName, bgName, min) => {
    const tokens = readDesignTokens(block);
    const ratio = contrastRatio(tokens[fgName], tokens[bgName]);
    expect(
      ratio,
      `${fgName} (${tokens[fgName]}) sobre ${bgName} (${tokens[bgName]}): ${ratio.toFixed(2)}:1 < ${min}:1`,
    ).toBeGreaterThanOrEqual(min);
  });
});
