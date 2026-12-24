import { askPrompt, readAnswer } from '../../../../lib/ai/ask';
import { AiError, chat, decide } from '../../../../lib/ai/cloudflare';
import { loadFacts } from '../../../../lib/ai/facts';
import { aiRoute } from '../../../../lib/ai/route';
import { FIXED_ANSWERS, isFixed, topicOf, TOPIC_QUESTION } from '../../../../lib/ai/topics';
import { aiAskSchema } from '../../../../lib/validation/ai';

export const maxDuration = 60;

/** POST /api/ai/ask — una duda. Ni la pregunta ni la respuesta se guardan. */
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
      return { topic, text: FIXED_ANSWERS[topic], sources: [], practical: false };
    }
    const user = before
      ? `Antes preguntó: ${before.question}\nSe le contestó: ${before.answer}\n\nAhora pregunta: ${question}`
      : question;
    const reply = await chat(
      { system: askPrompt(facts, noNumbers), user, maxTokens: 500 },
      { timeoutMs: 30_000 },
    );
    const answer = readAnswer(reply.text, noNumbers);
    if (!answer) throw new AiError('ai_failed');
    return { topic, ...answer };
  });
}
