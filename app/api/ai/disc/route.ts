import { discPrompt, readDisc } from '../../../../lib/ai/disc';
import { chat, googleReady, HOW } from '../../../../lib/ai/models';
import { aiRoute } from '../../../../lib/ai/route';
import { aiDiscSchema } from '../../../../lib/validation/ai';

export const maxDuration = 60;

/**
 * POST /api/ai/disc — un cuadro del video y el toque → el anillo del disco; `box` null si no lo halló.
 * No guarda la imagen. Cuenta en el tope de las dudas.
 */
export async function POST(request: Request) {
  return aiRoute(request, 'ask', aiDiscSchema, async ({ photo, x, y, width, height }, { signal }) => {
    const reply = await chat(
      { system: discPrompt(x, y), user: 'Esta es la imagen.', images: [photo], maxTokens: 700 },
      { ...HOW.disc, signal },
    );
    return { box: readDisc(reply.text, width, height, { x, y }) };
  }, googleReady);
}
