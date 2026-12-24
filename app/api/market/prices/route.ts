import { unstable_cache } from 'next/cache';
import { NextResponse } from 'next/server';
import { KEEP_SECONDS, liveOffers, rowsOf } from '../../../../lib/market/live';
import { addPrice, deletePrice } from '../../../../lib/market/store';
import { invalidInput, withUser } from '../../../../lib/nutrition/route';
import {
  shopOffersSchema,
  shopPriceDeleteSchema,
  shopPriceSchema,
} from '../../../../lib/validation/market';

/**
 * PROFECO admite 60 consultas por minuto: cada respuesta se comparte dos días
 * entre todos. Si falla, lanza y no se guarda nada. El periodo va en la clave
 * porque, al caducar, esta memoria contesta una vez más con lo viejo: a quien
 * compra cada viernes le saldrían siempre los precios del viernes anterior.
 */
const sharedRows = unstable_cache(
  (_period: number, city: string, search: string) => rowsOf(city, search),
  ['profeco'],
  { revalidate: KEEP_SECONDS },
);

/**
 * Precios publicados de hasta seis productos. `late` son los que PROFECO no
 * contestó completos: lo que venga de ellos sirve, pero conviene repetirlos.
 */
export async function GET(request: Request) {
  const query = shopOffersSchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!query.success) return invalidInput();
  const { goods, city } = query.data;
  return withUser(async () => {
    const period = Math.floor(Date.now() / (KEEP_SECONDS * 1000));
    const answers = await Promise.all(
      goods.map((good) => liveOffers(good, city ?? null, (c, search) => sharedRows(period, c, search))),
    );
    return NextResponse.json({
      offers: answers.flatMap((answer) => answer.offers),
      late: goods.filter((_, i) => !answers[i].complete).map((good) => good.id),
    });
  });
}

/** Anota un precio. */
export async function POST(request: Request) {
  const body = shopPriceSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return invalidInput();
  return withUser(async (client, userId) =>
    NextResponse.json(
      { price: await addPrice(client, userId, body.data) },
      { status: 201 },
    ),
  );
}

export async function DELETE(request: Request) {
  const body = shopPriceDeleteSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return invalidInput();
  return withUser(async (client, userId) => {
    await deletePrice(client, userId, body.data.id);
    return NextResponse.json({ id: body.data.id });
  });
}
