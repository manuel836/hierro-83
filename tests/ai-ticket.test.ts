/** Leer un ticket: de lo que copia el modelo a precios. */
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { oddPrice, readTicket, ticketDate, TICKET_PROMPT } from '../lib/ai/ticket';
import { GOODS } from '../lib/market/goods';
import { usualPerGram } from '../lib/market/snapshot';
import { shopTicketSchema } from '../lib/validation/market';

const TODAY = '2026-12-24';
const n = (id: string) => GOODS.findIndex((good) => good.id === id) + 1;
const line = (id: string | null, text: string, detail: string, total: string) =>
  readTicket(`walmart | 20/12/26\n${id ? n(id) : 0} | ${text} | ${detail} | ${total}`, TODAY).lines[0];

describe('renglones', () => {
  test.each([
    ['huevos por pieza', 'huevo', 'HUEVO SJ BCO 18PZ', '-', '58.90', 900, false, 58.9],
    ['huevos con «C/30»', 'huevo', 'HUEVO BCO C/30', '-', '92.00', 1500, false, 92],
    ['huevos sin unidad', 'huevo', 'HUEVO SAN JUAN 12', '-', '41.00', 600, false, 41],
    ['un litro', 'leche', 'LECHE LALA LIGHT 1L', '-', '29.50', 1000, false, 29.5],
    ['mililitros de aceite, que pesan menos', 'aceite-oliva', 'ACEITE OLIVA CARB 500ML', '-', '149.00', 460, false, 149],
    ['kilos con decimales', 'almendra', 'ALMENDRA NAT 1.36K', '-', '298.50', 1360, false, 298.5],
    ['dos iguales: el precio es de uno', 'leche', 'LECHE LALA 1L', '2 X 29.50', '59.00', 1000, false, 29.5],
    ['dos iguales con el total mal copiado', 'leche', 'LECHE LALA 1L', '2 X 29.50', '29.50', 1000, false, 29.5],
    ['caja de varios', 'leche', 'LECHE ENTERA 12/1L', '-', '330.00', 12000, false, 330],
    ['paquete de latas', 'atun', 'ATUN DOLORES 4PK 140G', '-', '79.60', 560, false, 79.6],
    ['por peso', 'jitomate', 'JITOMATE SALADETTE', '1.245 KG @ 39.90/KG', '49.68', 1000, true, 39.9],
    ['por peso, otro formato', 'papa', 'PAPA BLANCA', '1.500 KG X 41.50', '62.25', 1000, true, 41.5],
    ['sin contenido', 'aguacate', 'AGUACATE HASS', '-', '31.30', null, false, 31.3],
    ['más de mil pesos', 'arroz', 'ARROZ 5K', '-', '$1,148.90', 5000, false, 1148.9],
    ['dos iguales, sin centavos', 'huevo', 'HUEVO BCO 18PZ', '2 X 59', '118.00', 900, false, 59],
    ['tres piezas, sin la x', 'huevo', 'HUEVO BCO 12P', '3 PZA 39.00', '117.00', 600, false, 39],
    ['el contenido en el detalle no es un precio', 'atun', 'ATUN AGUA 4X140G', '4 X 140G', '80.00', 560, false, 80],
    ['kilos con coma', 'jitomate', 'JITOMATE SALADET', '1,245 KG', '37.23', 1000, true, 29.9],
  ])('%s', (_, id, text, detail, total, grams, loose, price) => {
    expect(line(id, text, detail, total)).toEqual({ good: id, text, grams, loose, price, doubt: false });
  });

  test('lo que no es de la lista queda sin producto', () => {
    expect(line(null, 'DET ARIEL 850G', '-', '46.00')).toMatchObject({ good: null, price: 46 });
  });

  test('si los kilos y el total no cuadran, lo marca', () => {
    expect(line('jitomate', 'JITOMATE', '1.245 KG @ 39.90/KG', '94.68').doubt).toBe(true);
    expect(line('leche', 'LECHE 1L', '3 X 29.50', '59.00').doubt).toBe(true);
  });

  test('si dice cuántos fueron y no a cómo, no se da por bueno', () => {
    expect(line('huevo', 'HUEVO BCO 18PZ', '2 PZ', '118.00')).toMatchObject({ price: 118, doubt: true });
    expect(line('leche', 'LECHE LALA 1L', 'CANT 6', '165.00').doubt).toBe(true);
    // Repetir lo que trae el paquete no es comprar varios.
    expect(line('huevo', 'HUEVO BCO 18PZ', '18 PZ', '59.00').doubt).toBe(false);
    expect(line('huevo', 'HUEVO BCO 18PZ', '1 PZ', '59.00').doubt).toBe(false);
  });

  test('un precio imposible no entra', () => {
    expect(line('arroz', 'ARROZ 1K', '-', '0')).toBeUndefined();
    expect(line('arroz', 'ARROZ 1K', '-', '99999')).toBeUndefined();
  });

  test('todo lo que sale se puede guardar', () => {
    const { lines } = readTicket(
      [
        'sams | 21/12/2026',
        `${n('huevo')} | HUEVO BCO 60PZ | - | 162.40`,
        `${n('pechuga')} | PECHUGA POLLO MM | 2.384 KG 133.69/KG | 318.72`,
        `${n('arroz')} | ARROZ SCHETTINO 5K | 3 X 148.90 | 446.70`,
      ].join('\n'),
      TODAY,
    );
    const saved = shopTicketSchema.safeParse({
      store: 'sams',
      seenOn: '2026-12-21',
      prices: lines.map(({ good, text, grams, loose, price }) => ({
        clientId: crypto.randomUUID(),
        good,
        label: text,
        grams,
        loose,
        price,
      })),
    });
    expect(saved.success).toBe(true);
  });

  test('con cualquier texto no lanza y todo queda dentro de los límites', async () => {
    const piece = fc.oneof(fc.string({ maxLength: 20 }), fc.constantFrom('12/1L', '1.2 KG @ 3.00/KG', '2 X 9.90', '-', '18PZ', '59.00'));
    await fc.assert(
      fc.property(fc.array(fc.tuple(fc.nat(120), piece, piece, piece), { maxLength: 12 }), (rows) => {
        const { lines } = readTicket(rows.map((row) => row.join(' | ')).join('\n'), TODAY);
        for (const { price, grams } of lines) {
          expect(price).toBeGreaterThanOrEqual(0);
          expect(price).toBeLessThanOrEqual(20_000);
          expect(grams === null || (grams >= 1 && grams <= 50_000)).toBe(true);
        }
      }),
    );
  });
});

