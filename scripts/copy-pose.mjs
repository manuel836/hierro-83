#!/usr/bin/env node
/**
 * Copia a public/pose/ los programas de LiteRT, que corre el modelo que reconoce el
 * cuerpo en el análisis por video. Pesan 22 MB: no se suben al repositorio. Corre solo
 * al instalar y al compilar. La versión va en la ruta porque el teléfono los guarda.
 */
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';

const source = new URL('../node_modules/@litertjs/core/', import.meta.url);
const { version } = JSON.parse(readFileSync(new URL('package.json', source), 'utf8'));
const target = new URL(`../public/pose/litert-${version}/`, import.meta.url);
mkdirSync(target, { recursive: true });
// `compat` es para navegadores sin SIMD relajado, como Safari.
for (const name of ['litert_wasm_internal', 'litert_wasm_compat_internal']) {
  for (const extension of ['js', 'wasm']) {
    const file = `${name}.${extension}`;
    copyFileSync(new URL(`wasm/${file}`, source), new URL(file, target));
  }
}
