#!/usr/bin/env node
/**
 * Pasa docs/evidencia-*.md a data/estudios.json, que es lo que lee la IA al
 * contestar dudas. Córrelo al cambiar esos documentos; lo vigila
 * tests/ai-studies.test.ts.
 *
 *   npm run build:studies
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const root = new URL('..', import.meta.url).pathname;
// Vite entiende las importaciones sin extensión del proyecto.
const vite = await createServer({ root, configFile: false, server: { middlewareMode: true }, logLevel: 'error' });
const { buildStudies } = await vite.ssrLoadModule('/lib/ai/studies.ts');
const read = (name) => readFileSync(`${root}docs/evidencia-${name}.md`, 'utf8');
const studies = buildStudies(read('rutinas'), read('nutricion'));
writeFileSync(`${root}data/estudios.json`, `[\n${studies.map((s) => JSON.stringify(s)).join(',\n')}\n]\n`);
console.log(`Estudios: ${studies.length} trozos`);
await vite.close();
