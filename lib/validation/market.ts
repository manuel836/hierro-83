import { z } from 'zod';
import { GOOD_BY_ID, type Good } from '../market/goods';
import { STORE_ORDER, type ShopPrefs, type StoreId } from '../market/types';
import { toLocalDate } from '../stats/calendar';

/**
 * Validación zod en el borde — lista del súper.
 * El user_id nunca viene del cliente.
 */
const store = z.enum(STORE_ORDER as [StoreId, ...StoreId[]]);

export const shopPrefsSchema = z.strictObject({
  stores: z
    .array(store)
    .min(1)
    .refine((values) => new Set(values).size === values.length),
  maxStops: z.literal([1, 2, 3]),
  minSaving: z.number().int().min(0).max(2000),
  city: z.string().regex(/^\d{4}$/).nullable(),
}) satisfies z.ZodType<ShopPrefs>;

const paidOn = z.iso
  .date()
  .refine((value) => value <= toLocalDate(new Date()), 'Fecha futura');

const paid = {
  clientId: z.uuid(),
  good: z.string().refine((value) => GOOD_BY_ID.has(value), 'Producto desconocido'),
  label: z.string().trim().max(80).default(''),
  grams: z.number().positive().max(50000),
  loose: z.boolean(),
  price: z.number().positive().max(20000).multipleOf(0.01),
};

export const shopPriceSchema = z.strictObject({ ...paid, store, seenOn: paidOn });

/** Los precios de un ticket: misma tienda y mismo día. */
export const shopTicketSchema = z.strictObject({
  store,
  seenOn: paidOn,
  prices: z.array(z.strictObject(paid)).min(1).max(80),
});

/** `?goods=huevo,arroz&city=0901` */
export const shopOffersSchema = z.object({
  goods: z
    .string()
    .transform((ids) => ids.split(',').map((id) => GOOD_BY_ID.get(id)))
    .pipe(z.array(z.custom<Good>((good) => good !== undefined)).min(1).max(6)),
  city: z.string().regex(/^\d{4}$/).optional(),
});

export const shopPriceDeleteSchema = z.strictObject({ id: z.uuid() });

export type ShopPriceInput = z.infer<typeof shopPriceSchema>;
export type ShopTicketInput = z.infer<typeof shopTicketSchema>;
