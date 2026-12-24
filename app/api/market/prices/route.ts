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
 * entre todos. Si falla, esta función lanza y no se guarda nada.
 */
const sharedRows = unstable_cache(rowsOf, ['profeco'], { revalidate: KEEP_SECONDS });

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
    const answers = await Promise.all(
      goods.map((good) => liveOffers(good, city ?? null, (c, search) => sharedRows(c, search))),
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
