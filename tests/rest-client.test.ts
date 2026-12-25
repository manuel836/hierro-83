/** El aviso del descanso en el teléfono: qué se le pide al servidor y cuándo suena el tono. */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { nextUp } from '../lib/rest/next';
import { RestPush, type Phone } from '../lib/rest/push';

const KEY = Buffer.from([4, 1, 2, 3]).toString('base64url');

let data: Map<string, string>;
let calls: { method: string; body?: Record<string, unknown> }[];
let permission: NotificationPermission;
let subscribed: ArrayBuffer | null;
const requestPermission = vi.fn(async () => permission);
const subscribe = vi.fn(async ({ applicationServerKey }: PushSubscriptionOptionsInit) => {
  subscribed = new Uint8Array(applicationServerKey as Uint8Array).buffer;
});
const unsubscribe = vi.fn(async () => {
  subscribed = null;
});

function phone(over: Partial<Phone> = {}): Phone {
  const subscription = () =>
    subscribed && {
      options: { applicationServerKey: subscribed },
      toJSON: () => ({ endpoint: 'https://web.push.apple.com/abc', keys: { p256dh: 'p', auth: 'a' } }),
      unsubscribe,
    };
  return {
    storage: {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => void data.set(key, value),
      removeItem: (key) => void data.delete(key),
    },
    fetcher: (async (_url: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET';
      calls.push({ method, body: init.body ? JSON.parse(String(init.body)) : undefined });
      return method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json({ key: KEY });
    }) as typeof fetch,
    ios: true,
    standalone: true,
    notifications: {
      get permission() {
        return permission;
      },
      requestPermission,
    },
    worker: async () =>
      ({
        pushManager: { getSubscription: async () => subscription(), subscribe },
        getNotifications: async () => [],
      }) as unknown as Awaited<ReturnType<NonNullable<Phone['worker']>>>,
    ...over,
  };
}

