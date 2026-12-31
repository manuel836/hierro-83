import { HOW, googleReady, searchWeb } from '../../../../lib/ai/models';
import { PRICES_SYSTEM, pricesAsk, readPrices } from '../../../../lib/ai/prices';
import { aiRoute } from '../../../../lib/ai/route';
import { AiError } from '../../../../lib/ai/types';
import { GOOD_BY_ID } from '../../../../lib/market/goods';
import { STORES } from '../../../../lib/market/types';
import { aiPricesSchema } from '../../../../lib/validation/ai';

export const maxDuration = 60;

/**
 * POST /api/ai/prices — productos y tiendas → lo que encontró Google, con sus páginas. No se guarda ni se
 * registra (condición de Google). Cuenta en el tope de las fotos de precios.
 */
export async function POST(request: Request) {
  const res = await aiRoute(request, 'ticket', aiPricesSchema, async ({ goods, stores }, { signal }) => {
    const reply = await searchWeb(
      {
        system: PRICES_SYSTEM,
        user: pricesAsk(
          goods.map((id) => GOOD_BY_ID.get(id)!.name),
          stores.map((id) => STORES[id]),
        ),
      },
      { ...HOW.prices, signal },
    );
    const found = readPrices(reply);
    if (!found) throw new AiError('ai_failed');
    return { found };
  }, googleReady);
  res.headers.set('Cache-Control', 'no-store');
  return res;
}
