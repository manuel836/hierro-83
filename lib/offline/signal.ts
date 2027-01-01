/**
 * Con mala señal el teléfono dice que hay red y nada contesta. Quien se cansa de esperar lo anota
 * aquí y, por un rato, los demás ya no esperan lo mismo. Se recuerda al cambiar de pantalla.
 */
const KEY = 'h83-callada';
const MEMORY_MS = 30_000;
/** Si la pantalla misma tardó esto en llegar, public/sw.js ya se cansó de esperar por todos. */
const SLOW_PAGE_MS = 2_000;

/** Lo que dice el teléfono; con señal débil puede ser falso (`quiet`). */
export function isOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine;
}

let since: number | null = null;

function remembered(): number {
  let at = 0;
  try {
    const [page] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    // Con una pantalla que entrega sw.js, Safari solo dice cuándo terminó de llegar.
    const arrived = page ? Math.max(page.responseStart, page.responseEnd) : 0;
    if (arrived > SLOW_PAGE_MS) at = performance.timeOrigin + arrived;
    at = Math.max(at, Number(sessionStorage.getItem(KEY)) || 0);
  } catch {
    // Sin almacenamiento solo se recuerda en esta pantalla.
  }
  return at;
}

/** ¿La red dejó de contestar hace poco? */
export function quiet(): boolean {
  since ??= remembered();
  return Date.now() - since < MEMORY_MS;
}

function note(at: number): void {
  const before = quiet();
  since = at;
  try {
    sessionStorage.setItem(KEY, String(at));
  } catch {
    // Igual vale en esta pantalla.
  }
  // La cabecera (components/SyncBadgeLive.tsx) dice si hay conexión.
  if (before !== quiet() && typeof window !== 'undefined') {
    window.dispatchEvent(new Event('hierro83:sync-queue-changed'));
  }
}

export const noteQuiet = (): void => note(Date.now());
export const noteAnswer = (): void => {
  if (quiet()) note(0);
};

// Cambió la red: lo de antes ya no dice nada.
if (typeof window !== 'undefined') window.addEventListener('online', noteAnswer);
