import { describe, expect, test } from 'vitest';
import {
  contentText,
  loadLast,
  loadMarks,
  mergeLate,
  NO_MARKS,
  offerLine,
  periodText,
  priceChunks,
  saveLast,
  saveMarks,
  seenText,
  toggleMark,
  weekMenus,
  type LastResult,
  type WeekPlan,
} from '../lib/market/week';
import { shortDate } from '../lib/stats/calendar';
import type { Offer } from '../lib/market/types';
import type { DayStorage } from '../lib/nutriplan/menu-day';
import { buildDayMenu } from '../lib/nutriplan/menu';
import { person } from './nutriplan-profiles';

function memory(initial: Record<string, string> = {}): DayStorage & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    get length() {
      return data.size;
    },
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

const broken: DayStorage = {
  length: 1,
  key: () => {
    throw new Error('bloqueado');
  },
  getItem: () => {
    throw new Error('bloqueado');
  },
  setItem: () => {
    throw new Error('lleno');
  },
  removeItem: () => {},
};

const answers = person();
const target = { kcal: 2400, proteinG: 160, carbsG: 260, fatG: 80 };
const plan: WeekPlan = {
  answers,
  targets: { default: target, training: { ...target, kcal: 3200, carbsG: 460 }, rest: target },
};

describe('los menús de la semana', () => {
  test('son siete días seguidos, con lo guardado de cada uno', () => {
    const storage = memory({
      'hierro83-menu-2026-12-26': JSON.stringify({ dayType: 'training' }),
    });
    const menus = weekMenus(plan, '2026-12-25', storage);
    expect(menus).toHaveLength(7);
    const day = (date: string, dayTarget = target) => buildDayMenu({ answers, target: dayTarget, date });
    expect(menus[0]).toEqual(day('2026-12-25'));
    expect(menus[1]).toEqual(day('2026-12-26', plan.targets.training));
    expect(menus[6]).toEqual(day('2026-12-31'));
  });

  test('sin almacenamiento o con un tipo de día raro usa el normal', () => {
    const odd = memory({ 'hierro83-menu-2026-12-25': JSON.stringify({ dayType: 'feriado' }) });
    expect(weekMenus(plan, '2026-12-25', odd)).toEqual(weekMenus(plan, '2026-12-25', null));
  });
});

describe('lo marcado en el teléfono', () => {
  const EMPTY = { have: {}, done: {} };

  test('lo marcado el viernes sigue el sábado y sale limpio a la otra semana', () => {
    const storage = memory();
    const friday = toggleMark(toggleMark(NO_MARKS, 'have', 'arroz', '2026-12-25'), 'done', 'huevo', '2026-12-25');
    saveMarks(storage, friday);
    expect(loadMarks(storage, '2026-12-26')).toEqual({ have: { arroz: '2026-12-25' }, done: { huevo: '2026-12-25' } });
    // Si adelanta un día la compra siguiente, ya no estorba.
    expect(loadMarks(storage, '2026-12-30')).toEqual(friday);
    expect(loadMarks(storage, '2026-12-31')).toEqual(EMPTY);
    // Una marca de «mañana» viene de un reloj mal puesto.
    expect(loadMarks(storage, '2026-12-24')).toEqual(EMPTY);
  });

  test('tocar otra vez quita la marca sin mover las demás', () => {
    const marks = toggleMark(toggleMark(NO_MARKS, 'have', 'arroz', '2026-12-24'), 'have', 'huevo', '2026-12-24');
    expect(toggleMark(marks, 'have', 'arroz', '2026-12-25')).toEqual({ have: { huevo: '2026-12-24' }, done: {} });
    expect(NO_MARKS).toEqual(EMPTY);
  });

  test.each(['{', 'null', '7', '[]', '{"have":"arroz","done":{"huevo":1,"arroz":null}}'])('tolera %s', (raw) => {
    expect(loadMarks(memory({ 'hierro83-super-marcas': raw }), '2026-12-24')).toEqual(EMPTY);
  });

  test('un almacenamiento bloqueado no lanza', () => {
    expect(() => saveMarks(broken, NO_MARKS)).not.toThrow();
    expect(loadMarks(broken, '2026-12-24')).toEqual(EMPTY);
    expect(loadLast(broken)).toBeNull();
  });
});

describe('respuestas incompletas', () => {
  const at = (store: Offer['store'], price: number, source: Offer['source']): Offer => ({
    good: 'jitomate', store, label: '', grams: 1000, loose: true, price, seenOn: '2026-12-22', source,
  });

  test('lo de su ciudad reemplaza al estimado, y no al revés', () => {
    // Primero solo contestó la otra ciudad; luego la suya, pero falló Morelia.
    const first = mergeLate([], [at('walmart', 99, 'estimate'), at('mercado', 60, 'estimate')]);
    const second = mergeLate(first, [at('walmart', 20, 'local')]);
    expect(second.map((o) => [o.store, o.price])).toEqual([['walmart', 20], ['mercado', 60]]);
    // Al otro día su ciudad no contesta: el estimado no pisa su precio.
    const third = mergeLate(second, [at('walmart', 95, 'estimate'), at('mercado', 58, 'estimate')]);
    expect(third.map((o) => [o.store, o.price])).toEqual([['mercado', 58], ['walmart', 20]]);
  });

  test('sin nada nuevo queda lo de antes', () => {
    const before = [at('walmart', 20, 'local')];
    expect(mergeLate(before, [])).toEqual(before);
  });
});

