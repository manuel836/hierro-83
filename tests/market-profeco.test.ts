/** Precios de PROFECO: reconocer cada renglón, juntar sucursales y consultar en vivo. Sin red. */
import { describe, expect, test, vi } from 'vitest';
import { GOOD_BY_FOOD, GOOD_BY_ID, GOODS } from '../lib/market/goods';
import { liveOffers, rowsOf } from '../lib/market/live';
import { offerOf, offersOf, shortlist, type ProfecoRow } from '../lib/market/profeco';
import type { Offer } from '../lib/market/types';
import { POOL } from '../lib/nutriplan/pool';

const good = (id: string) => GOOD_BY_ID.get(id)!;
const row = (producto: string, precio = 50, cadena = 'WAL-MART', fecha = '2026-12-22'): ProfecoRow => ({
  producto,
  precio,
  cadena_comercial: cadena,
  fecha_observacion: fecha,
});
const read = (id: string, producto: string, cadena?: string) =>
  offerOf(good(id), row(producto, 50, cadena), 'estimate');

describe('qué se compra', () => {
  test('todo alimento del menú tiene su producto, una sola vez, y rinde algo posible', () => {
    expect(POOL.map((f) => f.slug).filter((slug) => !GOOD_BY_FOOD.has(slug))).toEqual([]);
    const listed = GOODS.flatMap((g) => Object.keys(g.foods));
    expect(new Set(listed).size).toBe(listed.length);
    expect(new Set(GOODS.map((g) => g.id)).size).toBe(GOODS.length);
    for (const g of GOODS) {
      // De lo seco se compra menos de lo que se come; de lo entero, más.
      for (const factor of Object.values(g.foods)) expect(factor > 0.3 && factor < 3, g.id).toBe(true);
      expect(Boolean(g.search), g.id).toBe(Boolean(g.match));
    }
  });
});

