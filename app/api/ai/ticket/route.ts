import { chat, HOW } from '../../../../lib/ai/models';
import { aiRoute } from '../../../../lib/ai/route';
import { oddPrice, readTicket, TICKET_ASK, TICKET_PROMPT } from '../../../../lib/ai/ticket';
import { usualPerGram } from '../../../../lib/market/snapshot';
import { localDate } from '../../../../lib/nutrition/store';
import { aiTicketSchema } from '../../../../lib/validation/ai';

export const maxDuration = 60;

/** POST /api/ai/ticket — foto del ticket → precios. No guarda ni la foto ni los precios. */
export async function POST(request: Request) {
  return aiRoute(request, 'ticket', aiTicketSchema, async ({ photos }, { signal }) => {
    const reply = await chat(
      { system: TICKET_PROMPT, user: TICKET_ASK, images: photos, maxTokens: 3000 },
      { ...HOW.ticket, signal },
    );
    const { store, date, lines } = readTicket(reply.text, localDate());
    return {
      store,
      date,
      /** Se quedó sin espacio: faltan renglones del final. */
      cut: reply.cut,
      lines: lines.map((line) => ({
        ...line,
        doubt: line.doubt || (line.good !== null && oddPrice(line, usualPerGram(line.good))),
      })),
    };
  });
}