describe('el último resultado', () => {
  const offer = {
    good: 'arroz',
    store: 'walmart' as const,
    label: 'bolsa',
    grams: 900,
    loose: false,
    price: 20,
    seenOn: '2026-12-22',
    source: 'local' as const,
  };
  const last: LastResult = {
    on: '2026-12-24',
    plan,
    prefs: { stores: ['walmart'], maxStops: 2, minSaving: 100, city: null },
    prices: [{ ...offer, id: 'a', source: 'mine' }],
    offers: { arroz: { on: '2026-12-24', offers: [offer] } },
  };

  test('regresa igual', () => {
    const storage = memory();
    saveLast(storage, last);
    expect(loadLast(storage)).toEqual(last);
  });

  test('lo incompleto se descarta', () => {
    const at = (value: unknown) => loadLast(memory({ 'hierro83-super-ultimo': JSON.stringify(value) }));
    expect(at({ ...last, plan: {} })).toBeNull();
    expect(at({ ...last, prefs: { stores: [] } })).toBeNull();
    expect(
      at({ ...last, prices: 'x', offers: { arroz: { on: 'hoy', offers: [null, {}] }, huevo: 3 } }),
    ).toMatchObject({ prices: [], offers: { arroz: { on: 'hoy', offers: [] } } });
  });
});

describe('textos y grupos', () => {
  test('pide de cinco en cinco', () => {
    expect(priceChunks(['a', 'b', 'c', 'd', 'e', 'f'])).toEqual([['a', 'b', 'c', 'd', 'e'], ['f']]);
    expect(priceChunks([])).toEqual([]);
  });

  test('el periodo y las fechas', () => {
    expect(periodText('2026-12-25')).toBe('Del vie 25 al jue 31 de dic');
    expect(periodText('2026-12-28')).toBe('Del lun 28 de dic al dom 3 de ene');
    expect(shortDate('2026-12-22')).toBe('22 dic');
  });

  test.each<[string, string[], string | null]>([
    ['sin precios', [], null],
    ['un día', ['2026-12-22', '2026-12-22'], 'Precios vistos el 22 dic'],
    ['varios', ['2026-12-22', '2026-12-16', '2026-12-18'], 'Precios vistos del 16 al 22 dic'],
    ['cambia el mes', ['2026-12-03', '2026-11-28'], 'Precios vistos del 28 nov al 3 dic'],
  ])('de qué días son los precios: %s', (_, days, text) => {
    const choices = days.map((seenOn) => ({
      need: { good: 'arroz', grams: 1 },
      offer: { good: 'arroz', store: 'sams' as const, label: '', grams: 900, loose: false, price: 90, seenOn, source: 'mine' as const },
      packs: 1,
      cost: 90,
    }));
    expect(seenText(choices, '2026-12-26')).toBe(text);
  });

  test('el contenido de una oferta', () => {
    expect(contentText({ good: 'arroz', grams: 900 })).toBe('900 g');
    expect(contentText({ good: 'arroz', grams: 1500 })).toBe('1.5 kg');
    expect(contentText({ good: 'huevo', grams: 600 })).toBe('12 huevos');
  });

  test.each<[string, Partial<Offer>, number, string]>([
    ['paquete de marca', { label: 'Verde Valle, bolsa 900 g' }, 2, '2 × Verde Valle, bolsa 900 g'],
    ['paquete anotado', { grams: 5000 }, 1, '1 × Paquete de 5 kg'],
    ['a granel', { good: 'limon', loose: true, label: 'agrio sin semilla' }, 1, 'A granel: agrio sin semilla'],
    ['a granel, sin repetir el nombre', { good: 'jitomate', loose: true, label: 'saladette' }, 1, 'A granel'],
    ['a granel sin más', { loose: true }, 1, 'A granel'],
    ['por pieza', { good: 'lechuga', grams: 600, label: 'romana' }, 3, 'Romana'],
    ['por manojo', { good: 'espinaca', grams: 300 }, 2, ''],
    ['docena', { good: 'huevo', grams: 600, label: 'Bachoco, paquete con 12' }, 1, '1 × Bachoco, paquete con 12'],
  ])('cómo se pide: %s', (_, over, packs, text) => {
    const offer: Offer = {
      good: 'arroz', store: 'sams', label: '', grams: 900, loose: false, price: 90, seenOn: '2026-12-20', source: 'mine', ...over,
    };
    expect(offerLine({ need: { good: offer.good, grams: 1 }, offer, packs, cost: 1 })).toBe(text);
  });
});
