/**
 * Lista del súper: preferencias y precios que la persona anotó.
 * RLS: cada quien lo suyo.
 */
import type { DbClient } from '../db/client';
import { NutritionError } from '../nutrition/errors';
import { addDays, toLocalDate } from '../stats/calendar';
import { shopPrefsSchema, type ShopPriceInput } from '../validation/market';
import { STORE_ORDER, type Offer, type ShopPrefs, type StoreId } from './types';

type Row = Record<string, unknown>;
export type OwnPrice = Offer & { id: string };

export const DEFAULT_PREFS: ShopPrefs = {
  stores: STORE_ORDER,
  maxStops: 2,
  minSaving: 100,
  city: null,
};

/** Un precio anotado deja de contar a los 180 días. */
const PRICE_DAYS = 180;
const PRICE_LIMIT = 500;
const PRICE_COLUMNS = 'id,good,store,label,grams,loose,price,seen_on,created_at';

const toPrice = (row: Row): OwnPrice => ({
  id: String(row.id),
  good: String(row.good),
  store: row.store as StoreId,
  label: String(row.label),
  grams: Number(row.grams),
  loose: row.loose === true,
  price: Number(row.price),
  seenOn: String(row.seen_on),
  source: 'mine',
});

async function getPrefs(client: DbClient, userId: string): Promise<ShopPrefs> {
  const { data, error } = await client.from('shop_prefs').select('prefs').eq('user_id', userId);
  if (error) throw new NutritionError(500, 'server_error');
  const saved = shopPrefsSchema.safeParse(((data ?? []) as Row[])[0]?.prefs);
  return saved.success ? saved.data : DEFAULT_PREFS;
}

async function listPrices(client: DbClient, userId: string, now: Date): Promise<OwnPrice[]> {
  const { data, error } = await client
    .from('shop_prices')
    .select(PRICE_COLUMNS)
    .eq('user_id', userId)
    .gte('seen_on', addDays(toLocalDate(now), -PRICE_DAYS))
    .order('seen_on', { ascending: false })
    .limit(PRICE_LIMIT);
  if (error) throw new NutritionError(500, 'server_error');
  // Del mismo día, primero lo anotado al final.
  return ((data ?? []) as Row[])
    .sort(
      (a, b) =>
        String(b.seen_on).localeCompare(String(a.seen_on)) ||
        String(b.created_at).localeCompare(String(a.created_at)),
    )
    .map(toPrice);
}

export async function getShopping(
  client: DbClient,
  userId: string,
  now = new Date(),
): Promise<{ prefs: ShopPrefs; prices: OwnPrice[] }> {
  const [prefs, prices] = await Promise.all([
    getPrefs(client, userId),
    listPrices(client, userId, now),
  ]);
  return { prefs, prices };
}

export async function savePrefs(
  client: DbClient,
  userId: string,
  prefs: ShopPrefs,
): Promise<ShopPrefs> {
  const { error } = await client
    .from('shop_prefs')
    .upsert(
      { user_id: userId, prefs, updated_at: new Date().toISOString() },
      { onConflict: 'user_id' },
    );
  if (error) throw new NutritionError(500, 'server_error');
  return prefs;
}

/** Repetir con el mismo clientId no duplica: devuelve lo ya guardado. */
export async function addPrice(
  client: DbClient,
  userId: string,
  input: ShopPriceInput,
): Promise<OwnPrice> {
  const { error } = await client.from('shop_prices').upsert(
    {
      client_id: input.clientId,
      user_id: userId,
      store: input.store,
      good: input.good,
      label: input.label,
      grams: input.grams,
      loose: input.loose,
      price: input.price,
      seen_on: input.seenOn,
    },
    { onConflict: 'user_id,client_id', ignoreDuplicates: true },
  );
  if (error) throw new NutritionError(500, 'server_error');
  const { data, error: readError } = await client
    .from('shop_prices')
    .select(PRICE_COLUMNS)
    .eq('user_id', userId)
    .eq('client_id', input.clientId);
  const row = ((data ?? []) as Row[])[0];
  if (readError || !row) throw new NutritionError(500, 'server_error');
  return toPrice(row);
}

export async function deletePrice(client: DbClient, userId: string, id: string): Promise<void> {
  const { data, error } = await client
    .from('shop_prices')
    .delete()
    .eq('user_id', userId)
    .eq('id', id)
    .select('id');
  if (error) throw new NutritionError(500, 'server_error');
  if (((data ?? []) as Row[]).length === 0) throw new NutritionError(404, 'price_not_found');
}
