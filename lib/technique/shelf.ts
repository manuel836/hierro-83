/**
 * Los análisis guardados, en el teléfono: la última lista y lo que falta por subir. Primero se
 * anota aquí y luego se sube: sin señal en el gimnasio no se pierde nada. Las claves empiezan
 * con `h83-` para que se borren al salir de la cuenta (lib/device.ts).
 */
import type { LoggedSet } from './log';

const LIST = 'h83-tecnica-lista';
const WAITING = 'h83-tecnica-pendientes';
/** Con una red que no contesta, se deja para después. */
const PATIENCE_MS = 15_000;

/** Ya está arriba, espera señal, o espera a que entre a su cuenta. */
export type ShelfState = 'saved' | 'waiting' | 'signed-out';
/** Lo que falta hacer arriba; uno por análisis. */
type Errand = { save: LoggedSet } | { remove: string };

const idOf = (errand: Errand) => ('save' in errand ? errand.save.clientId : errand.remove);
/** Con el cambio aplicado: lo más nuevo, al principio. */
function apply(sets: LoggedSet[], errand: Errand): LoggedSet[] {
  const others = sets.filter(({ clientId }) => clientId !== idOf(errand));
  return 'save' in errand ? [errand.save, ...others] : others;
}

export class Shelf {
  /** Lo mismo que en el almacenamiento, por si está lleno o bloqueado. */
  private readonly memory = new Map<string, string>();
  private readonly listeners = new Set<() => void>();
  private turn: Promise<unknown> = Promise.resolve();
  private seen = '';
  private sets: LoggedSet[] = [];

  constructor(
    private readonly storage: Pick<Storage, 'getItem' | 'setItem'>,
    private readonly fetcher: typeof fetch,
  ) {}

  /** De nuevo a viejo, con lo que espera incluido. El mismo objeto mientras nada cambie. */
  readonly list = (): LoggedSet[] => {
    const now = `${this.raw(LIST)}\n${this.raw(WAITING)}`;
    if (now !== this.seen) {
      this.seen = now;
      this.sets = this.read<Errand>(WAITING)
        .reduce(apply, this.read<LoggedSet>(LIST))
        .sort((a, b) => b.day.localeCompare(a.day));
    }
    return this.sets;
  };

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  waiting(): number {
    return this.read(WAITING).length;
  }

  save(set: LoggedSet): Promise<ShelfState> {
    return this.add({ save: set });
  }

  remove(clientId: string): Promise<ShelfState> {
    return this.add({ remove: clientId });
  }

  /** Sube lo que espera. */
  push(): Promise<ShelfState> {
    return this.inTurn(() => this.flush());
  }

  /** Sube lo que espera y trae la lista de su cuenta. */
  refresh(): Promise<ShelfState> {
    return this.inTurn(async () => {
      const state = await this.flush();
      if (state !== 'saved') return state;
      const response = await this.request('/api/technique').catch(() => null);
      if (response?.status === 401) return 'signed-out';
      const body = response?.ok ? await response.json().catch(() => null) : null;
      const sets = (body as { sets?: LoggedSet[] } | null)?.sets;
      if (!Array.isArray(sets)) return 'waiting';
      this.write(LIST, sets);
      return 'saved';
    });
  }

  /** De a uno: nada se sube dos veces, y una lista pedida antes no pisa lo guardado después. */
  private inTurn(work: () => Promise<ShelfState>): Promise<ShelfState> {
    const next = this.turn.then(work);
    this.turn = next.catch(() => {});
    return next;
  }

  private request(url: string, init: RequestInit = {}): Promise<Response> {
    return this.fetcher(url, { ...init, signal: AbortSignal.timeout(PATIENCE_MS) });
  }

  private add(errand: Errand): Promise<ShelfState> {
    const others = this.read<Errand>(WAITING).filter((one) => idOf(one) !== idOf(errand));
    this.write(WAITING, [...others, errand]);
    return this.push();
  }

  private async flush(): Promise<ShelfState> {
    for (;;) {
      const [errand] = this.read<Errand>(WAITING);
      if (!errand) return 'saved';
      const response = await this.send(errand).catch(() => null);
      if (response?.status === 401) return 'signed-out';
      // Si ya no estaba, quedó como se quería. Si lo rechaza, insistir taparía a los demás.
      const refused = response?.status === 400;
      if (!response || !(response.ok || response.status === 404 || refused)) return 'waiting';
      if (refused) console.error('El servidor rechazó un análisis guardado', errand);
      else this.write(LIST, apply(this.read<LoggedSet>(LIST), errand));
      // Si mientras tanto se corrigió, lo nuevo sigue esperando su turno.
      const sent = JSON.stringify(errand);
      this.write(WAITING, this.read<Errand>(WAITING).filter((one) => JSON.stringify(one) !== sent));
    }
  }

  private send(errand: Errand): Promise<Response> {
    if ('remove' in errand) return this.request(`/api/technique/${errand.remove}`, { method: 'DELETE' });
    return this.request('/api/technique', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(errand.save),
    });
  }

  private raw(key: string): string {
    if (this.memory.has(key)) return this.memory.get(key)!;
    try {
      return this.storage.getItem(key) ?? '';
    } catch {
      return '';
    }
  }

  private read<T>(key: string): T[] {
    try {
      const value: unknown = JSON.parse(this.raw(key) || '[]');
      return Array.isArray(value) ? (value as T[]) : [];
    } catch {
      return [];
    }
  }

  private write(key: string, value: unknown[]): void {
    const text = JSON.stringify(value);
    try {
      this.storage.setItem(key, text);
      this.memory.delete(key);
    } catch {
      this.memory.set(key, text);
    }
    this.listeners.forEach((listener) => listener());
  }
}

let shelf: Shelf | null = null;
/** La de este teléfono, una para todas las pantallas. Solo en el navegador. */
export function getShelf(): Shelf {
  shelf ??= new Shelf(
    {
      getItem: (key) => window.localStorage.getItem(key),
      setItem: (key, value) => window.localStorage.setItem(key, value),
    },
    (...request) => window.fetch(...request),
  );
  return shelf;
}
