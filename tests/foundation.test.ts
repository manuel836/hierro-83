/**
 * Tests de fundación T0 — Hierro 83.
 *
 * Ruling del coordinador (2026-12-14): el hex SOLO puede vivir en los
 * archivos de definición de tokens: app/globals.css (variables CSS :root)
 * y tailwind.config.ts (theme.extend.colors apuntando a var()).
 * El test de "no hex crudo" escanea .ts/.tsx de app/, components/, lib/
 * EXCLUYENDO tailwind.config.ts y globals.css, y además verifica que
 * los tokens existen en globals.css.
 */
import 'fake-indexeddb/auto';
import { describe, expect, test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { localSets } from '../lib/db/dexie';
import { readDesignTokens } from './design-tokens';

const ROOT = path.resolve(__dirname, '..');

/** Recorre un directorio y devuelve las rutas de archivos .ts/.tsx. */
function walkTsx(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkTsx(full));
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

/** Hex crudo: #RGB, #RGBA, #RRGGBB, #RRGGBBAA. */
const HEX_RE = /#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g;

describe('tokens', () => {
  test('no hex crudo en app/components/lib (salvo tailwind.config.ts y globals.css)', () => {
    const files = [
      ...walkTsx(path.join(ROOT, 'app')),
      ...walkTsx(path.join(ROOT, 'components')),
      ...walkTsx(path.join(ROOT, 'lib')),
    ].filter(
      (f) =>
        path.basename(f) !== 'tailwind.config.ts' &&
        path.basename(f) !== 'globals.css',
    );
    const hits: string[] = [];
    for (const file of files) {
      const src = fs.readFileSync(file, 'utf8');
      const found = src.match(HEX_RE);
      if (found) {
        hits.push(`${path.relative(ROOT, file)}: ${found.join(', ')}`);
      }
    }
    expect(hits).toEqual([]);
  });

  test.each([
    ['colors', ':root {'],
    ['colors-dark', ":root:not([data-theme='light']) {"],
    ['colors-dark', ":root[data-theme='dark'] {"],
  ])('%s de DESIGN.md coincide con «%s» en globals.css', (block, selector) => {
    const css = fs.readFileSync(path.join(ROOT, 'app', 'globals.css'), 'utf8');
    const start = css.indexOf(selector);
    expect(start).toBeGreaterThan(-1);
    const rule = css.slice(start, css.indexOf('}', start));
    const tokens = Object.entries(readDesignTokens(block));
    expect(tokens.length).toBeGreaterThanOrEqual(13);
    for (const [name, hex] of tokens) {
      expect(rule).toContain(`--color-${name}: ${hex};`);
    }
  });
});

describe('dexie offline', () => {
  test('dexie guarda una serie offline y la marca pending', async () => {
    const id = await localSets.add({ clientId: 'c1', weightKg: 100, reps: 5 });
    const saved = await localSets.get(id);
    expect(saved?.syncState).toBe('pending');
    expect(saved?.weightKg).toBe(100);
    expect(saved?.reps).toBe(5);
    expect(saved?.clientId).toBe('c1');
  });
});

describe('service worker precache (I-2, fix round 1/5)', () => {
  const swSrc = () => fs.readFileSync(path.join(ROOT, 'public', 'sw.js'), 'utf8');

  /** Entradas del precache declaradas como const SHELL = [...] en sw.js. */
  const precacheEntries = (): string[] => {
    const m = swSrc().match(/const SHELL = \[([\s\S]*?)\];/);
    expect(m, 'sw.js debe declarar const SHELL = [...]').not.toBeNull();
    return [...m![1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
  };

  test('el precache no incluye rutas de página (sin "/")', () => {
    expect(precacheEntries()).not.toContain('/');
  });

  test('cada entrada del precache existe (archivo en public/ o ruta servida)', () => {
    for (const entry of precacheEntries()) {
      // Quitar la '/' inicial: path.join descarta el prefijo si el
      // segmento es absoluto.
      const rel = entry.replace(/^\//, '');
      const inPublic = fs.existsSync(path.join(ROOT, 'public', rel));
      // Ruta servida por App Router: app/manifest.webmanifest se sirve
      // en /manifest.webmanifest sin estar en public/.
      const inApp = fs.existsSync(path.join(ROOT, 'app', rel));
      expect(
        inPublic || inApp,
        `precache: falta ${entry} (ni en public/ ni en app/)`,
      ).toBe(true);
    }
  });

  test('el install no usa cache.addAll atómico', () => {
    // Llamada real ".addAll(", no la palabra en un comentario.
    expect(swSrc()).not.toMatch(/\.addAll\s*\(/);
  });
});
