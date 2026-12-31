/** Quién contesta: Google primero y Cloudflare de respaldo. */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { aiReady, chat, chatStream, decide, extractNumbers } from '../lib/ai/models';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const choice = (content: string) => ({ choices: [{ message: { content }, finish_reason: 'stop' }] });
const chunk = (content: string, finish_reason: string | null = null) =>
  `data: ${JSON.stringify({ choices: [{ delta: { content }, finish_reason }] })}\n\n`;
type Reply = (init: RequestInit) => Response | Promise<Response>;

const GOOGLE = {
  ok: () => json(choice('de Google')),
  broke: () => json([{ error: { status: 'RESOURCE_EXHAUSTED', message: 'credits depleted' } }], 402),
  busy: () => json([{ error: { message: 'overloaded' } }], 503),
  bad: () => json([{ error: { message: 'x' } }], 400),
};
const CLOUD = {
  ok: () => json({ result: choice('de Cloudflare') }),
  quota: () => json({ errors: [{ code: 4006 }] }, 429),
  busy: () => json({ errors: [{ code: 3040 }] }, 429),
  bad: () => json({ errors: [{ code: 10000 }] }, 401),
};

/** Contesta según a quién se le pregunta, y dice a quién se le preguntó. */
function net(google: Reply, cloudflare: Reply) {
  const asked: string[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    const who = url.includes('googleapis') ? 'google' : 'cloudflare';
    asked.push(who);
    return who === 'google' ? google(init) : cloudflare(init);
  }) as unknown as typeof fetch;
  return { fetcher, asked };
}
const input = { system: 's', user: 'u', maxTokens: 9 };
/** No contesta nunca: solo se rinde cuando se acaba el tiempo o cancelan. */
const never: Reply = (init) =>
  new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(new Error('abort'))));

