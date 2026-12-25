#!/usr/bin/env node
/**
 * Genera lib/nutriplan/values.ts: los valores por 100 g de los alimentos de
 * los menús y de «Más o menos», copiados de data/foods-usda.json. Así el menú
 * no carga la biblioteca completa.
 *
 *   node --experimental-strip-types scripts/build-menu-values.mjs
 */
import fs from 'node:fs';
import { AWAY_SLUGS } from '../lib/nutriplan/away.ts';
import { POOL } from '../lib/nutriplan/pool.ts';

const read = (path) => new URL(path, import.meta.url);
const library = new Map(
  JSON.parse(fs.readFileSync(read('../data/foods-usda.json'), 'utf8')).map((f) => [f.slug, f]),
);

const rows = [...new Set([...POOL.map(({ slug }) => slug), ...AWAY_SLUGS])].map((slug) => {
  const food = library.get(slug);
  if (!food) throw new Error(`No está en data/foods-usda.json: ${slug}`);
  const { fiber_g, sodium_mg } = food.micronutrients;
  const per100 = [food.kcal, food.protein_g, food.carbs_g, food.fat_g, fiber_g ?? 0, sodium_mg ?? 0];
  return `  ['${slug}', ${per100.join(', ')}],`;
});

fs.writeFileSync(
  read('../lib/nutriplan/values.ts'),
  `// Generado por scripts/build-menu-values.mjs: no lo edites a mano.
import type { FoodValues } from './types';

/** slug, kcal, proteína, carbohidrato, grasa, fibra (g) y sodio (mg) por 100 g. */
const rows: [string, number, number, number, number, number, number][] = [
${rows.join('\n')}
];

export const VALUES: ReadonlyMap<string, FoodValues> = new Map(
  rows.map(([slug, kcal, protein, carbs, fat, fiber, sodium]) => [
    slug,
    { slug, kcal, protein, carbs, fat, fiber, sodium },
  ]),
);
`,
);
console.log(`${rows.length} alimentos en lib/nutriplan/values.ts`);