const methods = () => calls.map((call) => call.method);
const rest = (seconds: number, body = 'Sigue') => ({
  endsAt: Date.now() + seconds * 1000,
  body,
  sessionId: 's1',
});
const settle = () => vi.advanceTimersByTimeAsync(600);

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  data = new Map([['h83-descanso-aviso', '{"tone":true,"push":true}']]);
  calls = [];
  permission = 'granted';
  subscribed = new Uint8Array([4, 1, 2, 3]).buffer;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('lo programado', () => {
  test('el mismo final no se pide dos veces, ni al volver a abrir la app', async () => {
    const push = new RestPush(phone());
    const one = rest(120);
    push.set(one);
    await settle();
    push.set(one);
    new RestPush(phone()).set(one);
    await settle();
    expect(methods()).toEqual(['POST']);
    expect(calls[0].body).toMatchObject({ seconds: 120, body: 'Sigue', sessionId: 's1' });
  });

  test('un descanso nuevo se programa en el acto: puede bloquear enseguida', async () => {
    await new RestPush(phone()).set(rest(120));
    expect(methods()).toEqual(['POST']);
  });

  test('tres toques a «+15 s» son un solo cambio', async () => {
    const push = new RestPush(phone());
    await push.set(rest(120));
    for (const seconds of [135, 150, 165]) push.set(rest(seconds));
    await settle();
    expect(methods()).toEqual(['POST', 'DELETE', 'POST']);
    expect(calls[2].body?.seconds).toBe(164);
  });

  test('si bloquea a medio ajuste, el cambio sale de una vez', async () => {
    const push = new RestPush(phone());
    await push.set(rest(120));
    push.set(rest(135));
    push.flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(methods()).toEqual(['POST', 'DELETE', 'POST']);
    await settle();
    expect(methods()).toHaveLength(3);
  });

  test('uno nuevo cancela el anterior', async () => {
    const push = new RestPush(phone());
    push.set(rest(120));
    await settle();
    push.set(rest(180));
    await settle();
    expect(methods()).toEqual(['POST', 'DELETE', 'POST']);
    expect(calls[1].body).toEqual({ id: calls[0].body?.id });
  });

  test('saltar cancela, aunque la app se haya cerrado entre tanto', async () => {
    new RestPush(phone()).set(rest(120));
    await settle();
    new RestPush(phone()).set(null);
    expect(methods()).toEqual(['POST', 'DELETE']);
    expect(data.has('h83-descanso-programado')).toBe(false);
  });

  test('saltar antes de que salga la petición no pide nada', async () => {
    const push = new RestPush(phone());
    push.set(rest(120));
    push.set(null);
    await settle();
    expect(calls).toEqual([]);
  });

  test('sin permiso o apagado no pide nada', async () => {
    permission = 'default';
    new RestPush(phone()).set(rest(120));
    await settle();
    permission = 'granted';
    data.clear();
    new RestPush(phone()).set(rest(130));
    await settle();
    expect(calls).toEqual([]);
    expect(requestPermission).not.toHaveBeenCalled();
  });

  describe('con cortes', () => {
    let down: boolean;
    const flaky = () => {
      const working = phone();
      const fetcher = (async (url: string, init: RequestInit = {}) => {
        const response = await working.fetcher(url, init);
        if (down) throw new TypeError('sin red');
        return response;
      }) as typeof fetch;
      return new RestPush({ ...working, fetcher });
    };

    test('insiste con el mismo número hasta que sale, y entonces ya no', async () => {
      down = true;
      const push = flaky();
      push.set(rest(120));
      await vi.advanceTimersByTimeAsync(2_000);
      down = false;
      await vi.advanceTimersByTimeAsync(60_000);
      expect(methods()).toEqual(['POST', 'POST', 'POST']);
      expect(new Set(calls.map(({ body }) => body?.id)).size).toBe(1);
      // Con lo que falta en cada intento, no con lo que faltaba al principio.
      expect(calls.map(({ body }) => body?.seconds)).toEqual([120, 119, 117]);
    });

    test('si iOS cierra la app sin que saliera, al volver a abrirla se pide', async () => {
      down = true;
      const one = rest(120);
      flaky().set(one);
      await vi.advanceTimersByTimeAsync(0);
      calls = [];
      down = false;
      void flaky().set(one);
      await settle();
      expect(methods()).toEqual(['DELETE', 'POST']);
    });

    test('+15 s y −15 s sin red vuelven al mismo final: sale uno solo, y saltar lo cancela', async () => {
      down = true;
      const push = flaky();
      const one = rest(120);
      push.set(one);
      await vi.advanceTimersByTimeAsync(100);
      push.set({ ...one, endsAt: one.endsAt + 15_000 });
      await vi.advanceTimersByTimeAsync(100);
      push.set({ ...one });
      await vi.advanceTimersByTimeAsync(5_000);
      down = false;
      calls = [];
      await vi.advanceTimersByTimeAsync(30_000);
      const posted = calls.filter(({ method }) => method === 'POST').map(({ body }) => body?.id);
      expect(posted).toHaveLength(1);
      push.set(null);
      await vi.advanceTimersByTimeAsync(0);
      expect(calls.at(-1)).toEqual({ method: 'DELETE', body: { id: posted[0] } });
    });

    test('ya no insiste si se saltó el descanso o se acabó', async () => {
      down = true;
      const push = flaky();
      push.set(rest(120));
      await vi.advanceTimersByTimeAsync(0);
      push.set(null);
      calls = [];
      await vi.advanceTimersByTimeAsync(20_000);
      expect(new Set(methods())).toEqual(new Set(['DELETE']));
      const short = flaky();
      short.set(rest(5));
      calls = [];
      await vi.advanceTimersByTimeAsync(300_000);
      // Al momento, al segundo y a los tres.
      expect(calls.filter(({ method }) => method === 'POST')).toHaveLength(3);
      // Y minuto y medio después del final, cancelar tampoco sirve de nada.
      calls = [];
      await vi.advanceTimersByTimeAsync(300_000);
      expect(calls).toEqual([]);
    });

    test('cancelar también insiste: si no, llegaría el aviso de un descanso saltado', async () => {
      down = false;
      const push = flaky();
      await push.set(rest(120));
      down = true;
      push.set(null);
      await vi.advanceTimersByTimeAsync(1_500);
      down = false;
      await vi.advanceTimersByTimeAsync(60_000);
      expect(methods()).toEqual(['POST', 'DELETE', 'DELETE', 'DELETE']);
      expect(new Set(calls.map(({ body }) => body?.id)).size).toBe(1);
    });
  });

  test('sin señal no lanza', async () => {
    const push = new RestPush(phone({ fetcher: async () => Promise.reject(new TypeError('sin red')) }));
    push.set(rest(120));
    await settle();
    await expect(push.set(null)).resolves.toBeUndefined();
    await expect(push.test()).resolves.toBe(false);
  });
});

