/**
 * Topes por cuenta y día en lo que cuesta dinero, cupo o tiempo. Quien cuenta
 * es la base (take_request, migración 0014), con estos mismos números. Nada
 * del entreno, la comida ni el peso se topa.
 */
export const REQUEST_LIMITS = {
  export: 20,
  import: 20,
  backup: 6,
  restore: 60,
  barcode: 150,
  upload: 60,
} as const;

export type RequestKind = keyof typeof REQUEST_LIMITS;

/** `renewsAt` es la hora local en que empieza el día UTC, con su punto final. */
export const limitText = (renewsAt: string): string =>
  `Ya lo hiciste muchas veces hoy. Se renueva a las ${renewsAt}`;
