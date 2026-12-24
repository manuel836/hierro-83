/**
 * Respaldo de precios de PROFECO (CC BY 4.0) para cuando su sitio no conteste.
 * Uso: node --experimental-strip-types scripts/build-prices.mjs [--todo]
 * Va despacio a propósito: su sitio admite 60 consultas por minuto. Guarda
 * conforme avanza; si se corta, se vuelve a correr y sigue con lo que falta de
 * hoy. Con --todo empieza de cero.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { GOODS } from '../lib/market/goods.ts';
import { offersOf, shortlist } from '../lib/market/profeco.ts';

const API = 'https://qqp.profeco.gob.mx/api/precios';
const FILE = new URL('../data/precios.json', import.meta.url);
const FRESH = ['verduras', 'frutas', 'carnes', 'pescados', 'tortilleria'];
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const today = new Date().toISOString().slice(0, 10);

const saved = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : null;
const kept = !process.argv.includes('--todo') && saved?.built === today ? saved : null;
/** Producto → sus ofertas; vacío si se preguntó y no hubo. */
const byGood = new Map(kept?.goods.map((id) => [id, kept.offers.filter((o) => o[0] === id)]) ?? []);

function save() {
  const offers = GOODS.flatMap((g) => byGood.get(g.id) ?? []);
  const head = JSON.stringify({
    source: 'PROFECO, Quién es Quién en los Precios (CC BY 4.0)',
    built: today,
    goods: GOODS.filter((g) => byGood.has(g.id)).map((g) => g.id),
  });
  const rows = offers.map((o) => JSON.stringify(o)).join(',\n');
  writeFileSync(FILE, `${head.slice(0, -1)},"offers":[\n${rows}\n]}\n`);
}

async function rowsOf(city, search) {
  const query = new URLSearchParams({ clave_ciudad: city, busqueda: search });
  for (let attempt = 1; ; attempt += 1) {
    const res = await fetch(`${API}?${query}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(20_000),
    }).catch(() => null);
    if (res?.ok) return (await res.json()).data?.productos ?? [];
    if (attempt === 5) throw new Error(`${search} en ${city}: ${res?.status ?? 'sin respuesta'}`);
    await sleep(Number(res?.headers.get('retry-after') ?? 20) * 1000);
  }
}

const asked = new Map();
const failed = [];
for (const good of GOODS.filter((g) => g.search && !byGood.has(g.id))) {
  try {
    const rows = [];
    for (const city of FRESH.includes(good.aisle) ? ['0901', '1601'] : ['0901']) {
      const key = `${city}|${good.search}`;
      if (!asked.has(key)) {
        asked.set(key, await rowsOf(city, good.search));
        await sleep(1500);
      }
      rows.push(...asked.get(key));
    }
    byGood.set(
      good.id,
      shortlist(offersOf(good, rows, 'estimate')).map((o) => [
        o.good, o.store, o.label, Math.round(o.grams), o.loose ? 1 : 0, o.price, o.seenOn,
      ]),
    );
    save();
  } catch (error) {
    failed.push(error.message);
  }
}
const empty = [...byGood].filter(([, offers]) => !offers.length).map(([id]) => id);
console.log(`${byGood.size} productos con respuesta. Sin precio: ${empty.join(', ') || 'ninguno'}.`);
if (failed.length) console.log('No contestó:', failed.join('; '));
