#!/usr/bin/env node
/**
 * Contraste WCAG AA — Hierro 83 (T0).
 * Lee los tokens del frontmatter de DESIGN.md (fuente normativa),
 * calcula el ratio de contraste (luminancia relativa) e imprime
 * cada par con ratio y PASS/FAIL. Exit 1 si alguno falla.
 * Objetivo: >= 4.5:1 texto de cuerpo, >= 3.0:1 borde de input.
 * Debe coincidir con tests/contrast.test.ts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);

/** Pares a verificar: [primer plano, fondo, ratio mínimo]. */
const PAIRS = [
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

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fg, bg) {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

function readDesignTokens(block) {
  const md = fs.readFileSync(path.join(ROOT, 'DESIGN.md'), 'utf8');
  const frontmatter = md.match(/^---\n([\s\S]*?)\n---/);
  if (!frontmatter) throw new Error('DESIGN.md sin frontmatter');
  const colorsBlock = frontmatter[1].match(
    new RegExp(`^${block}:\\n((?:  .*\\n)+)`, 'm'),
  );
  if (!colorsBlock) throw new Error(`DESIGN.md sin bloque ${block}:`);
  const tokens = {};
  for (const line of colorsBlock[1].trim().split('\n')) {
    const m = line.match(/^\s*([\w-]+):\s*"?(#[0-9A-Fa-f]{6})"?\s*$/);
    if (m) tokens[m[1]] = m[2];
  }
  return tokens;
}

let failed = 0;
for (const block of ['colors', 'colors-dark']) {
  const tokens = readDesignTokens(block);
  console.log(`\n${block}`);
  for (const [fgName, bgName, min] of PAIRS) {
    const ratio = contrastRatio(tokens[fgName], tokens[bgName]);
    const ok = ratio >= min;
    if (!ok) failed += 1;
    console.log(
      `${fgName} (${tokens[fgName]}) sobre ${bgName} (${tokens[bgName]}): ${ratio.toFixed(2)}:1 — ${ok ? 'PASS' : 'FAIL'} (mínimo ${min}:1)`,
    );
  }
}

if (failed > 0) {
  console.error(`\n${failed} par(es) por debajo de AA.`);
  process.exit(1);
}
console.log('\nTodos los pares pasan AA.');
