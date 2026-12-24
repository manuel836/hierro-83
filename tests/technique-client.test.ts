/** El cliente del trabajador: qué pasa cuando la persona sale de la app a la mitad. */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Answer, Ask } from '../lib/technique/messages';
import type { RunOptions, RunResult } from '../lib/technique/types';

type Script = (ask: Ask, reply: (answer: Record<string, unknown>) => void) => void;

let visible = true;
let listeners: (() => void)[] = [];
let runs: { visible: boolean }[] = [];
/** Qué contesta cada análisis, en orden. */
let scripts: Script[] = [];

const show = (value: boolean) => {
  visible = value;
  [...listeners].forEach((listener) => listener());
};
const soon = () => new Promise((resolve) => setTimeout(resolve, 0));

class FakeWorker {
  onmessage: ((event: { data: Answer }) => void) | null = null;
  onerror: unknown = null;
  private dead = false;
  terminate() {
    this.dead = true;
  }
  postMessage(ask: Ask) {
    const reply = (answer: Record<string, unknown>) =>
      setTimeout(() => !this.dead && this.onmessage?.({ data: { id: ask.id, ...answer } as Answer }), 0);
    if (ask.kind !== 'run') {
      reply({ kind: 'done', value: {} });
      return;
    }
    runs.push({ visible });
    scripts[runs.length - 1](ask, reply);
  }
}

const measured = (videoError: string | null) => ({ analysis: { reps: [1, 2, 3] }, videoError }) as unknown as RunResult;
const options = {} as RunOptions;

beforeEach(() => {
  visible = true;
  listeners = [];
  runs = [];
  vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '' }));
  vi.stubGlobal('document', {
    get visibilityState() {
      return visible ? 'visible' : 'hidden';
    },
    documentElement: {},
    styleSheets: [],
    addEventListener: (_: string, listener: () => void) => listeners.push(listener),
    removeEventListener: (_: string, listener: () => void) => {
      listeners = listeners.filter((other) => other !== listener);
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

async function start() {
  const { TechniqueClient } = await import('../lib/technique/client');
  const client = new TechniqueClient();
  await client.open(new File(['x'], 'serie.mov'));
  return client;
}

const leaveAndFail: Script = (_, reply) => {
  show(false);
  reply({ kind: 'done', value: measured('EncodingError') });
};

describe('salir de la app a medio análisis', () => {
  test('espera a que vuelva y lo intenta una vez más', async () => {
    scripts = [leaveAndFail, (_, reply) => reply({ kind: 'done', value: measured(null) })];
    const client = await start();
    const result = client.run(options, () => {});
    await soon();
    await soon();
    expect(runs).toHaveLength(1);
    show(true);
    expect((await result).videoError).toBeNull();
    expect(runs).toEqual([{ visible: true }, { visible: true }]);
  });

  test('si el segundo intento falla, no se pierden las medidas del primero', async () => {
    scripts = [leaveAndFail, (_, reply) => reply({ kind: 'problem', code: 'failed', detail: 'otra vez' })];
    const client = await start();
    const result = client.run(options, () => {});
    await soon();
    await soon();
    show(true);
    expect((await result).analysis.reps).toHaveLength(3);
  });

  test('cancelar mientras espera no deja nada corriendo', async () => {
    scripts = [leaveAndFail];
    const client = await start();
    const result = client.run(options, () => {});
    const outcome = expect(result).rejects.toMatchObject({ code: 'stopped' });
    await soon();
    await soon();
    client.close();
    await outcome;
    show(true);
    await soon();
    expect(runs).toHaveLength(1);
    expect(listeners).toHaveLength(0);
  });
});

test('sin salir de la app, una falla se dice a la primera', async () => {
  scripts = [(_, reply) => reply({ kind: 'problem', code: 'failed', detail: 'x' })];
  const client = await start();
  await expect(client.run(options, () => {})).rejects.toMatchObject({ code: 'failed', detail: 'x' });
  expect(runs).toHaveLength(1);
});

test('de varios cuadros pedidos a la vez, solo llega el último', async () => {
  const client = await start();
  const [first, second, third] = [client.frame(1), client.frame(2), client.frame(3)];
  expect(await second).toBeNull();
  expect(await first).not.toBeNull();
  expect(await third).not.toBeNull();
});
