/** Cliente de Gemini: qué manda, cómo entiende lo que contesta y qué hace si falla. */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { chat, chatStream, decide, extractNumbers, GEMINI, googleKey, searchWeb } from '../lib/ai/google';
import { AiError, type Question, type RunOptions } from '../lib/ai/types';

const key = 'clave-de-prueba';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const said = (content: string | null, finish_reason = 'stop') =>
  json({ choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason }], usage: { total_tokens: 9 } });
const refusal = (status: number, message = 'x', reason = 'RESOURCE_EXHAUSTED') =>
  json([{ error: { code: status, message, status: reason } }], status);
const input = { system: 's', user: 'dos tacos de pastor', maxTokens: 10 };
const ask = (fetcher: typeof fetch, more: Partial<RunOptions> = {}) =>
  chat(input, { key, fetcher, timeoutMs: 5000, ...more });
/** Lo que se mandó. */
const sent = (fetcher: { mock: { calls: unknown[][] } }) =>
  JSON.parse(String((fetcher.mock.calls[0][1] as RequestInit).body));

let log: { mock: { calls: unknown[][] }; mockRestore: () => void };
beforeEach(() => {
  log = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => log.mockRestore());

test('sin clave ni siquiera pregunta', async () => {
  expect(googleKey({ GEMINI_API_KEY: ' a\n' })).toBe('a');
  expect(googleKey({ GEMINI_API_KEY: ' ' })).toBeNull();
  const fetcher = vi.fn();
  await expect(chat(input, { key: null, fetcher, timeoutMs: 100 })).rejects.toEqual(new AiError('ai_off'));
  expect(fetcher).not.toHaveBeenCalled();
});

describe('lo que manda', () => {
  test('clave, modelo rápido, fotos y espacio para pensar', async () => {
    const fetcher = vi.fn(async (_url: unknown, _init?: RequestInit) => said('listo'));
    await chat(
      { ...input, images: ['data:image/jpeg;base64,AA=='] },
      { key, fetcher: fetcher as unknown as typeof fetch, timeoutMs: 1000 },
    );
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
    expect(new Headers(init!.headers).get('authorization')).toBe(`Bearer ${key}`);
    const body = sent(fetcher);
    expect(body).toMatchObject({ model: GEMINI.quick, reasoning_effort: 'low', temperature: 0 });
    // Lo que piensa gasta del mismo tope: con 10 no llegaría a contestar.
    expect(body.max_tokens).toBeGreaterThan(1000);
    expect(body.messages[1].content[0]).toEqual({ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AA==' } });
  });

  test.each([
    [{ plain: true }, GEMINI.quick, 'minimal'],
    [{ careful: true }, GEMINI.careful, 'low'],
    // Ese modelo rechaza «minimal».
    [{ careful: true, plain: true }, GEMINI.careful, 'low'],
  ])('%o', async (how, model, reasoning_effort) => {
    const fetcher = vi.fn(async () => said('listo'));
    await ask(fetcher, how);
    expect(sent(fetcher)).toMatchObject({ model, reasoning_effort });
  });
});

describe('cuando falla', () => {
  test.each([
    ['sin saldo prepagado', () => refusal(402, 'Your prepayment credits are depleted.')],
    ['llegó al tope de gasto del proyecto', () => refusal(429, 'Your project has exceeded its monthly spending cap.')],
  ])('%s: es cupo, no insiste y queda en el registro', async (_, reply) => {
    const fetcher = vi.fn(async () => reply());
    await expect(ask(fetcher)).rejects.toMatchObject({ code: 'ai_quota' });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(log.mock.calls).toHaveLength(1);
  });

  // El límite por minuto habla de facturación, pero se quita solo: no es falta de saldo.
  const PER_MINUTE = 'You exceeded your current quota, please check your plan and billing details.';
  test.each([[429, PER_MINUTE], [503, 'overloaded']])('saturado (%i): insiste una vez', async (status, message) => {
    const fetcher = vi.fn().mockResolvedValueOnce(refusal(status, message)).mockResolvedValueOnce(said('hola'));
    await expect(ask(fetcher)).resolves.toEqual({ text: 'hola', cut: false });
    const always = vi.fn(async () => refusal(status, message));
    await expect(ask(always)).rejects.toMatchObject({ code: 'ai_busy' });
    expect(always).toHaveBeenCalledTimes(2);
  });

  test.each([
    ['clave mala, con el error en una lista', () => refusal(400, 'Please pass a valid API key', 'INVALID_ARGUMENT')],
    ['clave mala, sin lista', () => json({ error: { message: 'x', status: 'UNAUTHENTICATED' } }, 401)],
    ['un error que no es JSON', () => new Response('<html>', { status: 404 })],
    ['otra forma de respuesta', () => json({ candidates: [] })],
    ['no quiso contestar', () => said(null, 'content_filter')],
    ['su filtro la cortó a media frase', () => said('Puedes tomar hasta', 'content_filter')],
    ['contestó vacío', () => said('  ')],
  ])('%s: falla sin insistir', async (_, reply) => {
    const fetcher = vi.fn(async () => reply());
    await expect(ask(fetcher)).rejects.toMatchObject({ code: 'ai_failed' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  test('el registro dice qué falló, nunca lo que escribió la persona', async () => {
    await ask(async () => refusal(404, 'models/tacos de pastor is not found', 'NOT_FOUND')).catch(() => {});
    const written = JSON.stringify(log.mock.calls);
    expect(written).toContain('NOT_FOUND');
    expect(written).not.toContain('tacos');
    expect(written).not.toContain(key);
  });
});

describe('preguntas cerradas', () => {
  const questions: Record<string, Question> = {
    meta: { type: 'choice', instructions: '¿Qué quiere?', criteria: { o0: 'Bajar', o1: 'Subir', nada: 'No lo dice' } },
    leche: { type: 'noul', instructions: '¿Evita la leche?' },
    pan: { type: 'noul', instructions: '¿Evita el pan?' },
  };
  const reply = (answer: unknown, finish?: string) => vi.fn(async () => said(JSON.stringify(answer), finish));
  const pick = (fetcher: typeof fetch) => decide('quiero bajar', questions, { key, fetcher, timeoutMs: 1000 });

  test('solo puede contestar con las opciones que existen', async () => {
    const fetcher = reply({ elige: { meta: ['o0'] }, si: ['leche'] });
    await expect(pick(fetcher)).resolves.toEqual({ meta: { o0: 1, o1: 0, nada: 0 }, leche: { si: 1 }, pan: { si: 0 } });
    const { response_format: format, messages } = sent(fetcher);
    const { elige, si } = format.json_schema.schema.properties;
    expect(elige.properties.meta.items.enum).toEqual(['o0', 'o1', 'nada']);
    expect(si.items.enum).toEqual(['leche', 'pan']);
    expect(messages[0].content).toContain('o1 = Subir');
    expect(messages[1].content).toBe('quiero bajar');
  });

  test('si duda entre dos, ninguna cuenta como segura', async () => {
    expect((await pick(reply({ elige: { meta: ['o0', 'nada'] }, si: [] }))).meta).toEqual({ o0: 0.5, o1: 0, nada: 0.5 });
  });

  test.each([
    ['le faltó una', reply({ elige: {}, si: [] })],
    ['inventó una opción', reply({ elige: { meta: ['o9'] }, si: [] })],
    // Cada una pesaría tan poco que un tema delicado no se notaría.
    ['puso más de dos', reply({ elige: { meta: ['o0', 'o1', 'nada'] }, si: [] })],
    ['no es JSON', vi.fn(async () => said('Bajar'))],
    ['se cortó', reply({ elige: { meta: ['o0'] }, si: [] }, 'length')],
  ])('%s: no se inventa la respuesta', async (_, fetcher) => {
    await expect(pick(fetcher)).rejects.toMatchObject({ code: 'ai_failed' });
  });
});

test('los números que no dijo llegan vacíos', async () => {
  const fetcher = vi.fn(async () => said('{"peso":90.5,"edad":null}'));
  const fields = {
    peso: { type: 'number' as const, instructions: 'Peso', unit: 'kg' },
    edad: { type: 'number' as const, instructions: 'Edad', unit: 'años' },
  };
  await expect(extractNumbers('peso 90.5', fields, { key, fetcher, timeoutMs: 1000 })).resolves.toEqual({ peso: 90.5, edad: null });
  expect(sent(fetcher).response_format.json_schema.schema.properties.edad).toEqual({
    type: ['number', 'null'],
    description: 'Edad (años)',
  });
});

test('conforme se escribe, con el último trozo sin texto como lo manda Google', async () => {
  const lines = [
    { choices: [{ delta: { content: 'Hola', role: 'assistant' }, index: 0 }], usage: { total_tokens: 3 } },
    { choices: [{ delta: { content: ' año', role: 'assistant' }, index: 0 }] },
    { choices: [{ delta: { extra_content: { google: { thought_signature: 'x' } }, role: 'assistant' }, finish_reason: 'stop', index: 0 }] },
  ];
  const text = `${lines.map((line) => `data: ${JSON.stringify(line)}\n\n`).join('')}data: [DONE]\n\n`;
  const fetcher = vi.fn(async () => new Response(text));
  const writing = chatStream(input, { key, fetcher, timeoutMs: 1000, careful: true });
  const steps: string[] = [];
  let step = await writing.next();
  for (; !step.done; step = await writing.next()) steps.push(step.value);
  expect(steps.at(-1)).toBe('Hola año');
  expect(step.value).toEqual({ text: 'Hola año', cut: false });
  expect(sent(fetcher)).toMatchObject({ stream: true, model: GEMINI.careful });
});

test.each([
  ['su filtro la cortó a media frase', 'Puedes tomar hasta', 'content_filter'],
  ['terminó sin escribir nada', '', 'stop'],
  ['pensar agotó el espacio', '', 'length'],
])('conforme se escribe, %s: no es una respuesta', async (_, content, finish_reason) => {
  const text = `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason }] })}\n\n`;
  const writing = chatStream(input, { key, fetcher: async () => new Response(text), timeoutMs: 1000 });
  const read = async () => {
    for (let step = await writing.next(); !step.done; step = await writing.next());
  };
  await expect(read()).rejects.toMatchObject({ code: 'ai_failed' });
});

describe('buscar en internet', () => {
  const found = { candidates: [{ content: { parts: [{ text: 'Huevo: $77' }] }, finishReason: 'STOP' }] };
  const search = (fetcher: typeof fetch) => searchWeb({ system: 's', user: 'u' }, { key, fetcher, timeoutMs: 1000 });

  test('la clave va en su encabezado, nunca en la dirección, y puede buscar', async () => {
    const fetcher = vi.fn(async (_url: unknown, _init?: RequestInit) => json(found));
    await expect(search(fetcher as unknown as typeof fetch)).resolves.toEqual(found);
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI.careful}:generateContent`);
    expect(String(url)).not.toContain(key);
    const headers = new Headers(init!.headers);
    expect(headers.get('x-goog-api-key')).toBe(key);
    expect(headers.has('authorization')).toBe(false);
    expect(init!.cache).toBe('no-store');
    expect(sent(fetcher)).toEqual({
      systemInstruction: { parts: [{ text: 's' }] },
      contents: [{ role: 'user', parts: [{ text: 'u' }] }],
      tools: [{ google_search: {} }],
      generationConfig: { temperature: 0, maxOutputTokens: 3000, thinkingConfig: { thinkingLevel: 'low' } },
    });
  });

  test.each([
    ['saturado', async () => refusal(503, 'overloaded'), 'ai_busy'],
    ['sin saldo', async () => refusal(402), 'ai_quota'],
    ['rechazado', async () => refusal(400), 'ai_failed'],
    ['sin respuesta', async () => json({ candidates: [] }), 'ai_failed'],
    ['cortado a la mitad', async () => new Response('{"cand'), 'ai_busy'],
    ['sin red', async () => Promise.reject(new TypeError('fetch failed')), 'ai_busy'],
  ])('%s: un solo intento, que repetir cobra otra vez', async (_, answer, code) => {
    const fetcher = vi.fn(answer);
    await expect(search(fetcher)).rejects.toMatchObject({ code });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(log.mock.calls)).not.toContain(key);
  });

  test('sin clave no pregunta', async () => {
    const fetcher = vi.fn();
    await expect(searchWeb({ system: 's', user: 'u' }, { key: null, fetcher, timeoutMs: 100 })).rejects.toMatchObject({ code: 'ai_off' });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
