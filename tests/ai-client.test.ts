/** Cliente de Cloudflare: errores, reintento y forma de las respuestas. */
import { describe, expect, test, vi } from 'vitest';
import { AiError, aiKeys, chat, decide, extractNumbers, MODELS } from '../lib/ai/cloudflare';

const keys = { accountId: 'cuenta', token: 'clave-de-prueba' };
const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status });
const failure = (code: number, status: number) => json({ errors: [{ code, message: 'x' }] }, status);
const said = (content: string | null, finish_reason = 'stop') =>
  json({ result: { choices: [{ message: { content }, finish_reason }] } });
const ask = (fetcher: typeof fetch, timeoutMs = 5000) =>
  chat({ system: 's', user: 'u', maxTokens: 10 }, { keys, fetcher, timeoutMs });

describe('claves', () => {
  test('hacen falta las dos', () => {
    expect(aiKeys({ CLOUDFLARE_ACCOUNT_ID: 'a', CLOUDFLARE_AI_TOKEN: ' b\n' })).toEqual({ accountId: 'a', token: 'b' });
    expect(aiKeys({ CLOUDFLARE_ACCOUNT_ID: 'a' })).toBeNull();
    expect(aiKeys({})).toBeNull();
  });

  test('sin claves ni siquiera pregunta', async () => {
    const fetcher = vi.fn();
    await expect(chat({ system: '', user: 'u', maxTokens: 1 }, { keys: null, fetcher, timeoutMs: 100 })).rejects.toEqual(new AiError('ai_off'));
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe('errores', () => {
  test('el cupo del día no se reintenta', async () => {
    const fetcher = vi.fn(async () => failure(3036, 429));
    await expect(ask(fetcher)).rejects.toMatchObject({ code: 'ai_quota' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  test('saturado: insiste una vez y sale adelante', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(failure(3040, 429)).mockResolvedValueOnce(said('hola'));
    await expect(ask(fetcher)).resolves.toEqual({ text: 'hola', cut: false });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  test('saturado dos veces: avisa', async () => {
    const fetcher = vi.fn(async () => failure(3040, 429));
    await expect(ask(fetcher)).rejects.toMatchObject({ code: 'ai_busy' });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  test('si se acaba el tiempo no vuelve a empezar', async () => {
    const fetcher = vi.fn(
      (_url: unknown, init?: RequestInit) =>
        new Promise<Response>((_, reject) => {
          init!.signal!.addEventListener('abort', () => reject(new Error('abort')));
        }),
    );
    await expect(ask(fetcher as unknown as typeof fetch, 40)).rejects.toMatchObject({ code: 'ai_busy' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['clave mala', () => failure(10000, 401)],
    ['modelo retirado', () => failure(5028, 410)],
    ['otra forma de respuesta', () => json({ result: { texto: 'hola' } })],
  ])('%s: falla sin insistir', async (_, reply) => {
    const fetcher = vi.fn(async () => reply());
    await expect(ask(fetcher)).rejects.toMatchObject({ code: 'ai_failed' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

describe('consultas', () => {
  test('manda la clave, el modelo y las fotos', async () => {
    const fetcher = vi.fn(async (_url: unknown, _init?: RequestInit) => said(null, 'length'));
    const reply = await chat(
      { system: 's', user: 'lee', images: ['data:image/jpeg;base64,AA=='], maxTokens: 7 },
      { keys, fetcher: fetcher as unknown as typeof fetch, timeoutMs: 1000 },
    );
    expect(reply).toEqual({ text: '', cut: true });
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe(`https://api.cloudflare.com/client/v4/accounts/cuenta/ai/run/${MODELS.text}`);
    expect(new Headers(init!.headers).get('authorization')).toBe('Bearer clave-de-prueba');
    const body = JSON.parse(String(init!.body));
    expect(body.max_tokens).toBe(7);
    expect(body.messages[1].content).toEqual([
      { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AA==' } },
      { type: 'text', text: 'lee' },
    ]);
  });

  test('las decisiones llegan como probabilidades', async () => {
    const fetcher = vi.fn(async () =>
      json({
        result: {
          answers: {
            meta: { type: 'choice', choice: 'o0', probabilities: { o0: 0.9, nada: 0.1 }, confidence: 0.8 },
            leche: { type: 'noul', noul: 0.98 },
          },
        },
      }),
    );
    await expect(decide('texto', {}, { keys, fetcher, timeoutMs: 1000 })).resolves.toEqual({
      meta: { o0: 0.9, nada: 0.1 },
      leche: { si: 0.98 },
    });
  });

  test('un número dudoso no cuenta', async () => {
    const fetcher = vi.fn(async () =>
      json({
        result: {
          answers: {
            peso: { type: 'number', value: 90, confidence: 0.99 },
            banca: { type: 'number', value: 100, confidence: 0.2 },
            edad: { type: 'number', value: null },
          },
        },
      }),
    );
    await expect(extractNumbers('texto', {}, { keys, fetcher, timeoutMs: 1000 })).resolves.toEqual({
      peso: 90,
      banca: null,
      edad: null,
    });
  });
});