describe('leer un renglón', () => {
  test.each<[string, string, number, boolean]>([
    ['frijol-negro', 'FRIJOL, VERDE VALLE, BOLSA 900 GR. NEGRO', 900, false],
    ['frijol-negro', 'FRIJOL, S/M, 1 KG. GRANEL. NEGRO', 1000, true],
    ['jitomate', 'JITOMATE, S/M, 1 KG. SALADETTE/ HUAJE O TOMATE SALADETTE/ HUAJE', 1000, true],
    ['huevo', 'HUEVO, EL CALVARIO, PAQUETE C/30. BLANCO', 1500, false],
    ['huevo', 'HUEVO, BACHOCO, PAQUETE CON 12 ROJO', 600, false],
    ['lechuga', 'LECHUGA, S/M, PZA. ROMANA', 600, false],
    ['espinaca', 'ESPINACAS, S/M, MANOJO', 300, false],
    ['leche', 'LECHE ULTRAPASTEURIZADA, ALPURA. LIGHT, PARCIALMENTE DESCREMADA. CAJA 1 LT.', 1000, false],
    ['aceite-oliva', 'ACEITE DE OLIVA, BORGES, BOTELLA 500 ML. (ETIQ. AMARILLA).', 460, false],
    ['fresa', 'FRESA, S/M, 454 GR. PAQUETE O CANASTILLA', 454, false],
    ['sardina', 'SARDINA, PRECISSIMO, LATA 425 GRS. EN TOMATE', 425, false],
    ['molida', 'CARNE MOLIDA, S/M, 1 KG. GRANEL. MOLIDA TOP SIRLION 90-10 O MOLIDA DE SIRLION 90-10', 1000, true],
  ])('%s: «%s»', (id, text, grams, loose) => {
    expect(read(id, text)).toMatchObject({ grams, loose, store: 'walmart' });
  });

  // El «calidad» de calidad-precio.
  test.each<[string, string]>([
    ['queso-oaxaca', 'QUESO OAXACA, S/M, 1 KG. GRANEL. IMITACIÓN QUESO OAXACA'],
    ['atun', 'ATÚN, DOLORES, LATA 130 GR. CON 30% DE SOYA EN AGUA'],
    ['atun', 'ATÚN, HERDEZ, LATA 130 GR. EN HOJUELAS EN AGUA CON ACEITE'],
    ['yogur-griego', 'YOGHURT, OIKOS, BOTE 900 GR. NATURAL CON ENDULZANTES. GRIEGO'],
    ['jamon-pavo', 'JAMÓN, FUD, 1 KG. GRANEL. DE PAVO Y CERDO. VIRGINIA'],
    ['pechuga', 'PECHUGA, S/M, 1 KG. GRANEL. PECHUGA CON HUESO O ANATÓMICA O SIN RABADILLA (CON PIEL)'],
    ['pechuga', 'PECHUGA DE PAVO, FUD, 1 KG. GRANEL. VIRGINIA'],
    ['cerdo-chuleta', 'CHULETA, S/M, 1 KG. GRANEL. CHULETA AHUMADA O ENTRECOT AHUMADO'],
    ['durazno', 'DURAZNOS EN ALMÍBAR, HERDEZ, LATA 820 GR. MITADES'],
    ['arroz', 'ARROZ, SOS, BOLSA 1 KG. SUPER EXTRA. INTEGRAL'],
    ['aceite', 'ACEITE DE OLIVA, BORGES, BOTELLA 500 ML.'],
    ['queso-fresco', 'QUESO PANELA, FUD, PAQUETE 400 GR. (2 PACK)'],
    ['aceite-oliva', 'ACEITE DE OLIVA, PAM, AEROSOL 141 GR. EXTRA VIRGEN'],
    // Suelta en diciembre se vende con cáscara, y el renglón no lo dice.
    ['nuez', 'NUEZ, S/M, 1 KG DE CASTILLA'],
  ])('%s descarta «%s»', (id, text) => {
    expect(read(id, text)).toBeNull();
  });

  test('lo de marca sin envase conocido es un paquete, no se fracciona', () => {
    expect(read('manzana', 'MANZANA, MARKETSIDE, 1 KG. RED DELICIOUS')).toMatchObject({ loose: false });
    expect(read('jamon-pavo', 'JAMÓN, FUD, 1 KG. GRANEL. DE PAVO. VIRGINIA')).toMatchObject({ loose: true });
  });

  test.each<[string, string, string]>([
    ['frijol-negro', 'FRIJOL, VERDE VALLE, BOLSA 900 GR. NEGRO', 'Verde Valle, bolsa 900 g, negro'],
    ['jitomate', 'JITOMATE, S/M, 1 KG. SALADETTE/ HUAJE O TOMATE SALADETTE/ HUAJE', 'saladette'],
    ['jitomate', 'JITOMATE, S/M, 1 KG. GRANEL. SALADETTE/HUAJE O TOMATE SALADETTE/HUAJE. PRIMERA', 'saladette, primera'],
    ['tomate', 'TOMATE, S/M, 1 KG. O TOMATE VERDE', 'tomate verde'],
    ['cerdo-lomo', 'LOMO, S/M, 1 KG. GRANEL. LOMO, O CAÑA DE LOMO, O EN TROZO/LOMO DE CERDO SIN HUESO', 'lomo'],
    ['muslo', 'MUSLO, S/M, 1 KG. (GRANEL). MUSLO (SIN PIEL) O LIGHT', 'muslo (sin piel)'],
    ['sandia', 'SANDÍA, S/M, 1 KG. CHARLESTON (RAYADA O ROJA)', 'charleston (rayada o roja)'],
    ['molida', 'CARNE MOLIDA, S/M, 1 KG. GRANEL. MOLIDA TOP SIRLION 90-10 O MOLIDA DE SIRLION 90-10', 'molida top sirloin 90-10'],
    ['jamon-pavo', 'JAMÓN, FUD, 1 KG. GRANEL. DE PAVO. VIRGINIA', 'Fud, de pavo, virginia'],
    ['lechuga', 'LECHUGA, S/M, PZA. ROMANA', 'romana'],
    ['espinaca', 'ESPINACAS, S/M, MANOJO', ''],
    ['pepino', 'PEPINO, S/M, 1 KG.', ''],
  ])('%s se nombra corto: «%s»', (id, text, label) => {
    expect(read(id, text)?.label).toBe(label);
  });

  test('cadenas: agrupa formatos y deja fuera las que no son', () => {
    const at = (chain: string) => read('arroz', 'ARROZ, SOS, BOLSA 1 KG. SUPER EXTRA', chain)?.store;
    expect(at('BODEGA AURRERA EXPRESS')).toBe('aurrera');
    expect(at('WAL-MART EXPRESS')).toBe('walmart');
    expect(at('MEGA SORIANA')).toBe('soriana');
    expect(at('MERCADO PUBLICO')).toBe('mercado');
    expect(at('CENTRAL DE ABASTOS')).toBeUndefined();
    expect(at('OXXO')).toBeUndefined();
  });
});