describe('activar', () => {
  test('dice qué falta según el teléfono', () => {
    const none = { worker: null };
    expect(new RestPush(phone({ ...none, standalone: false })).support()).toBe('needs-install');
    expect(new RestPush(phone({ ...none, ios: false })).support()).toBe('unsupported');
    expect(new RestPush(phone()).support()).toBe('ready');
    permission = 'denied';
    expect(new RestPush(phone()).support()).toBe('blocked');
  });

  test('pide permiso, se suscribe y programa el descanso que ya corría', async () => {
    data.clear();
    subscribed = null;
    const push = new RestPush(phone());
    push.set(rest(120));
    await settle();
    expect(await push.enable()).toBe('on');
    await settle();
    expect(subscribe).toHaveBeenCalledTimes(1);
    expect(methods()).toEqual(['GET', 'POST']);
    expect(push.prefs()).toEqual({ tone: true, push: true, lost: false });
  });

  test('con la misma clave no se suscribe otra vez; con otra, sí', async () => {
    await new RestPush(phone()).enable();
    expect(subscribe).not.toHaveBeenCalled();
    subscribed = new Uint8Array([9]).buffer;
    await new RestPush(phone()).enable();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(subscribe).toHaveBeenCalledTimes(1);
  });

  describe('al abrir la app', () => {
    test('si iOS retiró la suscripción o cambió la clave, se renueva sola', async () => {
      for (const before of [null, new Uint8Array([9]).buffer]) {
        vi.clearAllMocks();
        subscribed = before;
        const push = new RestPush(phone());
        expect(await push.check()).toBe(true);
        expect(subscribe).toHaveBeenCalledTimes(1);
        // Una vez por apertura.
        await push.check();
        expect(subscribe).toHaveBeenCalledTimes(1);
      }
    });

    test('si no se puede renovar o quitaron el permiso, queda apagado y lo dice', async () => {
      subscribed = null;
      subscribe.mockRejectedValueOnce(new DOMException('hace falta un toque', 'NotAllowedError'));
      const push = new RestPush(phone());
      expect(await push.check()).toBe(false);
      expect(push.prefs()).toEqual({ tone: true, push: false, lost: true });
      expect(await push.enable()).toBe('on');
      expect(push.prefs().lost).toBe(false);
      permission = 'denied';
      expect(await new RestPush(phone()).check()).toBe(false);
    });

    test('si falla el servicio de avisos no es culpa del permiso: se intenta la próxima vez', async () => {
      subscribed = null;
      subscribe.mockRejectedValueOnce(new DOMException('push service error', 'AbortError'));
      const push = new RestPush(phone());
      expect(await push.check()).toBe(true);
      expect(push.prefs().push).toBe(true);
      expect(await push.check()).toBe(true);
      expect(subscribe).toHaveBeenCalledTimes(2);
    });

    test('sin señal no se sabe: sigue como estaba y se pregunta después', async () => {
      const working = phone();
      let down = true;
      const push = new RestPush({
        ...working,
        fetcher: (async (...request: Parameters<typeof fetch>) => {
          if (down) throw new TypeError('sin red');
          return working.fetcher(...request);
        }) as typeof fetch,
      });
      subscribed = null;
      expect(await push.check()).toBe(true);
      expect([push.prefs().push, subscribe.mock.calls.length]).toEqual([true, 0]);
      down = false;
      expect(await push.check()).toBe(true);
      expect(subscribe).toHaveBeenCalledTimes(1);
    });

    test('apagado no pregunta nada', async () => {
      data.clear();
      expect(await new RestPush(phone()).check()).toBe(false);
      expect(calls).toEqual([]);
    });
  });

  test('apagar cancela y suelta la suscripción', async () => {
    const push = new RestPush(phone());
    push.set(rest(120));
    await settle();
    await push.disable();
    expect(methods()).toEqual(['POST', 'DELETE']);
    expect(unsubscribe).toHaveBeenCalled();
    expect(push.prefs().push).toBe(false);
  });
});

describe('el texto del aviso', () => {
  test('dice la serie que sigue', () => {
    expect(nextUp({ exerciseName: 'Sentadilla', weightKg: 140, reps: 5 })).toBe('Sigue: Sentadilla, 140 kg × 5');
    expect(nextUp({ exerciseName: 'Dominadas', weightKg: null, reps: 8 })).toBe('Sigue: Dominadas × 8');
    expect(nextUp(null)).toBe('Era la última serie.');
    expect(nextUp({ exerciseName: 'a'.repeat(80), weightKg: null, reps: null })).toBe(`Sigue: ${'a'.repeat(60)}`);
  });
});

describe('el tono', () => {
  const made: string[] = [];
  class FakeAudio {
    currentTime = 0;
    destination = {};
    resume = async () => void made.push('resume');
    suspend = async () => void made.push('suspend');
    createBuffer = () => ({});
    createBufferSource = () => ({ connect() {}, start: () => void made.push('silencio') });
    createOscillator = () => ({
      frequency: { value: 0 },
      connect() {},
      start: (at: number) => void made.push(`pitido ${at}`),
      stop() {},
    });
    createGain = () => ({ gain: { setValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {} });
  }
  const load = async (navigator: object) => {
    made.length = 0;
    vi.resetModules();
    vi.stubGlobal('window', { AudioContext: FakeAudio });
    vi.stubGlobal('navigator', navigator);
    return import('../lib/rest/tone');
  };

  test('en un toque se prepara y se suspende', async () => {
    const { unlockTone } = await load({});
    unlockTone();
    await vi.advanceTimersByTimeAsync(0);
    expect(made).toEqual(['resume', 'silencio', 'suspend']);
  });

  test('tres pitidos encima de la música, y al acabar todo vuelve', async () => {
    const session = { type: 'auto' };
    const { playTone } = await load({ audioSession: session });
    playTone();
    expect(session.type).toBe('transient');
    await vi.advanceTimersByTimeAsync(1000);
    expect(made).toEqual(['resume', 'pitido 0', 'pitido 0.25', 'pitido 0.5', 'suspend']);
    expect(session.type).toBe('auto');
  });

  test('sin audioSession suena igual, y sin audio no lanza', async () => {
    const { playTone } = await load({});
    playTone();
    await vi.advanceTimersByTimeAsync(1000);
    expect(made.filter((step) => step.startsWith('pitido'))).toHaveLength(3);
    vi.stubGlobal('window', {});
    vi.resetModules();
    const silent = await import('../lib/rest/tone');
    expect(() => {
      silent.unlockTone();
      silent.playTone();
    }).not.toThrow();
  });
});
