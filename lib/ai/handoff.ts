/**
 * Lo que una pantalla le pasa a otra al cambiar de página: una foto no cabe en la dirección, y lo que
 * alguien comió no debe quedar en el historial. Vive en memoria: si la página se recarga, se pierde, y si
 * nadie la recoge enseguida también, para que no le aparezca a otra persona en el mismo teléfono.
 */
export interface Handed {
  /** `comida`: el diario, en /nutricion. `precios`: la lista del súper. */
  to: 'comida' | 'precios';
  photo?: File;
  text?: string;
}

const KEEP_MS = 30_000;

let waiting: Handed | null = null;
let since = 0;

export function hand(item: Handed): void {
  waiting = item;
  since = Date.now();
}

/** Lo entrega una sola vez, y solo a quien va dirigido. */
export function takeHanded(to: Handed['to']): Handed | null {
  if (waiting?.to !== to) return null;
  const item = Date.now() - since < KEEP_MS ? waiting : null;
  waiting = null;
  return item;
}
