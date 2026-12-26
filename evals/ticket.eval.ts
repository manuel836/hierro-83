/**
 * ¿Lee bien los precios de una foto? Con los modelos de verdad y fotos inventadas (torcidas, con
 * sombra; el ticket de Soriana, despintado y borroso): tickets, un anaquel, un folleto con precio
 * tachado y «2 x $45», letreros de mercado y la pantalla de una tienda.
 *   npm run eval:ai -- ticket
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { chat, HOW } from '../lib/ai/models';
import { readTicket, TICKET_ASK, TICKET_PROMPT } from '../lib/ai/ticket';
import { GOOD_BY_ID } from '../lib/market/goods';

interface Truth {
  store: string;
  date: string;
  /** Producto, gramos (o piezas en el huevo), precio, por peso. */
  items: [string, number, number, boolean][];
  otros: number;
}

const DIR = 'evals/tickets';
const names = readdirSync(DIR)
  .filter((file) => file.endsWith('.json') && new RegExp(process.env.CASO ?? '').test(file))
  .map((file) => file.replace('.json', ''));

it('lee los tickets', async () => {
  let right = 0;
  let total = 0;
  await Promise.all(
    names.map(async (name) => {
      const truth = JSON.parse(readFileSync(`${DIR}/${name}.json`, 'utf8')) as Truth;
      // Los largos van en pedazos, como los manda el teléfono.
      const files = existsSync(`${DIR}/${name}-1.jpg`)
        ? [1, 2, 3].map((part) => `${DIR}/${name}-${part}.jpg`)
        : [`${DIR}/${name}.jpg`];
      const start = Date.now();
      const reply = await chat(
        {
          system: TICKET_PROMPT,
          user: TICKET_ASK,
          images: files.map((file) => `data:image/jpeg;base64,${readFileSync(file).toString('base64')}`),
          maxTokens: 3000,
        },
        HOW.ticket,
      );
      const seconds = ((Date.now() - start) / 1000).toFixed(1);
      const ticket = readTicket(reply.text, '2026-12-24');
      const extra = ticket.lines.filter((line) => line.good);
      const missing = truth.items.filter(([good, amount, paid, loose]) => {
        const grams = good === 'huevo' ? amount * GOOD_BY_ID.get('huevo')!.piece!.grams : amount;
        const price = loose ? Math.round((paid / grams) * 100_000) / 100 : paid;
        const at = extra.findIndex(
          (line) =>
            line.good === good &&
            line.loose === loose &&
            line.grams === (loose ? 1000 : grams) &&
            Math.abs(line.price - price) <= 0.05,
        );
        if (at >= 0) extra.splice(at, 1);
        return at < 0;
      });
      const good = truth.items.length - missing.length;
      right += good;
      total += truth.items.length;
      const others = ticket.lines.filter((line) => !line.good).length;
      console.log(
        [
          `${name}: ${good}/${truth.items.length} productos · ${seconds} s`,
          `tienda ${ticket.store === truth.store ? 'bien' : `MAL ${ticket.store}`}`,
          `fecha ${ticket.date === truth.date ? 'bien' : `MAL ${ticket.date}`}`,
          `otros ${others}/${truth.otros}`,
          ...(reply.cut ? ['SE CORTÓ'] : []),
          ...ticket.lines.filter((l) => l.doubt).map((l) => `\n   duda en ${l.text} ${l.price}`),
          ...missing.map((item) => `\n   faltó ${item.join(' ')}`),
          ...extra.map((l) => `\n   de más ${l.good} ${l.grams} g ${l.price} (${l.text})`),
        ].join(' · '),
      );
    }),
  );
  console.log(`Tickets: ${right}/${total} productos con su precio exacto`);
  expect(right / Math.max(1, total)).toBeGreaterThanOrEqual(0.9);
});
