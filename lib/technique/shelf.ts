/**
 * Los análisis guardados, en el teléfono: la última lista y lo que falta por subir. Primero se
 * anota aquí y luego se sube: sin señal en el gimnasio no se pierde nada. Las claves empiezan
 * con `h83-` para que se borren al salir de la cuenta (lib/device.ts).
 */
import { PhoneBox, type PhoneStorage } from '../offline/box';
import type { LoggedSet } from './log';

const LIST = 'h83-tecnica-lista';
const WAITING = 'h83-tecnica-pendientes';
/**
 * Ya está arriba; espera señal; espera a que entre a su cuenta; espera, pero no cupo en el
 * teléfono y se perdería al cerrar; o el servidor no lo aceptó.
 */
export type ShelfState = 'saved' | 'waiting' | 'signed-out' | 'unsafe' | 'refused';
/** Lo que falta hacer arriba; uno por análisis. */
type Errand = { save: LoggedSet } | { remove: string };

const idOf = (errand: Errand) => ('save' in errand ? errand.save.clientId : errand.remove);
/** Con el cambio aplicado: lo más nuevo, al principio. */
function apply(sets: LoggedSet[], errand: Errand): LoggedSet[] {
  const others = sets.filter(({ clientId }) => clientId !== idOf(errand));
  return 'save' in errand ? [errand.save, ...others] : others;
}

export class Shelf extends PhoneBox {
  private seen = '';
  private sets: LoggedSet[] = [];

  constructor(storage: PhoneStorage, fetcher: typeof fetch) {
    super(storage, fetcher, WAITING);
  }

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
    return this.inTurn(() => this.flush(), () => this.later());
  }

  /** Sube lo que espera y trae la lista de su cuenta. */
  refresh(): Promise<ShelfState> {
    return this.inTurn(async () => {
      const state = await this.flush();
      if (state !== 'saved' && state !== 'refused') return state;
      const owner = this.owner();
      const response = await this.request('/api/technique').catch(() => null);
      if (response?.status === 401) return 'signed-out';
      const body = response?.ok ? await response.json().catch(() => null) : null;
      const sets = (body as { sets?: LoggedSet[] } | null)?.sets;
      if (this.owner() !== owner) return 'signed-out';
      if (!Array.isArray(sets)) return 'waiting';
      this.write(LIST, sets);
      return 'saved';
    }, () => this.later());
  }

  private add(errand: Errand): Promise<ShelfState> {
    const others = this.read<Errand>(WAITING).filter((one) => idOf(one) !== idOf(errand));
    this.write(WAITING, [...others, errand]);
    return this.push();
  }

  private async flush(): Promise<ShelfState> {
    let state: ShelfState = 'saved';
    for (;;) {
      const [errand] = this.read<Errand>(WAITING);
      if (!errand) return state;
      const owner = this.owner();
      const response = await this.send(errand).catch(() => null);
      if (response?.status === 401 || this.owner() !== owner) return 'signed-out';
      // Si ya no estaba, quedó como se quería. Si lo rechaza, insistir taparía a los demás.
      const refused = response?.status === 400;
      if (!response || !(response.ok || response.status === 404 || refused)) {
        return this.later();
      }
      if (refused) state = 'refused';
      else this.write(LIST, apply(this.read<LoggedSet>(LIST), errand));
      // Si mientras tanto se corrigió, lo nuevo sigue esperando su turno.
      const sent = JSON.stringify(errand);
      this.write(WAITING, this.read<Errand>(WAITING).filter((one) => JSON.stringify(one) !== sent));
    }
  }

  private later(): ShelfState {
    return this.onlyInMemory(WAITING) ? 'unsafe' : 'waiting';
  }

  private send(errand: Errand): Promise<Response> {
    if ('remove' in errand) return this.request(`/api/technique/${errand.remove}`, { method: 'DELETE' });
    return this.request('/api/technique', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(errand.save),
    });
  }

  private read<T>(key: string): T[] {
    try {
      const value: unknown = JSON.parse(this.raw(key) || '[]');
      return Array.isArray(value) ? (value as T[]) : [];
    } catch {
      return [];
    }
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
