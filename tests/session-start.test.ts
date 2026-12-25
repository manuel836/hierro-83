/** Empezar un entreno con o sin señal, y lo que se guarda para poder hacerlo. */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { setProblem } from '../lib/sessions/check';
import type { Ready } from '../lib/sessions/contract';
import { sessionHref, sessionIdFrom } from '../lib/sessions/link';
import {
  hasDay,
  localSession,
  prepareOffline,
  readReady,
  refreshReady,
  rememberSets,
  renewOffline,
} from '../lib/sessions/ready-copy';
import { startWorkout, StartError, type Choice, type StartDeps } from '../lib/sessions/start';
import type { SessionDetail, SetRow } from '../lib/sessions/store';
import { getWorkbook } from '../lib/sessions/workbook';
import { setCreateSchema } from '../lib/validation/set';
import * as fc from 'fast-check';

const ID = '00000000-0000-4000-8000-0000000000b1';
const OTHER = '00000000-0000-4000-8000-0000000000b2';
const SQUAT = '00000000-0000-4000-8000-0000000000a1';
const BENCH = '00000000-0000-4000-8000-0000000000a2';
const NOW = new Date('2026-01-10T18:00:00.000Z');

const ready: Ready = {
  drafts: [
    { templateId: null, programDayId: 'dia', title: 'Semana 2, día 1', exercises: [{ exercise_id: BENCH, position: 0 }] },
    {
      templateId: 'rutina',
      programDayId: null,
      title: 'Día A',
      exercises: [{ exercise_id: SQUAT, position: 0, exercise_name: 'Sentadilla' }],
    },
  ],
  previous: {
    [SQUAT]: [
      { weightKg: 95, reps: 5, rir: 3, side: 'both', setType: 'normal' },
      { weightKg: 100, reps: 5, rir: 2, side: 'both', setType: 'normal' },
    ],
    [BENCH]: [{ weightKg: 80, reps: 5, rir: null, side: 'both', setType: 'normal' }],
  },
  coachNote: 'Baja más lento',
};

function phone(answer: () => Promise<Response>, over: Partial<StartDeps> = {}) {
  const begun: SessionDetail[] = [];
  const sent: { url: string; body: unknown }[] = [];
  const deps: Partial<StartDeps> = {
    book: {
      open: () => null,
      get: (id) => (begun.some((s) => s.id === id) ? ({} as never) : null),
      begin: (session) => void begun.push(session),
      load: async () => ({ state: 'waiting', session: null }),
      closed: () => [],
    },
    fetcher: (async (url: string, init: RequestInit) => {
      sent.push({ url, body: JSON.parse(String(init.body)) });
      return answer();
    }) as typeof fetch,
    ready: () => ready,
    newId: () => ID,
    now: () => NOW,
    ...over,
  };
  return { begun, sent, start: (choice: Choice) => startWorkout(choice, deps) };
}
const json = (body: object, status: number) => async () => new Response(JSON.stringify(body), { status });
const offline = () => Promise.reject(new TypeError('sin red'));

