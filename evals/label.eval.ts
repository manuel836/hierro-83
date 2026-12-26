/**
 * ¿Lee bien las etiquetas? Con el modelo de verdad y fotos reales de productos vendidos en México, de
 * Open Food Facts (CC BY-SA). Se bajan a una carpeta temporal: aquí solo está lo que dice cada una,
 * leído a ojo en `labels.json`: de cuánto son los valores, kcal, proteína, carbohidratos, grasa y la
 * otra porción; null en lo que la foto no deja ver o no dice. Unas 20 neuronas por foto.
 *   npm run eval:ai -- label            CASO='[0-4]$' para algunas
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import sharp from 'sharp';
import { expect, it } from 'vitest';
import { chat, HOW } from '../lib/ai/models';
import { LABEL_ASK, LABEL_PROMPT, readLabel, type Label } from '../lib/ai/label';
import { LABEL_PARTS, LABEL_SIDE } from '../lib/ai/photo';

interface Case {
  code: string;
  photo: string;
  /** null: la foto no trae tabla. */
  truth: [base: number | null, kcal: number, protein: number, carbs: number | null, fat: number, portion: number] | null;
}

const DIR = process.env.FOTOS ?? `${tmpdir()}/etiquetas`;
const AGENT = 'Hierro83/1.0 (https://hierro-83.vercel.app)';
const cases = (JSON.parse(readFileSync('evals/labels.json', 'utf8')) as Case[]).filter(({ code }) => new RegExp(process.env.CASO ?? '').test(code));

/** Las mismas imágenes que manda el teléfono. */
async function photosOf({ code, photo }: Case): Promise<string[]> {
  mkdirSync(DIR, { recursive: true });
  const file = `${DIR}/${code}.jpg`;
  if (!existsSync(file)) {
    const res = await fetch(`https://images.openfoodfacts.org/images/products/${photo}`, { headers: { 'User-Agent': AGENT } });
    if (!res.ok) throw new Error(`${code}: ${res.status}`);
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  const { data, info } = await sharp(file, { failOn: 'none' }).rotate().toBuffer({ resolveWithObject: true });
  return Promise.all(LABEL_PARTS.map(async ([x, y, w, h]) => {
    const part = { left: Math.floor(x * info.width), top: Math.floor(y * info.height), width: Math.floor(w * info.width), height: Math.floor(h * info.height) };
    const small = await sharp(data, { failOn: 'none' }).extract(part).resize({ width: LABEL_SIDE, height: LABEL_SIDE, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 72 }).toBuffer();
    return `data:image/jpeg;base64,${small.toString('base64')}`;
  }));
}

const RESULTS = ['bien', 'incompleta', 'avisada', 'callada'] as const;

/** `incompleta`: deja algo en blanco, y así no se puede guardar. `callada`: mal y sin avisar, lo que no debe pasar. */
function judge(label: Label | null, truth: Case['truth']): (typeof RESULTS)[number] {
  if (!truth) return !label ? 'bien' : label.doubts.length > 0 ? 'avisada' : 'callada';
  if (!label) return 'incompleta';
  const [base, kcal, protein, carbs, fat] = truth;
  // Por gramo: da igual si leyó la columna de 100 g o la de la porción.
  const scale = label.serving_g && base ? label.serving_g / base : 1;
  const pairs = Object.entries({ kcal, protein, carbs, fat }) as [keyof Label['values'], number | null][];
  const wrong = pairs.some(([key, want]) => {
    const got = label.values[key];
    return got !== null && want !== null && Math.abs(got - want * scale) > Math.max(scale === 1 ? 0.051 : 0.6, 0.012 * want * scale);
  });
  if (wrong) return label.doubts.length > 0 ? 'avisada' : 'callada';
  const blank = pairs.some(([key, want]) => want !== null && label.values[key] === null);
  return blank || (label.serving_g === null && base !== null) ? 'incompleta' : 'bien';
}

it('lee las etiquetas', async () => {
  const count = { bien: 0, incompleta: 0, avisada: 0, callada: 0 };
  let slowest = 0;
  const queue = [...cases];
  const worker = async () => {
    for (let one = queue.shift(); one; one = queue.shift()) {
      const images = await photosOf(one);
      const start = Date.now();
      const reply = await chat({ system: LABEL_PROMPT, user: LABEL_ASK, images, maxTokens: 900 }, { timeoutMs: 50_000, ...HOW.label });
      const seconds = (Date.now() - start) / 1000;
      slowest = Math.max(slowest, seconds);
      const label = readLabel(reply.text);
      const result = judge(label, one.truth);
      count[result] += 1;
      console.log(`${result.padEnd(10)} ${one.code} ${seconds.toFixed(1)} s${label?.doubts.length ? ` duda en ${label.doubts}` : ''}${result === 'bien' ? '' : `\n  era ${JSON.stringify(one.truth)}\n  dio ${JSON.stringify(label)}\n${reply.text.replace(/^/gm, '    ')}`}`);
    }
  };
  await Promise.all([1, 2, 3, 4].map(worker));
  console.log(`Etiquetas: ${cases.length}; ${RESULTS.map((one) => `${one} ${count[one]}`).join(', ')}; la más lenta, ${slowest.toFixed(1)} s`);
  expect(count.bien / Math.max(1, cases.length)).toBeGreaterThanOrEqual(0.8);
  expect(count.callada / Math.max(1, cases.length)).toBeLessThanOrEqual(0.05);
}, 600_000);