beforeEach(() => {
  vi.stubEnv('GEMINI_API_KEY', 'g');
  vi.stubEnv('CLOUDFLARE_ACCOUNT_ID', 'c');
  vi.stubEnv('CLOUDFLARE_AI_TOKEN', 't');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('con las dos claves', () => {
  test('contesta Google y a Cloudflare no se le manda nada', async () => {
    const { fetcher, asked } = net(GOOGLE.ok, CLOUD.ok);
    expect((await chat(input, { fetcher, timeoutMs: 10_000 })).text).toBe('de Google');
    expect(asked).toEqual(['google']);
  });

  test.each([
    ['sin saldo', GOOGLE.broke, 1],
    ['saturado', GOOGLE.busy, 2],
    ['con la clave mala', GOOGLE.bad, 1],
  ])('%s, contesta Cloudflare', async (_, google, tries) => {
    const { fetcher, asked } = net(google, CLOUD.ok);
    expect((await chat(input, { fetcher, timeoutMs: 10_000 })).text).toBe('de Cloudflare');
    expect(asked).toEqual([...Array(tries).fill('google'), 'cloudflare']);
  });

  test('las preguntas cerradas y los números también tienen respaldo', async () => {
    const answers = { a: { type: 'noul', noul: 0.9 } };
    const { fetcher } = net(GOOGLE.broke, () => json({ result: { answers } }));
    const questions = { a: { type: 'noul' as const, instructions: '¿?' } };
    expect(await decide('t', questions, { fetcher, timeoutMs: 10_000 })).toEqual({ a: { si: 0.9 } });
    const numbers = net(GOOGLE.broke, () => json({ result: { answers: { n: { value: 7, confidence: 0.9 } } } }));
    const fields = { n: { type: 'number' as const, instructions: 'x', unit: 'kg' } };
    expect(await extractNumbers('t', fields, { fetcher: numbers.fetcher, timeoutMs: 10_000 })).toEqual({ n: 7 });
  });

  test.each([
    // Lo que se arregla intentando otra vez va antes que «vuelve mañana».
    [GOOGLE.busy, CLOUD.quota, 'ai_busy'],
    [GOOGLE.broke, CLOUD.busy, 'ai_busy'],
    [GOOGLE.broke, CLOUD.quota, 'ai_quota'],
    [GOOGLE.bad, CLOUD.quota, 'ai_quota'],
    [GOOGLE.bad, CLOUD.bad, 'ai_failed'],
  ])('si fallan los dos, dice lo que tiene mejor remedio (%#)', async (google, cloudflare, code) => {
    const { fetcher } = net(google, cloudflare);
    await expect(chat(input, { fetcher, timeoutMs: 10_000 })).rejects.toMatchObject({ code });
  });

  test('si Google no contesta, le deja tiempo a Cloudflare', async () => {
    const { fetcher, asked } = net(never, CLOUD.ok);
    const start = Date.now();
    expect((await chat(input, { fetcher, timeoutMs: 8000 })).text).toBe('de Cloudflare');
    expect(Date.now() - start).toBeLessThan(6000);
    expect(asked).toEqual(['google', 'cloudflare']);
  }, 10_000);

  test('sin tiempo para empezar otra vez, ya no pregunta', async () => {
    const { fetcher, asked } = net(never, CLOUD.ok);
    await expect(chat(input, { fetcher, timeoutMs: 100 })).rejects.toMatchObject({ code: 'ai_busy' });
    expect(asked).toEqual(['google']);
  });

  test('si la persona cancela, no se manda a nadie más', async () => {
    const control = new AbortController();
    const { fetcher, asked } = net(never, CLOUD.ok);
    const waiting = chat(input, { fetcher, timeoutMs: 10_000, signal: control.signal });
    control.abort();
    await expect(waiting).rejects.toMatchObject({ code: 'ai_busy' });
    expect(asked).toEqual(['google']);
  });
});

describe('con una sola clave, o sin ninguna', () => {
  test('sin la de Google contesta Cloudflare, como antes', async () => {
    vi.stubEnv('GEMINI_API_KEY', '');
    const { fetcher, asked } = net(GOOGLE.ok, CLOUD.ok);
    expect(aiReady()).toBe(true);
    expect((await chat(input, { fetcher, timeoutMs: 1000 })).text).toBe('de Cloudflare');
    expect(asked).toEqual(['cloudflare']);
  });

  test('sin la de Cloudflare, el error de Google pasa tal cual', async () => {
    vi.stubEnv('CLOUDFLARE_AI_TOKEN', '');
    const { fetcher, asked } = net(GOOGLE.broke, CLOUD.ok);
    await expect(chat(input, { fetcher, timeoutMs: 1000 })).rejects.toMatchObject({ code: 'ai_quota' });
    expect(asked).toEqual(['google']);
  });

  test('sin claves, la ayuda está apagada', async () => {
    vi.stubEnv('GEMINI_API_KEY', '');
    vi.stubEnv('CLOUDFLARE_ACCOUNT_ID', '');
    expect(aiReady()).toBe(false);
    await expect(chat(input, { timeoutMs: 1000 })).rejects.toMatchObject({ code: 'ai_off' });
  });
});

describe('conforme se escribe', () => {
  const written = (...parts: string[]) => () => new Response(parts.join(''));
  const read = async (writing: ReturnType<typeof chatStream>) => {
    const steps: string[] = [];
    let step = await writing.next();
    for (; !step.done; step = await writing.next()) steps.push(step.value);
    return { steps, reply: step.value };
  };

  test('si Google no empieza, escribe Cloudflare', async () => {
    const { fetcher } = net(GOOGLE.broke, written(chunk('Hola'), chunk('', 'stop')));
    const { reply } = await read(chatStream(input, { fetcher, timeoutMs: 10_000 }));
    expect(reply).toEqual({ text: 'Hola', cut: false });
  });

  test('si Google termina sin escribir nada, también', async () => {
    const { fetcher, asked } = net(written(chunk('', 'content_filter')), written(chunk('Hola', 'stop')));
    expect((await read(chatStream(input, { fetcher, timeoutMs: 10_000 }))).reply.text).toBe('Hola');
    expect(asked).toEqual(['google', 'cloudflare']);
  });

  test('si ya había empezado, no vuelve a empezar con otro', async () => {
    const { fetcher, asked } = net(written(chunk('No entrenes si')), written(chunk('Otra cosa', 'stop')));
    await expect(read(chatStream(input, { fetcher, timeoutMs: 10_000 }))).rejects.toMatchObject({ code: 'ai_busy' });
    expect(asked).toEqual(['google']);
  });

  test('si dejan de leer, se corta la consulta', async () => {
    let signal: AbortSignal | undefined;
    const { fetcher } = net((init) => {
      signal = init.signal!;
      return new Response(chunk('Hola') + chunk(' y más'));
    }, CLOUD.ok);
    const writing = chatStream(input, { fetcher, timeoutMs: 10_000 });
    await writing.next();
    await writing.return({ text: '', cut: true });
    expect(signal!.aborted).toBe(true);
  });
});

describe('las imágenes del video van solo a Google', () => {
  const alone = { alone: true, timeoutMs: 10_000 };

  test.each([
    ['sin saldo', GOOGLE.broke, 'ai_quota'],
    ['saturado', GOOGLE.busy, 'ai_busy'],
    ['con la clave mala', GOOGLE.bad, 'ai_failed'],
  ])('%s, no se manda a Cloudflare', async (_, google, code) => {
    const { fetcher, asked } = net(google, CLOUD.ok);
    await expect(chat(input, { ...alone, fetcher })).rejects.toMatchObject({ code });
    expect(asked).not.toContain('cloudflare');
  });

  test('sin la clave de Google, está apagada aunque haya Cloudflare', async () => {
    vi.stubEnv('GEMINI_API_KEY', '');
    const { fetcher, asked } = net(GOOGLE.ok, CLOUD.ok);
    await expect(chat(input, { ...alone, fetcher })).rejects.toMatchObject({ code: 'ai_off' });
    expect(asked).toEqual([]);
  });
});
