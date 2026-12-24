import { describe, expect, it } from 'vitest';
import {
  addSwap,
  changeDish,
  forgetDeleted,
  gapText,
  loadDay,
  markFood,
  nextDish,
  pruneDays,
  requestFor,
  saveDay,
  type DayState,
} from '../lib/nutriplan/menu-day';
import type { MenuMeal, NutriAnswers } from '../lib/nutriplan/types';

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    get length() {
      return data.size;
    },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

const items = [{ slug: 'arroz', grams: 150 }];
const meal = { slot: 'comida', meal: 'comida', items } as unknown as MenuMeal;

describe('requestFor: id estable por contenido', () => {
  let n = 0;
  const newId = () => `id-${++n}`;

  it('repite el id al reintentar el mismo menú y da otro si cambió', () => {
    const first = requestFor({}, 'comida', 'comida', items, newId);
    const retry = requestFor(first.state, 'comida', 'comida', items, newId);
    expect(retry.id).toBe(first.id);
    const changed = requestFor(retry.state, 'comida', 'comida', [{ slug: 'arroz', grams: 160 }], newId);
    expect(changed.id).not.toBe(first.id);
  });

  it('cada comida tiene su id', () => {
    const lunch = requestFor({}, 'comida', 'comida', items, newId);
    const dinner = requestFor(lunch.state, 'cena', 'cena', items, newId);
    expect(dinner.id).not.toBe(lunch.id);
    expect(dinner.state.requests?.comida?.id).toBe(lunch.id);
  });
});

describe('forgetDeleted: lo borrado del diario se puede volver a registrar', () => {
  const state: DayState = {
    logged: { comida: meal },
    requests: { comida: { key: 'k', id: 'id-1', meal: 'comida' } },
  };

  it('olvida la marca y el id si esa comida ya no tiene registros', () => {
    const next = forgetDeleted(state, new Set());
    expect(next.logged?.comida).toBeUndefined();
    expect(next.requests?.comida).toBeUndefined();
  });

  it('las conserva si siguen en el diario', () => {
    expect(forgetDeleted(state, new Set(['comida']))).toEqual(state);
  });
});

describe('nextDish: otra opción', () => {
  it('recorre sin repetir y vuelve a empezar', () => {
    const all = ['a', 'b', 'c'];
    let current = 'a';
    let seen: string[] = [];
    const visited: string[] = [];
    for (let i = 0; i < 5; i++) {
      const next = nextDish(all.filter((d) => d !== current), seen, current)!;
      current = next.id;
      seen = next.seen;
      visited.push(current);
    }
    expect(visited).toEqual(['b', 'c', 'a', 'b', 'c']);
  });

  it('sin otras opciones no cambia', () => {
    expect(nextDish([], [], 'a')).toBeNull();
  });

  it('al cambiar de platillo se quitan los cambios de alimento de esa comida', () => {
    const state: DayState = { foods: { comida: { x: 'y' }, cena: { x: 'z' } } };
    const next = changeDish(state, 'comida', 'b', ['a', 'b']);
    expect(next.dishes?.comida).toBe('b');
    expect(next.seen?.comida).toEqual(['a', 'b']);
    expect(next.foods).toEqual({ cena: { x: 'z' } });
  });
});

describe('addSwap', () => {
  it('encadena sobre el alimento original y deshace al volver a él', () => {
    let state = addSwap({}, 'cena', 'arroz', 'papa');
    state = addSwap(state, 'cena', 'papa', 'pasta');
    expect(state.foods?.cena).toEqual({ arroz: 'pasta' });
    state = addSwap(state, 'cena', 'pasta', 'arroz');
    expect(state.foods?.cena).toEqual({});
  });
});

describe('markFood', () => {
  const answers = { excluded: [], unavailable: [], favorites: ['atun'] } as unknown as NutriAnswers;

  it('marca, quita de favoritos y se puede deshacer', () => {
    const marked = markFood(answers, 'atun', 'excluded', true);
    expect(marked.excluded).toEqual(['atun']);
    expect(marked.favorites).toEqual([]);
    const undone = markFood(markFood(marked, 'atun', 'excluded', false), 'atun', 'favorites', true);
    expect(undone.excluded).toEqual([]);
    expect(undone.favorites).toEqual(['atun']);
  });
});

describe('localStorage por fecha', () => {
  it('guarda y lee; lo dañado o sin almacenamiento da vacío', () => {
    const store = memory({ 'hierro83-menu-2026-12-23': '{mal' });
    saveDay(store, '2026-12-24', { dayType: 'rest' });
    expect(loadDay(store, '2026-12-24')).toEqual({ dayType: 'rest' });
    expect(loadDay(store, '2026-12-23')).toEqual({});
    expect(loadDay(null, '2026-12-24')).toEqual({});
    expect(() => saveDay(null, '2026-12-24', {})).not.toThrow();
  });

  it('borra los de hace más de 14 días y nada más', () => {
    const store = memory({
      'hierro83-menu-2026-12-09': '{}',
      'hierro83-menu-2026-12-10': '{}',
      'hierro83-menu-2026-11-01': '{}',
      'hierro83-menu-2026-12-30': '{}',
      'hierro83-theme': 'dark',
    });
    pruneDays(store, '2026-12-24');
    expect([...store.data.keys()].sort()).toEqual([
      'hierro83-menu-2026-12-10',
      'hierro83-menu-2026-12-30',
      'hierro83-theme',
    ]);
  });
});

describe('gapText', () => {
  const target = { kcal: 2000, proteinG: 150, carbsG: 200, fatG: 60 };

  it('dice cuánto falta', () => {
    expect(gapText({ kcal: 300, proteinG: 40 }, target, 'macros')).toContain('te faltan 40 g de proteína y 300 kcal');
    expect(gapText({ kcal: -250, proteinG: 0 }, target, 'protein')).toContain('se pasa por 250 kcal');
  });

  it('por porciones no da ninguna cifra', () => {
    expect(gapText({ kcal: 300, proteinG: 40 }, target, 'portions')).not.toMatch(/\d|kcal|proteína/);
  });
});
