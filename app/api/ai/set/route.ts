import { chat, googleReady, HOW } from '../../../../lib/ai/models';
import { aiRoute } from '../../../../lib/ai/route';
import { readSet, setAsk, setPrompt, shotLabels } from '../../../../lib/ai/set';
import { AiError } from '../../../../lib/ai/types';
import { aiSetSchema } from '../../../../lib/validation/ai';

export const maxDuration = 60;

/**
 * POST /api/ai/set — imágenes de una serie y sus medidas → lo que se ve y la barra no dice. No guarda
 * las imágenes ni la respuesta. Cuenta en el tope de las dudas.
 */
export async function POST(request: Request) {
  return aiRoute(request, 'ask', aiSetSchema, async ({ lift, reps, shots }, { signal }) => {
    const reply = await chat(
      {
        system: setPrompt(lift),
        user: `${setAsk(reps)}\n\n${shotLabels(shots)}`,
        images: shots.map(({ photo }) => photo),
        maxTokens: 900,
      },
      { ...HOW.set, signal },
    );
    const look = readSet(reply.text, lift, reps, shots.map(({ rep }) => rep));
    if (!look) throw new AiError('ai_failed');
    return { look };
  }, googleReady);
}
