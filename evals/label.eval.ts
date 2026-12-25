/**
 * ¿Lee bien las etiquetas? Con el modelo de verdad y fotos reales de productos vendidos en México, de
 * Open Food Facts (CC BY-SA). Se bajan a una carpeta temporal: aquí solo está lo que dice cada una,
 * leído a ojo en `labels.json`: de cuánto son los valores, kcal, proteína, carbohidratos, grasa y la
 * otra porción; null en lo que la foto no deja ver, y todo null si no trae tabla.
 *   npm run eval:ai -- label            CASO=7501 para algunas; LADO=1000 para otro tamaño
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import sharp from 'sharp';
import { expect, it } from 'vitest';
import { chat } from '../lib/ai/cloudflare';
import { LABEL_ASK, LABEL_PROMPT, readLabel } from '../lib/ai/label';
import { LABEL_SIDE } from '../lib/ai/photo';

interface Case {
  code: string;
  photo: string;
  truth: [base: number | null, kcal: number, protein: number, carbs: number | null, fat: number, portion: number] | null;
}

const DIR = process.env.FOTOS ?? `${tmpdir()}/etiquetas`;
const SIDE = Number(process.env.LADO ?? LABEL_SIDE);
const AGENT = 'Hierro83/1.0 (https://hierro-83.vercel.app)';
const cases = (JSON.parse(readFileSync('evals/labels.json', 'utf8')) as Case[]).filter(({ code }) => new RegExp(process.env.CASO ?? '').test(code));

async function photoOf({ code, photo }: Case): Promise<string> {
  mkdirSync(DIR, { recursive: true });
  const file = `${DIR}/${code}.jpg`;
  if (!existsSync(file)) {
    const res = await fetch(`https://images.openfoodfacts.org/images/products/${photo}`, { headers: { 'User-Agent': AGENT } });
    if (!res.ok) throw new Error(`${code}: ${res.status}`);
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  // Como la manda el teléfono.
  const small = await sharp(file, { failOn: 'none' }).rotate().resize({ width: SIDE, height: SIDE, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 72 }).toBuffer();
  return `data:image/jpeg;base64,${small.toString('base64')}`;
}

const near = (got: number | null | undefined, want: number | null) => want === null || (typeof got === 'number' && Math.abs(got - want) < 0.051);

it('lee las etiquetas', async () => {
  let [right, silent] = [0, 0];
  const queue = [...cases];
  const worker = async () => {
    for (let one = queue.shift(); one; one = queue.shift()) {
      const start = Date.now();
      const reply = await chat({ system: LABEL_PROMPT, user: LABEL_ASK, images: [await photoOf(one)], maxTokens: 900 }, { timeoutMs: 50_000 });
      const label = readLabel(reply.text);
      const [base, kcal, protein, carbs, fat, portion] = one.truth ?? [];
      const good = one.truth
        ? !!label &&
          label.serving_g === base &&
          near(label.values.kcal, kcal!) && near(label.values.protein, protein!) && near(label.values.carbs, carbs!) && near(label.values.fat, fat!) &&
          (portion ? label.portions[0]?.grams === portion : true)
        : label === null;
      if (good) right += 1;
      // Lo peor: mal y sin avisar.
      else if (label && label.doubts.length === 0) silent += 1;
      const seconds = ((Date.now() - start) / 1000).toFixed(1);
      console.log(`${good ? 'bien' : 'MAL '} ${one.code} ${seconds} s${label?.doubts.length ? ` duda en ${label.doubts}` : ''}${good ? '' : `\n  era ${JSON.stringify(one.truth)}\n  dio ${JSON.stringify(label)}\n${reply.text.replace(/^/gm, '    ')}`}`);
    }
  };
  await Promise.all([1, 2, 3, 4].map(worker));
  console.log(`Etiquetas: ${right}/${cases.length} con todos sus valores exactos; ${silent} mal y sin avisar`);
  expect(right / Math.max(1, cases.length)).toBeGreaterThanOrEqual(0.8);
}, 600_000);
