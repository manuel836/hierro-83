import { LABEL_ASK, LABEL_PROMPT, readLabel } from '../../../../lib/ai/label';
import { chat, HOW } from '../../../../lib/ai/models';
import { aiRoute } from '../../../../lib/ai/route';
import { aiLabelSchema } from '../../../../lib/validation/ai';

export const maxDuration = 60;

/**
 * POST /api/ai/label — foto de una tabla nutrimental → valores del alimento. No guarda la foto ni el
 * alimento. Cuenta en el tope de las comidas escritas: es otra forma de anotar lo mismo.
 */
export async function POST(request: Request) {
  return aiRoute(request, 'food', aiLabelSchema, async ({ photos }, { signal }) => {
    const reply = await chat(
      { system: LABEL_PROMPT, user: LABEL_ASK, images: photos, maxTokens: 900 },
      { timeoutMs: 50_000, signal, ...HOW.label },
    );
    return { label: readLabel(reply.text) };
  });
}
