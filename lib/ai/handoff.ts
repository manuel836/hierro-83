/**
 * Lo que una pantalla le pasa a otra al cambiar de página: una foto no cabe en la dirección, y lo que
 * alguien comió no debe quedar en el historial. Vive en memoria: si la página se recarga, se pierde.
 */
export interface Handed {
  /** `comida`: el diario, en /nutricion. `precios`: la lista del súper. */
  to: 'comida' | 'precios';
  photo?: File;
  text?: string;
}

let waiting: Handed | null = null;

export function hand(item: Handed): void {
  waiting = item;
}

/** Lo entrega una sola vez, y solo a quien va dirigido. */
export function takeHanded(to: Handed['to']): Handed | null {
  if (waiting?.to !== to) return null;
  const item = waiting;
  waiting = null;
  return item;
}
