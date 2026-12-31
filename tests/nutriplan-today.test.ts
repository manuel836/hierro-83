import { describe, expect, it, vi } from 'vitest';
import { dishOptions } from '../lib/nutriplan/menu';
import { loadDay, saveDay } from '../lib/nutriplan/menu-day';
import { buildNutriPlan } from '../lib/nutriplan/plan';
import type { NutriPlanView } from '../lib/nutriplan/store';
import { pendingMeals, registerPlanned } from '../lib/nutriplan/today';
import { menuKey, stableId } from '../lib/nutrition/stable-id';
import { profile, TODAY } from './nutriplan-menus';

const answers = profile();
const plan = { id: 'plan', answers, targets: buildNutriPlan(answers, { today: TODAY }).targets } as unknown as NutriPlanView;
const context = { today: TODAY, suggested: 'default' as const };

function memory() {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

const pending = (storage = memory(), logs: Parameters<typeof pendingMeals>[3] = []) =>
  pendingMeals(plan, TODAY, storage, logs, context);
const log = (meal: string) => ({ clientId: `c-${meal}`, meal }) as Parameters<typeof pendingMeals>[3][number];

describe('pendingMeals: lo que falta del menú de un día', () => {
  it('sin cambios guardados, todas las del menú', async () => {
    expect((await pending()).map((m) => m.slot)).toEqual(['desayuno', 'comida', 'tarde', 'cena']);
  });

  it('respeta el platillo que cambió', async () => {
    const storage = memory();
    const [breakfast] = await pending(storage);
    const other = dishOptions({ answers, date: TODAY, target: plan.targets.default }, 'desayuno', 100).find((d) => d.id !== breakfast.dishId)!;
    saveDay(storage, TODAY, { dishes: { desayuno: other.id } });
    expect((await pending(storage))[0].dishId).toBe(other.id);
  });

  it('quita las registradas y las que fueron otra cosa', async () => {
    const storage = memory();
    const meals = await pending(storage);
    saveDay(storage, TODAY, {
      logged: { desayuno: meals[0] },
      requests: { desayuno: { key: 'k', id: 'id-1', meal: 'desayuno' } },
      ate: { comida: { ids: ['c-comida'], foods: [], macros: { kcal: 500, proteinG: 20, carbsG: 50, fatG: 10 } } },
    });
    const logs = [log('desayuno'), { ...log('comida'), kcal: 500, proteinG: 20, carbsG: 50, fatG: 10, servingG: 100, servings: 1, foodName: 'x' }];
    expect((await pending(storage, logs)).map((m) => m.slot)).toEqual(['tarde', 'cena']);
  });

  it('lo borrado del diario vuelve a faltar, sin tocar lo guardado', async () => {
    const storage = memory();
    const meals = await pending(storage);
    saveDay(storage, TODAY, { logged: { desayuno: meals[0] }, requests: { desayuno: { key: 'k', id: 'id-1', meal: 'desayuno' } } });
    expect((await pending(storage)).map((m) => m.slot)).toContain('desayuno');
    // Solo mira: olvidarlo con un diario viejo haría que se anotara doble.
    expect(loadDay(storage, TODAY).logged?.desayuno).toBeDefined();
  });

  it('sin menú o sin plan, nada', async () => {
    const noMenu = { ...plan, answers: { ...answers, noMenu: true } };
    expect(await pendingMeals(noMenu, TODAY, memory(), [], context)).toEqual([]);
    expect(await pendingMeals(null, TODAY, memory(), [], context)).toEqual([]);
  });

  it('no ofrece la que ya tiene algo anotado a mano', async () => {
    expect((await pending(memory(), [log('comida')])).map((m) => m.slot)).toEqual(['desayuno', 'tarde', 'cena']);
  });
});

describe('registerPlanned: anotar una comida del menú', () => {
  /** Un servidor que guarda por id, como el de verdad. `answer`: qué contesta, y si alcanza a guardar. */
  function server() {
    const diary: ReturnType<typeof log>[] = [];
    const sent: string[] = [];
    const state = { diary, sent, online: true, answer: 'ok' as 'ok' | 'lost' | 'broken' | 'missing' };
    return Object.assign(state, {
      read: async () => (state.online ? [...diary] : null),
      post: async (_: string, init: RequestInit) => {
        const { requestId, items, meal } = JSON.parse(init.body as string) as { requestId: string; items: { slug: string }[]; meal: string };
        sent.push(requestId);
        if (state.answer === 'missing') return new Response('{"error":"food_missing"}', { status: 409 });
        if (state.answer === 'broken') return new Response('{}', { status: 500 });
        for (const [i, { slug }] of items.entries()) {
          const clientId = await stableId(requestId, menuKey(i, slug));
          if (!diary.some((one) => one.clientId === clientId)) diary.push({ ...log(meal), clientId });
        }
        if (state.answer === 'lost') throw new TypeError('red');
        return new Response('{}', { status: 201 });
      },
    });
  }
  const lunchOf = async () => (await pending())[1];
  const register = (lunch: Awaited<ReturnType<typeof lunchOf>>, storage: ReturnType<typeof memory> | null, on: ReturnType<typeof server>) =>
    registerPlanned(plan, TODAY, lunch, storage, on);

  it('manda sus gramos y queda como registrada', async () => {
    const lunch = await lunchOf();
    const storage = memory();
    const post = vi.fn(async (_url: string, _init: RequestInit) => new Response('{}', { status: 201 }));
    expect(await registerPlanned(plan, TODAY, lunch, storage, { read: async () => [], post })).toBe('saved');
    const [url, init] = post.mock.calls[0];
    const state = loadDay(storage, TODAY);
    expect(url).toBe('/api/nutrition/plan/log');
    expect(JSON.parse(init.body as string)).toEqual({
      date: TODAY, meal: 'comida', items: lunch.items.map(({ slug, grams }) => ({ slug, grams })), requestId: state.requests!.comida!.id,
    });
    expect(state.logged?.comida).toEqual(lunch);
  });

  it('si se guardó pero se perdió la respuesta, lo ve en el diario y no lo repite', async () => {
    const [lunch, on, storage] = [await lunchOf(), server(), memory()];
    on.answer = 'lost';
    expect(await register(lunch, storage, on)).toBe('saved');
    expect(on.diary).toHaveLength(lunch.items.length);
    expect(loadDay(storage, TODAY).logged?.comida).toEqual(lunch);
  });

  it.each([['con', true], ['sin', false]])('sin señal para comprobarlo dice que no sabe; después, %s memoria en el teléfono, no se duplica', async (_, kept) => {
    const [lunch, on, storage] = [await lunchOf(), server(), kept ? memory() : null];
    on.answer = 'lost';
    const { read } = on;
    let reads = 0;
    // La primera lectura llega; la de comprobar, no.
    on.read = async () => (reads++ === 0 ? read() : null);
    expect(await register(lunch, storage, on)).toBe('unsure');
    Object.assign(on, { read, answer: 'ok' });
    // Repite la foto: la comida ya tiene algo, no se ofrece; y si aun así insiste, reconoce lo suyo.
    expect((await pendingMeals(plan, TODAY, storage, (await read())!, context)).map((m) => m.slot)).not.toContain('comida');
    expect(await register(lunch, storage, on)).toBe('saved');
    expect(on.sent).toHaveLength(1);
    expect(on.diary).toHaveLength(lunch.items.length);
  });

  it('si no quedó, reintentar conserva el id', async () => {
    const [lunch, on, storage] = [await lunchOf(), server(), memory()];
    on.answer = 'missing';
    expect(await register(lunch, storage, on)).toBe('missing');
    on.answer = 'broken';
    expect(await register(lunch, storage, on)).toBe('failed');
    expect(loadDay(storage, TODAY).logged?.comida).toBeUndefined();
    on.answer = 'ok';
    expect(await register(lunch, storage, on)).toBe('saved');
    expect(new Set(on.sent).size).toBe(1);
  });

  it('sin señal no manda nada', async () => {
    const [lunch, on] = [await lunchOf(), server()];
    on.online = false;
    expect(await register(lunch, memory(), on)).toBe('failed');
    expect(on.sent).toEqual([]);
  });

  it('si mientras tanto anotó algo en esa comida, no pone otra encima', async () => {
    const [lunch, on] = [await lunchOf(), server()];
    on.diary.push(log('comida'));
    expect(await register(lunch, memory(), on)).toBe('noted');
    expect(on.sent).toEqual([]);
  });

  it('borrada del diario, se puede anotar otra vez con otro id', async () => {
    const [lunch, on, storage] = [await lunchOf(), server(), memory()];
    expect(await register(lunch, storage, on)).toBe('saved');
    on.diary.length = 0;
    expect(await register(lunch, storage, on)).toBe('saved');
    expect(new Set(on.sent).size).toBe(2);
  });
});
