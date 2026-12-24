/** Lista del súper: contratos entre las cuentas, los precios y la pantalla. */

export type StoreId = 'walmart' | 'aurrera' | 'soriana' | 'chedraui' | 'sams' | 'mercado';

export const STORES: Record<StoreId, string> = {
  walmart: 'Walmart',
  aurrera: 'Bodega Aurrerá',
  soriana: 'Soriana',
  chedraui: 'Chedraui',
  sams: "Sam's Club",
  mercado: 'Mercado',
};
export const STORE_ORDER = Object.keys(STORES) as StoreId[];

/** Un producto con su precio en una cadena. */
export interface Offer {
  /** `Good.id`. */
  good: string;
  store: StoreId;
  /** «Verde Valle, bolsa 900 g». */
  label: string;
  /** Contenido en gramos; 1000 si es a granel. */
  grams: number;
  /** A granel se compra la cantidad exacta; si no, paquetes enteros. */
  loose: boolean;
  /** Pesos por ese contenido. */
  price: number;
  /** AAAA-MM-DD en que se vio. */
  seenOn: string;
  /** `estimate`: misma cadena en otra ciudad; `local`: en la suya; `mine`: lo anotó. */
  source: 'estimate' | 'local' | 'mine';
}

/** Lo que falta comprar de un producto, ya en gramos de compra. */
export interface Need {
  good: string;
  grams: number;
}

export interface ShopPrefs {
  /** Tiendas a las que puede ir. */
  stores: StoreId[];
  maxStops: 1 | 2 | 3;
  /** Pesos que debe ahorrar para que valga una parada más. */
  minSaving: number;
  /** Clave de ciudad de PROFECO; null si no está en su lista: se estima. */
  city: string | null;
}

/** Lo que se lleva de un producto en una tienda. */
export interface Choice {
  need: Need;
  offer: Offer;
  /** Paquetes, o 1 si es a granel. */
  packs: number;
  /** Lo que se paga en caja. */
  cost: number;
}

/** Una forma de hacer la compra. */
export interface Basket {
  stores: StoreId[];
  choices: Choice[];
  /** Lo que no tiene precio en esas tiendas. */
  missing: Need[];
  total: number;
  /** Parte del total que es estimada, de 0 a 1. */
  estimated: number;
}

export interface ShoppingPlan {
  /** Una sola parada, de la mejor a la peor. */
  single: Basket[];
  /** La que se recomienda: una parada, o más si el ahorro lo vale. */
  best: Basket;
  /** Lo que ahorra `best` frente a la mejor de una parada. */
  saving: number;
}