describe('empezar', () => {
  test('con señal lo crea el servidor, con el número que puso el teléfono', async () => {
    const { start, sent } = phone(json({ session: { id: ID } }, 201));
    expect(await start({ templateId: 'rutina' })).toEqual({ sessionId: ID, alreadyOpen: false });
    expect(sent).toEqual([{ url: '/api/sessions', body: { templateId: 'rutina', clientId: ID } }]);
  });

  test('un día del programa va a su propia dirección', async () => {
    const { start, sent } = phone(json({ sessionId: ID }, 201));
    await start({ programId: 'p', dayId: 'dia' });
    expect(sent).toEqual([{ url: '/api/programs/p/days/dia/start', body: { clientId: ID } }]);
  });

  test.each([
    ['sin red', offline],
    ['con el servidor caído', json({}, 503)],
  ])('%s empieza con lo guardado, con el mismo número', async (_name, answer) => {
    const { start, begun, sent } = phone(answer);
    expect(await start({ templateId: 'rutina' })).toEqual({ sessionId: ID, alreadyOpen: false });
    expect(sent[0].body).toMatchObject({ clientId: ID });
    expect(begun).toMatchObject([
      {
        id: ID,
        client_id: ID,
        status: 'active',
        started_at: NOW.toISOString(),
        template_id: 'rutina',
        template: { name: 'Día A' },
        programDayTitle: null,
        lastSets: { [SQUAT]: { weightKg: 100, reps: 5, rir: 2 } },
        coachNote: 'Baja más lento',
        sets: [],
      },
    ]);
    // Solo lo de sus ejercicios.
    expect(Object.keys(begun[0].previous)).toEqual([SQUAT]);
  });

  test('sin señal, un día del programa lleva su título', async () => {
    const { start, begun } = phone(offline);
    await start({ programId: 'p', dayId: 'dia' });
    expect(begun).toMatchObject([
      { program_day_id: 'dia', template_id: null, template: null, programDayTitle: 'Semana 2, día 1' },
    ]);
  });

  test('si el servidor no contesta a tiempo, no se queda esperando', async () => {
    const hung = phone(offline, {
      patienceMs: 20,
      fetcher: ((_url: string, { signal }: RequestInit) =>
        new Promise((_, reject) => signal!.addEventListener('abort', () => reject(signal!.reason)))) as typeof fetch,
    });
    expect(await hung.start({ templateId: 'rutina' })).toMatchObject({ sessionId: ID });
    expect(hung.begun).toHaveLength(1);
  });

  test('con uno en curso, aquí o en su cuenta, lleva a ese', async () => {
    const here = phone(offline);
    const going = { session: { id: OTHER } } as never;
    expect(
      await startWorkout({ templateId: 'rutina' }, { book: { open: () => going, get: () => null, begin: () => {}, load: async () => ({ state: 'saved', session: null }), closed: () => [] }, fetcher: offline as never, ready: () => ready }),
    ).toEqual({ sessionId: OTHER, alreadyOpen: true });
    expect(here.begun).toEqual([]);
    const { start } = phone(json({ error: 'active_session_exists', sessionId: OTHER }, 409));
    expect(await start({ templateId: 'rutina' })).toEqual({ sessionId: OTHER, alreadyOpen: true });
  });

  test('un día ya terminado en este teléfono no se empieza otra vez; uno descartado sí', async () => {
    const closed = (finished: boolean) => ({
      open: () => null,
      get: () => null,
      begin: () => {},
      load: async () => ({ state: 'saved' as const, session: null }),
      closed: () => [{ id: OTHER, dayId: 'dia', startedAt: NOW.toISOString(), finished }],
    });
    const choice = { programId: 'p', dayId: 'dia' };
    const done = phone(offline, { book: closed(true) });
    await expect(done.start(choice)).rejects.toMatchObject({ code: 'finished' });
    expect(done.sent).toEqual([]);
    await expect(phone(offline, { book: closed(false) }).start(choice)).resolves.toMatchObject({ sessionId: ID });
    // Una rutina suelta sí se puede repetir.
    await expect(
      phone(offline, { book: closed(true) }).start({ templateId: 'rutina' }),
    ).resolves.toMatchObject({ sessionId: ID });
  });

  test('si el que ya existe es este mismo, es que la respuesta anterior se perdió', async () => {
    const { start } = phone(json({ error: 'active_session_exists', sessionId: ID }, 409));
    expect(await start({ templateId: 'rutina' })).toEqual({ sessionId: ID, alreadyOpen: false });
  });

  test.each<[string, () => Promise<Response>, Choice, StartError['code'], RegExp]>([
    ['sin señal, un entreno libre', offline, {}, 'free_offline', /necesita señal/],
    ['sin señal, algo que no está en el teléfono', offline, { templateId: 'nueva' }, 'no_draft', /Abre la app una vez con señal/],
    ['con la sesión caducada', json({}, 401), { templateId: 'rutina' }, 'signed-out', /Entra otra vez/],
    ['un día ya hecho', json({ error: 'day_done' }, 409), { programId: 'p', dayId: 'dia' }, 'failed', /Inténtalo de nuevo/],
  ])('%s: no empieza y dice por qué', async (_name, answer, choice, code, message) => {
    const { start, begun } = phone(answer);
    const error = await start(choice).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StartError);
    expect(error).toMatchObject({ code, message: expect.stringMatching(message) });
    expect(begun).toEqual([]);
  });
});

