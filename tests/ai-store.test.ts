/** Permiso y uso de la IA, y guardar un ticket, contra una base falsa. */
import { describe, expect, test, vi } from 'vitest';
import { AI_HELPS, AI_LIMITS, AI_NOTICE, getAiAccess, setAiAccess, takeAiUse } from '../lib/ai/store';
import type { DbClient } from '../lib/db/client';
import { addTicket, getShopping } from '../lib/market/store';
import { addDays, toLocalDate } from '../lib/stats/calendar';
import { MAX_BAND_CHARS, MAX_BANDS } from '../lib/ai/photo';
import { aiAccessSchema, aiAskSchema, aiCaseSchema, aiFoodSchema, aiTicketSchema } from '../lib/validation/ai';
import { shopTicketSchema } from '../lib/validation/market';
import { logBatchSchema } from '../lib/validation/nutrition';
import { readFileSync } from 'node:fs';
import { fakeDb } from './fake-db';

const USER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('permiso', () => {
  test('se da, se repite sin duplicar y se apaga; el de otra persona no se toca', async () => {
    const { client, tables } = fakeDb({ ai_access: [{ user_id: OTHER }], programs: [] }, USER);
    const db = client as unknown as DbClient;
    const allowed = async () => (await getAiAccess(db, USER)).allowed;
    expect(await allowed()).toBe(false);
    await setAiAccess(db, USER, true);
    await setAiAccess(db, USER, true);
    expect(await allowed()).toBe(true);
    expect(tables.ai_access).toHaveLength(2);
    await setAiAccess(db, USER, false);
    expect(await allowed()).toBe(false);
    expect(tables.ai_access).toEqual([{ user_id: OTHER }]);
  });

  test('quien aceptó cuando el aviso decía Cloudflare tiene que aceptar el de Google', async () => {
    const { client, tables } = fakeDb(
      { ai_access: [{ user_id: USER, allowed_at: '2026-12-25T18:00:00+00:00' }], programs: [] },
      USER,
    );
    const db = client as unknown as DbClient;
    expect(await getAiAccess(db, USER)).toEqual({ allowed: false, minor: false });
    await setAiAccess(db, USER, true);
    expect(await getAiAccess(db, USER)).toEqual({ allowed: true, minor: false });
    expect(tables.ai_access).toHaveLength(1);
  });

  test('quien aceptó antes de que el aviso mencionara los platillos tiene que volver a aceptar', async () => {
    const at = async (allowed_at: string) => {
      const { client } = fakeDb({ ai_access: [{ user_id: USER, allowed_at }], programs: [] }, USER);
      return (await getAiAccess(client as unknown as DbClient, USER)).allowed;
    };
    expect(await at('2026-12-31T19:06:00+00:00')).toBe(false);
    // El que mencionaba el video ya no basta: ahora pueden ir platillos, ingredientes y tiendas.
    expect(await at('2026-12-31T19:18:00+00:00')).toBe(false);
    expect(await at('2026-12-31T20:26:00+00:00')).toBe(true);
    expect(aiAccessSchema.safeParse({ allowed: true, notice: 'google-video' }).success).toBe(false);
  });

  test('si en su última rutina dijo que tiene menos de 18, no se usa aunque haya aceptado', async () => {
    const routine = (created_at: string, age?: string) => ({
      user_id: USER, created_at, config: age ? { planner: { age } } : { trainingMax: {} },
    });
    const access = async (...programs: object[]) => {
      const { client } = fakeDb(
        { ai_access: [{ user_id: USER, allowed_at: new Date().toISOString() }], programs: programs as never[] },
        USER,
      );
      return getAiAccess(client as unknown as DbClient, USER);
    };
    expect(await access(routine('2026-12-01', 'under-18'))).toEqual({ allowed: false, minor: true });
    // Un programa de fuerza no pregunta la edad: vale lo último que dijo.
    expect(await access(routine('2026-12-01', 'under-18'), routine('2026-12-20'))).toMatchObject({ minor: true });
    expect(await access(routine('2026-01-01', 'under-18'), routine('2026-12-20', '18-39'))).toEqual({ allowed: true, minor: false });
  });
});

describe('uso del día', () => {
  const db = (reply: { data?: unknown; error?: { code: string } | null }) => {
    const rpc = vi.fn(async () => ({ data: null, error: null, ...reply }));
    return { client: { rpc } as unknown as DbClient, rpc };
  };

  test('dice cuántos quedan', async () => {
    const { client, rpc } = db({ data: 4 });
    expect(await takeAiUse(client, 'case')).toBe(4);
    expect(rpc).toHaveBeenCalledWith('take_ai_use', { p_task: 'case' });
  });

  test.each([
    ['PT403', 403, 'ai_not_allowed'],
    ['PT429', 429, 'ai_limit'],
    ['PGRST202', 500, 'server_error'],
  ])('%s', async (code, status, name) => {
    await expect(takeAiUse(db({ error: { code } }).client, 'ask')).rejects.toMatchObject({ status, code: name });
  });

  test('una respuesta rara no cuenta como permiso', async () => {
    await expect(takeAiUse(db({ data: null }).client, 'ask')).rejects.toMatchObject({ status: 500 });
  });

  test('buscar precios en internet gasta del tope de las fotos de precios', () => {
    expect(AI_HELPS.prices).toBe('ticket');
  });

  test('los topes de la app son los de la base', () => {
    const sql = readFileSync(new URL('../db/migrations/0010_ai.sql', import.meta.url), 'utf8');
    for (const [task, limit] of Object.entries(AI_LIMITS)) {
      expect(sql).toMatch(new RegExp(`when '${task}' then ${limit}\\b`));
    }
  });
});

