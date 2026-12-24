import { askPrompt, previewAnswer, readAnswer } from '../../../../lib/ai/ask';
import { AiError, chatStream, decide } from '../../../../lib/ai/cloudflare';
import { loadFacts } from '../../../../lib/ai/facts';
import { aiRoute } from '../../../../lib/ai/route';
import { FIXED_ANSWERS, isFixed, topicOf, TOPIC_QUESTION } from '../../../../lib/ai/topics';
import { aiAskSchema } from '../../../../lib/validation/ai';

export const maxDuration = 60;

const SHOW_EVERY_MS = 120;

/**
 * POST /api/ai/ask — una duda. Contesta `{ answer, left }` o, mientras el modelo
 * escribe, renglones JSON con lo que lleva. Ni la pregunta ni la respuesta se guardan.
 */
export async function POST(request: Request) {
  return aiRoute(request, 'ask', aiAskSchema, async ({ question, before }, { client, userId }) => {
    // El filtro ve las dos: «¿y cuánta tomo?» sola no dice de qué.
    const said = before ? `${before.question}\n${question}` : question;
    const [{ tema }, { facts, noNumbers }] = await Promise.all([
      decide(said, TOPIC_QUESTION, { timeoutMs: 12_000 }),
      loadFacts(client, userId),
    ]);
    // Sin saber de qué trata no se contesta: el filtro es lo que cuida lo delicado.
    if (!tema) throw new AiError('ai_failed');
    const topic = topicOf(tema);
    if (isFixed(topic)) {
      return { answer: { topic, text: FIXED_ANSWERS[topic], sources: [], practical: false } };
    }
    const user = before
      ? `Antes preguntó: ${before.question}\nSe le contestó: ${before.answer}\n\nAhora pregunta: ${question}`
      : question;
    const writing = chatStream(
      { system: askPrompt(facts, noNumbers), user, maxTokens: 500 },
      { timeoutMs: 40_000 },
    );
    return (async function* () {
      try {
        let shownAt = 0;
        let step = await writing.next();
        for (; !step.done; step = await writing.next()) {
          // Por porciones se espera al final: antes no se sabe si trae calorías.
          if (noNumbers || Date.now() - shownAt < SHOW_EVERY_MS) continue;
          shownAt = Date.now();
          yield { partial: previewAnswer(step.value) };
        }
        const answer = readAnswer(step.value.text, noNumbers);
        if (!answer) throw new AiError('ai_failed');
        yield { answer: { topic, ...answer } };
      } finally {
        // Si la persona cancela, el modelo deja de escribir.
        await writing.return({ text: '', cut: true });
      }
    })();
  });
}