describe('tienda y fecha', () => {
  test.each([
    ['WALMART', 'walmart'],
    ['Bodega Aurrerá', 'aurrera'],
    ["SAM'S CLUB", 'sams'],
    ['Tiendas Soriana', 'soriana'],
    ['otra', null],
  ])('%s', (text, store) => {
    expect(readTicket(`${text} | ?`, TODAY).store).toBe(store);
  });

  test.each([
    ['20/12/26 18:42', '2026-12-20'],
    ['21/12/2026', '2026-12-21'],
    ['19-DIC-2026', '2026-12-19'],
    ['2026/12/22', '2026-12-22'],
    ['26/12/20', '2026-12-20'],
    ['05/11/26', '2026-11-05'],
    ['?', null],
    ['32/12/26', null],
  ])('%s', (text, day) => {
    expect(ticketDate(text, TODAY)).toBe(day);
  });

  test('ni de mañana ni de hace un año', () => {
    expect(ticketDate('25/12/26', TODAY)).toBeNull();
    expect(ticketDate('24/12/25', TODAY)).toBeNull();
  });
});

describe('precio raro', () => {
  const eggs = { good: 'huevo', text: '', grams: 900, loose: false, doubt: false };
  test('compara con lo que cuesta en otras partes', () => {
    const usual = usualPerGram('huevo');
    expect(usual).toBeGreaterThan(0);
    expect(oddPrice({ ...eggs, price: 58.9 }, usual)).toBe(false);
    expect(oddPrice({ ...eggs, price: 589 }, usual)).toBe(true);
    expect(oddPrice({ ...eggs, price: 5.89 }, usual)).toBe(true);
  });
  test('sin con qué comparar, no estorba', () => {
    expect(oddPrice({ ...eggs, price: 589 }, null)).toBe(false);
    expect(oddPrice({ ...eggs, grams: null, price: 589 }, 0.05)).toBe(false);
    expect(usualPerGram('no-existe')).toBeNull();
  });
});

test('la lista del modelo lleva todos los productos, en orden', () => {
  GOODS.forEach((good, i) => expect(TICKET_PROMPT).toContain(`\n${i + 1} ${good.name}`));
});
