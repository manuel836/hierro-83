/** La entrada común de las ayudas con IA: quién puede, qué se cuenta y cuándo se detiene. */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { z } from 'zod';
import type { DbClient } from '../lib/db/client';
import { NutritionError } from '../lib/nutrition/errors';
import { aiRoute } from '../lib/ai/route';
import { fakeDb } from './fake-db';

const USER = '11111111-1111-4111-8111-111111111111';
const session = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('../lib/nutrition/route', () => ({
  invalidInput: () => new Response(null, { status: 400 }),
  /** Sin sesión de verdad: la base falsa y los errores como los contesta la app. */
  withUser: async (run: (client: unknown, userId: string) => Promise<Response>) => {
    try {
      return await run(session.client, USER);
    } catch (error) {
      if (!(error instanceof NutritionError)) throw error;
      return Response.json({ error: error.code }, { status: error.status });
    }
  },
}));

/** Con permiso de hoy, o con lo que se le diga. */
function person(allowed_at: string | null, age = '18-39') {
  const { client } = fakeDb(
    {
      ai_access: allowed_at ? [{ user_id: USER, allowed_at }] : [],
      programs: [{ user_id: USER, created_at: '2026-12-20', config: { planner: { age } } }],
    },
    USER,
  );
  const rpc = vi.fn(async () => ({ data: 5, error: null }));
  session.client = Object.assign(client as unknown as DbClient, { rpc });
  return rpc;
}
const today = () => new Date().toISOString();
const post = (signal?: AbortSignal) =>
  new Request('http://localhost/api/ai/ask', { method: 'POST', body: '{"question":"¿cuánto?"}', signal });
const schema = z.object({ question: z.string() });

beforeEach(() => {
  vi.stubEnv('GEMINI_API_KEY', 'g');
});
afterEach(() => vi.unstubAllEnvs());

describe('quién puede', () => {
  test('con permiso, contesta y dice cuántos quedan', async () => {
    person(today());
    const run = vi.fn(async () => ({ answer: 'x' }));
    const res = await aiRoute(post(), 'ask', schema, run);
    expect(await res.json()).toEqual({ answer: 'x', left: 5 });
  });

  test.each([
    ['nunca aceptó', null, '18-39', 'ai_not_allowed'],
    ['aceptó cuando decía Cloudflare', '2026-12-25T10:00:00Z', '18-39', 'ai_not_allowed'],
    ['tiene menos de 18', today(), 'under-18', 'ai_minor'],
  ])('%s: ni se cuenta un uso ni se manda nada', async (_, allowed_at, age, error) => {
    const rpc = person(allowed_at, age);
    const run = vi.fn(async () => ({}));
    const res = await aiRoute(post(), 'ask', schema, run);
    expect([res.status, await res.json()]).toEqual([403, { error }]);
    expect(rpc).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  test('sin claves dice que está apagada', async () => {
    vi.stubEnv('GEMINI_API_KEY', '');
    vi.stubEnv('CLOUDFLARE_AI_TOKEN', '');
    person(today());
    expect((await aiRoute(post(), 'ask', schema, async () => ({}))).status).toBe(503);
  });
});

test('si canceló mientras se consultaba la base, el modelo recibe la consulta ya cancelada', async () => {
  const control = new AbortController();
  const rpc = person(today());
  rpc.mockImplementation(async () => {
    control.abort();
    return { data: 5, error: null };
  });
  let cancelled = false;
  await aiRoute(post(control.signal), 'ask', schema, async (_, { signal }) => {
    cancelled = signal.aborted;
    return {};
  });
  expect(cancelled).toBe(true);
});
