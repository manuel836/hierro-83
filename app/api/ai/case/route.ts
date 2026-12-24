import { caseNumbers, caseQuestions, listPrompt, readLists, understand } from '../../../../lib/ai/case';
import { chat, decide, extractNumbers } from '../../../../lib/ai/cloudflare';
import { aiRoute } from '../../../../lib/ai/route';
import { aiCaseSchema } from '../../../../lib/validation/ai';

export const maxDuration = 60;

/** POST /api/ai/case — un caso contado → respuestas del cuestionario. No guarda nada. */
export async function POST(request: Request) {
  return aiRoute(request, 'case', aiCaseSchema, async ({ kind, text }, { signal }) => {
    const [chances, numbers, lists] = await Promise.allSettled([
      decide(text, caseQuestions(kind, text), { timeoutMs: 20_000, signal }),
      // Lo que ayuda pero no es indispensable no hace esperar de más.
      extractNumbers(text, caseNumbers(kind), { timeoutMs: 12_000, signal }),
      chat({ system: listPrompt(kind), user: text, maxTokens: 300 }, { timeoutMs: 12_000, signal }),
    ]);
    // Sin las respuestas no hay nada que enseñar; lo demás es ganancia.
    if (chances.status === 'rejected') throw chances.reason;
    return {
      items: understand(
        kind,
        chances.value,
        numbers.status === 'fulfilled' ? numbers.value : {},
        lists.status === 'fulfilled' ? readLists(kind, lists.value.text, text) : undefined,
      ),
    };
  });
}