describe('lo guardado para empezar', () => {
  let box: Map<string, string>;
  const fetcher = vi.fn();
  beforeEach(() => {
    box = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => box.get(key) ?? null,
      setItem: (key: string, value: string) => void box.set(key, value),
    });
    fetcher.mockReset().mockImplementation(async () => Response.json({ ready }));
    vi.stubGlobal('fetch', fetcher);
    return () => vi.unstubAllGlobals();
  });

  test('se pide como mucho cada 10 minutos, salvo que se exija', async () => {
    await refreshReady();
    await refreshReady();
    expect(fetcher).toHaveBeenCalledTimes(1);
    await refreshReady(true);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(readReady()).toEqual(ready);
  });

  test('al abrir la app deja listas también las pantallas, aunque no se visiten', async () => {
    await prepareOffline();
    expect(fetcher.mock.calls.map(([url]) => url).sort()).toEqual([
      '/api/programs',
      '/api/sessions/ready',
      '/api/templates',
      '/api/today',
    ]);
    expect(box.has('h83-copia:/api/templates')).toBe(true);
    expect([hasDay('dia'), hasDay('otro')]).toEqual([true, false]);
    // Recién hecho, no se repite; solo lo que no alcanzó a llegar.
    fetcher.mockClear();
    await prepareOffline();
    expect(fetcher).not.toHaveBeenCalled();
    box.delete('h83-copia:/api/today');
    await prepareOffline();
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual(['/api/today']);
  });

  test('lo que se exige mientras hay una petición en camino se pide otra vez al llegar', async () => {
    let arrive = (_: Response) => {};
    fetcher.mockImplementationOnce(() => new Promise<Response>((resolve) => (arrive = resolve)));
    const first = refreshReady();
    const forced = refreshReady(true);
    expect(fetcher).toHaveBeenCalledTimes(1);
    arrive(Response.json({ ready: { ...ready, drafts: [] } }));
    await Promise.all([first, forced]);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(readReady()).toEqual(ready);
  });

  test('un día que el servidor vuelve a ofrecer se reabrió; si aún no lo sabía terminado, no', async () => {
    const page = { localStorage, addEventListener() {}, removeEventListener() {}, dispatchEvent() {} };
    vi.stubGlobal('window', page);
    const closed = (id: string, dayId: string) => ({ id, dayId, startedAt: NOW.toISOString(), finished: true });
    const days = () => getWorkbook().closed().map(({ dayId }) => dayId);
    box.set('h83-cerrados', JSON.stringify([closed(ID, 'dia'), closed(OTHER, 'otro')]));
    const session = { id: ID, status: 'completed', started_at: NOW.toISOString(), sets: [] };
    const waiting = { session, start: true, changed: {}, removed: {}, status: 'x', feedback: null };
    box.set('h83-entrenos', JSON.stringify({ [ID]: waiting }));
    await refreshReady(true);
    expect(days()).toEqual(['dia', 'otro']);
    box.set('h83-entrenos', '{}');
    await refreshReady(true);
    expect(days()).toEqual(['otro']);
  });

  test('un entreno recién subido renueva lo que sigue y las pantallas', async () => {
    await prepareOffline();
    fetcher.mockClear();
    await renewOffline();
    expect(fetcher).toHaveBeenCalledTimes(4);
  });

  test('sin red se queda lo que había, y si cambió la cuenta no se guarda', async () => {
    await refreshReady();
    fetcher.mockRejectedValueOnce(new TypeError('sin red'));
    await refreshReady(true);
    expect(readReady()).toEqual(ready);
    fetcher.mockImplementationOnce(async () => {
      box.clear();
      box.set('h83-cuenta', 'otra');
      return Response.json({ ready });
    });
    await refreshReady(true);
    expect(readReady()).toBeNull();
  });

  const done = (weight_kg: number, patch: Partial<SetRow> = {}): SetRow => ({
    client_id: `${weight_kg}`, session_id: ID, user_id: '', exercise_id: SQUAT, set_index: 0, side: 'both',
    weight_kg, reps: 5, is_warmup: false, ...patch,
  });

  test('al terminar, lo de hoy es «la última vez»; una descarga y el calentamiento no', async () => {
    await refreshReady();
    const today = localSession(ready.drafts[1], ready, ID, NOW);
    rememberSets({ ...today, sets: [done(60, { is_warmup: true }), done(110)] });
    expect(readReady()?.previous[SQUAT]).toMatchObject([{ weightKg: 110, reps: 5 }]);
    const deload = [{ reps: 5, weightKg: 70, deload: true }];
    rememberSets({
      ...today,
      exercises: [{ exercise_id: SQUAT, position: 0, planned_sets: deload }],
      sets: [done(70)],
    });
    expect(readReady()?.previous[SQUAT]).toMatchObject([{ weightKg: 110 }]);
  });
});

test('una serie se acepta aquí exactamente cuando el servidor la aceptaría', async () => {
  const number = fc.oneof(
    fc.integer({ min: -5, max: 1010 }),
    fc.double({ min: -5, max: 1010, noNaN: true }),
    fc.constantFrom(0, 1000, 1000.5, NaN, Infinity),
  );
  await fc.assert(
    fc.property(number, number, fc.option(fc.oneof(fc.integer({ min: -2, max: 12 }), fc.constant(2.5))), fc.boolean(), (weightKg, reps, rir, bodyweight) => {
      const accepted = setCreateSchema.safeParse({
        exerciseId: SQUAT, clientId: ID, setIndex: 0, weightKg, reps, rir, bodyweight,
      }).success;
      expect(setProblem({ weightKg, reps, rir, bodyweight }) === null).toBe(accepted);
    }),
    { numRuns: 2000 },
  );
});

test('la dirección del entreno en curso lleva su número después de #', () => {
  expect(sessionHref(ID)).toBe(`/entreno/sesion#${ID}`);
  expect(sessionIdFrom(`#${ID}`)).toBe(ID);
  for (const hash of ['', '#', '#abc', `#${ID}x`]) expect(sessionIdFrom(hash)).toBeNull();
});