test('una oferta por cadena y producto, con el precio de en medio y la última fecha', () => {
  const text = 'FRIJOL, VERDE VALLE, BOLSA 900 GR. NEGRO';
  const offers = offersOf(
    good('frijol-negro'),
    // Un error de captura (9.9) no debe decidir.
    [row(text, 40), row(text, 42, 'WAL-MART', '2026-12-23'), row(text, 9.9), row(text, 38, 'CHEDRAUI')],
    'estimate',
  );
  expect(offers).toHaveLength(2);
  expect(offers[0]).toMatchObject({
    store: 'walmart',
    price: 40,
    seenOn: '2026-12-23',
    label: 'Verde Valle, bolsa 900 g, negro',
  });
});

test('la lista corta guarda lo más barato por kilo y el paquete más chico', () => {
  const offer = (grams: number, price: number): Offer => ({
    good: 'arroz', store: 'walmart', label: `${grams}`, grams, loose: false, price, seenOn: '2026-12-22', source: 'estimate',
  });
  const list = shortlist([offer(100, 9), offer(1000, 20), offer(900, 20), offer(500, 12), offer(750, 30)]);
  expect(list.map((o) => o.grams).sort((a, b) => a - b)).toEqual([100, 500, 900, 1000]);
});

describe('en vivo', () => {
  const body = (rows: unknown[]) => ({ ok: true, json: async () => ({ data: { productos: rows } }) }) as Response;
  const rice = (cadena: string, precio: unknown = 20) => ({ ...row('ARROZ, SOS, BOLSA 1 KG. SUPER EXTRA'), cadena_comercial: cadena, precio });

  test('ignora los renglones que vengan mal y pide lo que debe', async () => {
    const fetcher = vi.fn(async () => body([rice('WAL-MART'), { producto: 1 }, null, rice('WAL-MART', 'x'), rice('WAL-MART', '21.5')]));
    expect(await rowsOf('0901', 'crema de cacahuate', fetcher)).toHaveLength(2);
    expect(String((fetcher.mock.calls[0] as unknown[])[0])).toContain('clave_ciudad=0901&busqueda=crema+de+cacahuate');
  });

  test('lo de su ciudad manda; lo que ahí falta se estima', async () => {
    const fetcher = vi.fn(async (url: string) =>
      body(url.includes('=1101') ? [rice('WAL-MART', 30)] : [rice('WAL-MART', 20), rice('CHEDRAUI', 22)]),
    );
    const { offers, complete } = await liveOffers(good('arroz'), '1101', (c, s) => rowsOf(c, s, fetcher));
    expect(complete).toBe(true);
    expect(offers.map((o) => [o.store, o.price, o.source])).toEqual([
      ['walmart', 30, 'local'],
      ['chedraui', 22, 'estimate'],
    ]);
  });

  test('si una ciudad falla usa la otra, pero avisa que faltó', async () => {
    const limited = { ok: false, status: 429 } as Response;
    const tomato = { ...row('JITOMATE, S/M, 1 KG. SALADETTE/ HUAJE', 69) };
    const only = (code: string) => (city: string, search: string) =>
      rowsOf(city, search, async (url) => (url.includes(`=${code}`) ? body([tomato]) : limited));
    const one = await liveOffers(good('jitomate'), null, only('1601'));
    expect(one).toMatchObject({ complete: false, offers: [{ price: 69, loose: true }] });
    // Su ciudad no contestó: el estimado sirve por ahora, no todo el día.
    const own = await liveOffers(good('jitomate'), '1901', only('0901'));
    expect(own).toMatchObject({ complete: false, offers: [{ source: 'estimate' }] });
    expect(await liveOffers(good('jitomate'), null, only('nadie'))).toEqual({ offers: [], complete: false });
    expect(await liveOffers(good('quinoa'), null, only('nadie'))).toEqual({ offers: [], complete: true });
  });

  test('una página de error con «200» lanza: así no se guarda dos días', async () => {
    const page = { ok: true, json: async () => JSON.parse('<html>') } as unknown as Response;
    await expect(rowsOf('0901', 'arroz', async () => page)).rejects.toThrow();
    const other = { ok: true, json: async () => ({ mensaje: 'mantenimiento' }) } as unknown as Response;
    await expect(rowsOf('0901', 'arroz', async () => other)).rejects.toThrow();
    // Un cambio de formato no es «no hay»; una búsqueda sin resultados, sí.
    await expect(rowsOf('0901', 'arroz', async () => body([{ nombre: 'ARROZ', costo: 20 }]))).rejects.toThrow('profeco_format');
    expect(await rowsOf('0901', 'arroz', async () => body([]))).toEqual([]);
  });
});
