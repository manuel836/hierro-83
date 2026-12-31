import { explainAsk, explainPrompt, planBrief, readExplained } from '../../../../lib/ai/explain';
import { chat, googleReady, HOW } from '../../../../lib/ai/models';
import { aiRoute } from '../../../../lib/ai/route';
import { AiError } from '../../../../lib/ai/types';
import { getNutriPlan } from '../../../../lib/nutriplan/store';
import { toLocalDate } from '../../../../lib/stats/calendar';
import { aiExplainSchema } from '../../../../lib/validation/ai';

export const maxDuration = 60;

/** POST /api/ai/explain — el plan de comida en corto. No guarda la respuesta. Cuenta en el tope de las dudas. */
export async function POST(request: Request) {
  return aiRoute(request, 'ask', aiExplainSchema, async (_, { client, userId, signal }) => {
    const { plan } = await getNutriPlan(client, userId);
    if (!plan) throw new AiError('ai_failed');
    const noNumbers = plan.answers.tracking === 'portions';
    const brief = planBrief(plan, toLocalDate(new Date()));
    const reply = await chat(
      // Son unas 200 palabras: lo demás es por si piensa de más, que cuenta en el mismo tope.
      { system: explainPrompt(noNumbers), user: explainAsk(brief.lines), maxTokens: 1500 },
      { ...HOW.explain, signal },
    );
    const explained = readExplained(reply.text, brief, noNumbers, reply.cut);
    if (!explained) throw new AiError('ai_failed');
    return { explained };
  }, googleReady);
}
