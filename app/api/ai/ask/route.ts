import { askPrompt, previewAnswer, readAnswer } from '../../../../lib/ai/ask';
import { loadFacts } from '../../../../lib/ai/facts';
import { chatStream, decide, HOW } from '../../../../lib/ai/models';
import { aiRoute } from '../../../../lib/ai/route';
import {
  filterText,
  FIXED_ANSWERS,
  isFixed,
  isFixedAnswer,
  topicOf,
  TOPIC_QUESTION,
} from '../../../../lib/ai/topics';
import { AiError } from '../../../../lib/ai/types';
import { aiAskSchema } from '../../../../lib/validation/ai';

export const maxDuration = 60;

const SHOW_EVERY_MS = 120;

/**
 * POST /api/ai/ask — una duda. Contesta `{ answer, left }` o, mientras el modelo
 * escribe, renglones JSON con lo que lleva. Ni la pregunta ni la respuesta se guardan.
 */
export async function POST(request: Request) {
  return aiRoute(request, 'ask', aiAskSchema, async ({ question, before }, context) => {
    const { client, userId, signal } = context;
    const [{ tema }, { facts, noNumbers }] = await Promise.all([
      decide(filterText(question, before?.question), TOPIC_QUESTION, { timeoutMs: 12_000, signal, ...HOW.filter }),
      loadFacts(client, userId),
    ]);
    // Sin saber de qué trata no se contesta: el filtro es lo que cuida lo delicado.
    const topic = topicOf(tema ?? {});
    if (!topic) throw new AiError('ai_failed');
    if (isFixed(topic)) {
      return { answer: { topic, text: FIXED_ANSWERS[topic], sources: [], practical: false } };
    }
    // Lo delicado de antes tampoco lo ve el modelo que escribe.
    const user = before && !isFixedAnswer(before.answer)
      ? `Antes preguntó: ${before.question}\nSe le contestó: ${before.answer}\n\nAhora pregunta: ${question}`
      : question;
    const writing = chatStream(
      { system: askPrompt(facts, noNumbers), user, maxTokens: 500 },
      { timeoutMs: 40_000, signal, ...HOW.ask },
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
        const answer = readAnswer(step.value.text, noNumbers, step.value.cut);
        if (!answer) throw new AiError('ai_failed');
        yield { answer: { topic, ...answer } };
      } finally {
        // Si la persona cancela, el modelo deja de escribir.
        await writing.return({ text: '', cut: true });
      }
    })();
  });
}
