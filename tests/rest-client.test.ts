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
    expect(push.prefs()).toEqual({ tone: true, push: true });
  });

  test('con la misma clave no se suscribe otra vez; con otra, sí', async () => {
    await new RestPush(phone()).enable();
    expect(subscribe).not.toHaveBeenCalled();
    subscribed = new Uint8Array([9]).buffer;
    await new RestPush(phone()).enable();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(subscribe).toHaveBeenCalledTimes(1);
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
