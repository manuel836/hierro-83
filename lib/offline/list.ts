/**
 * Una lista guardada en el teléfono: la última que se trajo y lo que falta por subir. Primero se
 * anota aquí y luego se sube: sin señal en el gimnasio no se pierde nada. Las claves empiezan
 * con `h83-` para que se borren al salir de la cuenta (lib/device.ts).
 */
import { PhoneBox, type PhoneStorage } from './box';

/**
 * Ya está arriba; espera señal; espera a que entre a su cuenta; espera, pero no cupo en el
 * teléfono y se perdería al cerrar; o el servidor no lo aceptó.
 */
export type ShelfState = 'saved' | 'waiting' | 'signed-out' | 'unsafe' | 'refused';
/** Lo que falta hacer arriba; uno por elemento. */
type Errand<T> = { save: T } | { remove: string };

export interface ListShape<T> {
  /** Claves en el teléfono. */
  list: string;
  waiting: string;
  /** `GET` trae la lista en `field`; `POST` guarda uno y `DELETE url/id` lo quita. */
  url: string;
  field: string;
  idOf: (item: T) => string;
  order: (a: T, b: T) => number;
}

export class SyncedList<T> extends PhoneBox {
  private seen = '';
  private items: T[] = [];

  constructor(
    storage: PhoneStorage,
    fetcher: typeof fetch,
    private readonly shape: ListShape<T>,
  ) {
    super(storage, fetcher, shape.waiting);
  }

  /** En su orden, con lo que espera incluido. El mismo objeto mientras nada cambie. */
  readonly list = (): T[] => {
    const now = `${this.raw(this.shape.list)}\n${this.raw(this.shape.waiting)}`;
    if (now !== this.seen) {
      this.seen = now;
      this.items = this.read<Errand<T>>(this.shape.waiting)
        .reduce((items, errand) => this.apply(items, errand), this.read<T>(this.shape.list))
        .sort(this.shape.order);
    }
    return this.items;
  };

  waiting(): number {
    return this.read(this.shape.waiting).length;
  }

  save(item: T): Promise<ShelfState> {
    return this.add({ save: item });
  }

  remove(id: string): Promise<ShelfState> {
    return this.add({ remove: id });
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
      const response = await this.request(this.shape.url).catch(() => null);
      if (response?.status === 401) return 'signed-out';
      const body = response?.ok ? await response.json().catch(() => null) : null;
      const items = (body as Record<string, unknown> | null)?.[this.shape.field];
      if (this.owner() !== owner) return 'signed-out';
      if (!Array.isArray(items)) return 'waiting';
      this.write(this.shape.list, items);
      // Lo que se rechazó ya no está en la lista: hay que decirlo.
      return state;
    }, () => this.later());
  }

  private idOfErrand(errand: Errand<T>): string {
    return 'save' in errand ? this.shape.idOf(errand.save) : errand.remove;
  }

  /** Con el cambio aplicado: lo más nuevo, al principio. */
  private apply(items: T[], errand: Errand<T>): T[] {
    const others = items.filter((item) => this.shape.idOf(item) !== this.idOfErrand(errand));
    return 'save' in errand ? [errand.save, ...others] : others;
  }

  private add(errand: Errand<T>): Promise<ShelfState> {
    const others = this.read<Errand<T>>(this.shape.waiting).filter(
      (one) => this.idOfErrand(one) !== this.idOfErrand(errand),
    );
    this.write(this.shape.waiting, [...others, errand]);
    return this.push();
  }

  private async flush(): Promise<ShelfState> {
    const { list, waiting } = this.shape;
    let state: ShelfState = 'saved';
    for (;;) {
      const [errand] = this.read<Errand<T>>(waiting);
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
      else this.write(list, this.apply(this.read<T>(list), errand));
      // Si mientras tanto se corrigió, lo nuevo sigue esperando su turno.
      const sent = JSON.stringify(errand);
      this.write(waiting, this.read<Errand<T>>(waiting).filter((one) => JSON.stringify(one) !== sent));
    }
  }

  private later(): ShelfState {
    return this.onlyInMemory(this.shape.waiting) ? 'unsafe' : 'waiting';
  }

  private send(errand: Errand<T>): Promise<Response> {
    if ('remove' in errand) return this.request(`${this.shape.url}/${errand.remove}`, { method: 'DELETE' });
    return this.request(this.shape.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(errand.save),
    });
  }

  private read<V>(key: string): V[] {
    try {
      const value: unknown = JSON.parse(this.raw(key) || '[]');
      return Array.isArray(value) ? (value as V[]) : [];
    } catch {
      return [];
    }
  }
}
