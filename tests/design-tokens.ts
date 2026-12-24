import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');

/** Extrae el bloque `colors:` del frontmatter YAML de DESIGN.md. */
export function readDesignTokens(block = 'colors'): Record<string, string> {
  const md = fs.readFileSync(path.join(ROOT, 'DESIGN.md'), 'utf8');
  const frontmatter = md.match(/^---\n([\s\S]*?)\n---/);
  if (!frontmatter) throw new Error('DESIGN.md sin frontmatter');
  const colorsBlock = frontmatter[1].match(
    new RegExp(`^${block}:\\n((?:  .*\\n)+)`, 'm'),
  );
  if (!colorsBlock) throw new Error(`DESIGN.md sin bloque ${block}:`);
  const tokens: Record<string, string> = {};
  for (const line of colorsBlock[1].trim().split('\n')) {
    const m = line.match(/^\s*([\w-]+):\s*"?(#[0-9A-Fa-f]{6})"?\s*$/);
    if (m) tokens[m[1]] = m[2];
  }
  return tokens;
}
