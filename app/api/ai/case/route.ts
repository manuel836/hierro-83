import { caseNumbers, caseQuestions, listPrompt, readLists, understand } from '../../../../lib/ai/case';
import { DAYS_PROMPT, rangeOf, readDays, saysDays } from '../../../../lib/ai/days';
import { chat, decide, extractNumbers, HOW } from '../../../../lib/ai/models';
import { aiRoute } from '../../../../lib/ai/route';
import { aiCaseSchema } from '../../../../lib/validation/ai';

export const maxDuration = 60;

/** POST /api/ai/case — un caso contado → respuestas del cuestionario. No guarda nada. */
export async function POST(request: Request) {
  return aiRoute(request, 'case', aiCaseSchema, async ({ kind, text }, { signal }) => {
    const asksDays = kind === 'entreno' && saysDays(text);
    // Lo que ayuda pero no es indispensable no hace esperar de más.
    const limit = { timeoutMs: 12_000, signal, ...HOW.copy };
    const [chances, numbers, lists, days] = await Promise.allSettled([
      decide(text, caseQuestions(kind, text), { timeoutMs: 20_000, signal, ...HOW.case }),
      extractNumbers(text, caseNumbers(kind), limit),
      chat({ system: listPrompt(kind), user: text, maxTokens: 300 }, limit),
      asksDays ? chat({ system: DAYS_PROMPT, user: text, maxTokens: 200 }, limit) : null,
    ]);
    // Sin las respuestas no hay nada que enseñar; lo demás es ganancia.
    if (chances.status === 'rejected') throw chances.reason;
    const items = understand(
      kind,
      chances.value,
      numbers.status === 'fulfilled' ? numbers.value : {},
      lists.status === 'fulfilled' ? readLists(kind, lists.value.text, text) : undefined,
      {
        focus: days.status === 'fulfilled' && days.value ? readDays(days.value.text, text) : [],
        range: rangeOf(text),
      },
    );
    // Parecía decir qué toca cada día y no se pudo leer: se avisa, en vez de callarlo.
    const lost =
      asksDays &&
      !items.some((item) => item.field === 'dayFocus') &&
      (days.status === 'rejected' || !/^\W*nada\b/i.test(days.value?.text ?? ''));
    return { items, ...(lost && { missedDays: true }) };
  });
}