describe('guardar un ticket', () => {
  const today = toLocalDate(new Date());
  const ticket = {
    store: 'sams' as const,
    seenOn: addDays(today, -1),
    prices: [1, 2].map((n) => ({
      clientId: uuid(n),
      good: n === 1 ? 'huevo' : 'arroz',
      label: 'HUEVO BCO 60PZ',
      grams: 3000,
      loose: false,
      price: 162.4,
    })),
  };

  test('todos quedan como precio de ticket y repetirlo no duplica', async () => {
    const { client, tables } = fakeDb({ shop_prices: [], shop_prefs: [] }, USER);
    const db = client as unknown as DbClient;
    const saved = await addTicket(db, USER, ticket);
    await addTicket(db, USER, ticket);
    expect(saved.map((p) => [p.good, p.store, p.price, p.source])).toEqual([
      ['huevo', 'sams', 162.4, 'mine'],
      ['arroz', 'sams', 162.4, 'mine'],
    ]);
    expect(tables.shop_prices).toHaveLength(2);
    expect(tables.shop_prices.every((row) => row.source === 'ticket' && row.user_id === USER)).toBe(true);
    expect((await getShopping(db, USER)).prices).toHaveLength(2);
  });

  test('leer dos veces el mismo ticket no repite precios, y uno nuevo sí entra', async () => {
    const { client, tables } = fakeDb({ shop_prices: [], shop_prefs: [] }, USER);
    const db = client as unknown as DbClient;
    await addTicket(db, USER, ticket);
    const again = ticket.prices.map((price, i) => ({ ...price, clientId: uuid(50 + i) }));
    const milk = { ...again[0], clientId: uuid(60), good: 'leche', grams: 1000, price: 31.5 };
    const saved = await addTicket(db, USER, { ...ticket, prices: [...again, milk, { ...milk, clientId: uuid(61) }] });
    expect(saved.map((p) => p.good).sort()).toEqual(['arroz', 'huevo', 'leche']);
    expect(tables.shop_prices).toHaveLength(3);
    // El mismo producto con otro precio, u otro día, es otro precio.
    await addTicket(db, USER, { ...ticket, prices: [{ ...again[0], clientId: uuid(70), price: 170 }] });
    await addTicket(db, USER, { ...ticket, seenOn: addDays(today, -2), prices: [{ ...again[0], clientId: uuid(71) }] });
    expect(tables.shop_prices).toHaveLength(5);
  });

  test('rechaza producto desconocido, fecha futura, vacío y campos de más', () => {
    const ok = (patch: object) => shopTicketSchema.safeParse({ ...ticket, ...patch }).success;
    expect(ok({})).toBe(true);
    expect(ok({ seenOn: addDays(today, 2) })).toBe(false);
    expect(ok({ prices: [] })).toBe(false);
    expect(ok({ prices: [{ ...ticket.prices[0], good: 'croquetas' }] })).toBe(false);
    expect(ok({ prices: [{ ...ticket.prices[0], user_id: OTHER }] })).toBe(false);
  });
});

describe('lo que se acepta', () => {
  test('para dar permiso hay que decir qué aviso se vio; una pestaña vieja enseña otro', () => {
    const ok = (body: object) => aiAccessSchema.safeParse(body).success;
    expect(ok({ allowed: true, notice: AI_NOTICE })).toBe(true);
    expect(ok({ allowed: true })).toBe(false);
    expect(ok({ allowed: true, notice: 'cloudflare' })).toBe(false);
    expect(ok({ allowed: false })).toBe(true);
  });

  test('textos con tope y sin campos de más', () => {
    expect(aiFoodSchema.safeParse({ text: '  dos tacos ' }).data).toEqual({ text: 'dos tacos' });
    expect(aiFoodSchema.safeParse({ text: 'x'.repeat(501) }).success).toBe(false);
    expect(aiFoodSchema.safeParse({ text: 'ok', model: 'otro' }).success).toBe(false);
    expect(aiCaseSchema.safeParse({ kind: 'otra', text: 'hola' }).success).toBe(false);
    expect(aiAskSchema.safeParse({ question: 'x'.repeat(401) }).success).toBe(false);
  });

  test('fotos: solo JPEG en base64, pocas y chicas', () => {
    const photo = 'data:image/jpeg;base64,/9j/4AAQ==';
    const ok = (photos: unknown[]) => aiTicketSchema.safeParse({ photos }).success;
    expect(ok([photo])).toBe(true);
    expect(ok([])).toBe(false);
    expect(ok(Array(MAX_BANDS + 1).fill(photo))).toBe(false);
    expect(ok(['https://ejemplo.com/ticket.jpg'])).toBe(false);
    expect(ok(['data:image/svg+xml;base64,PHN2Zz4='])).toBe(false);
    expect(ok([`data:image/jpeg;base64,${'A'.repeat(MAX_BAND_CHARS)}`])).toBe(false);
    // Vercel no recibe más de 4.5 MB por petición.
    expect(MAX_BANDS * MAX_BAND_CHARS).toBeLessThan(4.4e6);
  });

  test('varios alimentos de una comida', () => {
    const batch = { logDate: '2026-12-24', meal: 'cena', requestId: uuid(9), items: [{ foodId: uuid(1), servings: 1.5 }] };
    expect(logBatchSchema.safeParse(batch).success).toBe(true);
    expect(logBatchSchema.safeParse({ ...batch, items: [] }).success).toBe(false);
    expect(logBatchSchema.safeParse({ ...batch, items: [{ foodId: uuid(1), servings: 0 }] }).success).toBe(false);
    expect(logBatchSchema.safeParse({ ...batch, items: [{ foodId: uuid(1), servings: 1, kcal: 5 }] }).success).toBe(false);
  });
});
