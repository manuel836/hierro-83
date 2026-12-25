/**
 * El aviso con el teléfono bloqueado, del lado del teléfono: permiso, suscripción
 * y qué descanso queda programado. Nada de aquí lanza: sin aviso el entreno sigue.
 */
import type { AlertRequest } from './alert';
import { NO_SESSION } from './next';

const PREFS = 'h83-descanso-aviso';
/** El aviso programado, por si iOS cierra la app y luego hay que cancelarlo. */
const SCHEDULED = 'h83-descanso-programado';
const URL_ = '/api/rest-alert';
/** Junta varios toques seguidos a «+15 s» en una sola petición. */
const SETTLE_MS = 600;
/** El service worker puede no estar (desarrollo, registro fallido). */
const PATIENCE_MS = 8000;

export interface Prefs {
  tone: boolean;
  push: boolean;
}
export type PushSupport = 'ready' | 'needs-install' | 'unsupported' | 'blocked';
export type EnableResult = 'on' | 'off' | 'failed' | Exclude<PushSupport, 'ready'>;
export interface Rest {
  endsAt: number;
  body: string;
  sessionId: string;
}

type Registration = Pick<ServiceWorkerRegistration, 'pushManager' | 'getNotifications'>;

/** Lo que se usa del teléfono; las pruebas pasan uno falso. */
export interface Phone {
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  fetcher: typeof fetch;
  ios: boolean;
  /** Abierta desde la pantalla de inicio. */
  standalone: boolean;
  notifications: {
    readonly permission: NotificationPermission;
    requestPermission(): Promise<NotificationPermission>;
  } | null;
  /** null si no hay service worker o avisos push. */
  worker: (() => Promise<Registration>) | null;
}

function toBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const text = atob(base64url.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(text, (c) => c.charCodeAt(0));
}

function sameKey(current: ArrayBuffer | null, key: Uint8Array): boolean {
  if (!current) return false;
  const bytes = new Uint8Array(current);
  return bytes.length === key.length && bytes.every((byte, i) => byte === key[i]);
}

export class RestPush {
  private wanted: Rest | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly phone: Phone) {}

  prefs(): Prefs {
    const saved = this.read<Partial<Prefs>>(PREFS);
    return { tone: saved?.tone !== false, push: saved?.push === true };
  }

  save(change: Partial<Prefs>): void {
    this.write(PREFS, { ...this.prefs(), ...change });
  }

  support(): PushSupport {
    const { worker, notifications, ios, standalone } = this.phone;
    if (!worker || !notifications) return ios && !standalone ? 'needs-install' : 'unsupported';
    return notifications.permission === 'denied' ? 'blocked' : 'ready';
  }

  on(): boolean {
    return this.prefs().push && this.support() === 'ready' &&
      this.phone.notifications?.permission === 'granted';
  }

  async enable(): Promise<EnableResult> {
    const support = this.support();
    if (support !== 'ready') return support;
    try {
      // Lo primero, sin esperar nada antes: iOS solo pregunta dentro del toque.
      const permission = await this.phone.notifications!.requestPermission();
      if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off';
      await this.subscribe();
      this.save({ push: true });
      // El descanso que ya corre también avisa.
      if (this.wanted) this.later();
      return 'on';
    } catch {
      return 'failed';
    }
  }

  async disable(): Promise<void> {
    this.save({ push: false });
    clearTimeout(this.timer);
    this.cancel();
    try {
      const registration = await this.phone.worker?.();
      await (await registration?.pushManager.getSubscription())?.unsubscribe();
    } catch {
      // Ya quedó apagado en la app.
    }
  }

  /** Deja programado este aviso y cancela el anterior. */
  set(rest: Rest | null): Promise<void> {
    if (rest && rest.endsAt === this.wanted?.endsAt) {
      this.wanted = rest;
      return Promise.resolve();
    }
    clearTimeout(this.timer);
    this.wanted = rest;
    if (!rest) this.cancel();
    // Si ya quedó programado antes de que iOS cerrara la app, no se repite.
    else if (this.scheduled()?.endsAt !== rest.endsAt) {
      // El de un descanso nuevo sale ya: es común guardar la serie y bloquear enseguida.
      if ((this.scheduled()?.endsAt ?? 0) > Date.now()) this.later();
      else return this.schedule();
    }
    return Promise.resolve();
  }

  /** La app se va a segundo plano: lo que esperaba más toques sale de una vez. */
  flush(): void {
    if (this.timer === undefined) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    void this.schedule();
  }

  async test(): Promise<boolean> {
    try {
      const subscription = await this.current();
      if (!subscription) return false;
      const response = await this.post({
        id: crypto.randomUUID(),
        seconds: 5,
        body: 'Esta es la prueba: así te voy a avisar.',
        sessionId: this.wanted?.sessionId ?? NO_SESSION,
        subscription,
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  async clearShown(): Promise<void> {
    try {
      const registration = await this.phone.worker?.();
      const shown = await registration?.getNotifications({ tag: 'descanso' });
      shown?.forEach((notification) => notification.close());
    } catch {
      // Se queda en la pantalla; no estorba.
    }
  }

  private later(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.schedule();
    }, SETTLE_MS);
  }

  private async schedule(): Promise<void> {
    const rest = this.wanted;
    if (!rest) return;
    this.cancel();
    try {
      if (!this.on()) return;
      const subscription = await this.current();
      // Mientras tanto se pudo saltar o cambiar.
      if (!subscription || this.wanted?.endsAt !== rest.endsAt) return;
      const seconds = Math.round((rest.endsAt - Date.now()) / 1000);
      if (seconds < 1 || seconds > 900) return;
      const id = crypto.randomUUID();
      // Antes de pedirlo: así se puede cancelar aunque la respuesta no llegue.
      this.write(SCHEDULED, { id, endsAt: rest.endsAt });
      const response = await this.post({
        id,
        seconds,
        body: this.wanted.body.slice(0, 140),
        sessionId: rest.sessionId,
        subscription,
      });
      if (!response.ok && this.scheduled()?.id === id) this.forget();
    } catch {
      // Sin señal no hay aviso; el tono sigue.
    }
  }

  private cancel(): void {
    const scheduled = this.scheduled();
    if (!scheduled) return;
    this.forget();
    // Pasado minuto y medio el servidor ya no lo manda.
    if (Date.now() - scheduled.endsAt > 90_000) return;
    void this.request('DELETE', { id: scheduled.id }).catch(() => {});
  }

  private async current(): Promise<AlertRequest['subscription'] | null> {
    const registration = await this.phone.worker?.();
    const subscription = await registration?.pushManager.getSubscription();
    return (subscription?.toJSON() as AlertRequest['subscription'] | undefined) ?? null;
  }

  private async subscribe(): Promise<void> {
    const response = await this.phone.fetcher(URL_, { signal: AbortSignal.timeout(PATIENCE_MS) });
    if (!response.ok) throw new Error('sin clave');
    const key = toBytes(((await response.json()) as { key: string }).key);
    const { pushManager } = await this.phone.worker!();
    const current = await pushManager.getSubscription();
    if (current && sameKey(current.options.applicationServerKey, key)) return;
    await current?.unsubscribe();
    await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  }

  private post(body: AlertRequest): Promise<Response> {
    return this.request('POST', body);
  }

  private request(method: string, body: object): Promise<Response> {
    return this.phone.fetcher(URL_, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      // Que salga aunque se bloquee el teléfono justo después.
      keepalive: true,
    });
  }

  private scheduled(): { id: string; endsAt: number } | null {
    return this.read(SCHEDULED);
  }

  private forget(): void {
    try {
      this.phone.storage.removeItem(SCHEDULED);
    } catch {
      // Sin almacenamiento tampoco se anotó.
    }
  }

  private read<T>(key: string): T | null {
    try {
      return JSON.parse(this.phone.storage.getItem(key) ?? 'null') as T | null;
    } catch {
      return null;
    }
  }

  private write(key: string, value: object): void {
    try {
      this.phone.storage.setItem(key, JSON.stringify(value));
    } catch {
      // Lleno o bloqueado: se sigue sin recordarlo.
    }
  }
}

function thisPhone(): Phone {
  const nav = window.navigator as Navigator & { standalone?: boolean };
  const push = 'serviceWorker' in nav && 'PushManager' in window;
  return {
    storage: {
      getItem: (key) => window.localStorage.getItem(key),
      setItem: (key, value) => window.localStorage.setItem(key, value),
      removeItem: (key) => window.localStorage.removeItem(key),
    },
    fetcher: (...request) => window.fetch(...request),
    // El iPad se presenta como Mac: lo delata la pantalla táctil.
    ios: /iPhone|iPad|iPod/.test(nav.userAgent) ||
      (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1),
    standalone: nav.standalone === true ||
      window.matchMedia?.('(display-mode: standalone)').matches === true,
    notifications: 'Notification' in window ? window.Notification : null,
    worker: push
      ? () =>
          Promise.race([
            nav.serviceWorker.ready,
            new Promise<never>((_, reject) => setTimeout(() => reject(new Error('sin worker')), PATIENCE_MS)),
          ])
      : null,
  };
}

let restPush: RestPush | null = null;
/** El de este teléfono. Solo en el navegador. */
function get(): RestPush {
  restPush ??= new RestPush(thisPhone());
  return restPush;
}

export const restPrefs = () => get().prefs();
export const saveRestPrefs = (change: Partial<Prefs>) => get().save(change);
export const pushSupport = () => get().support();
export const pushOn = () => get().on();
export const enablePush = () => get().enable();
export const disablePush = () => get().disable();
export const setRestAlert = (rest: Rest | null) => get().set(rest);
export const flushRestAlert = () => get().flush();
export const testAlert = () => get().test();
export const clearShown = () => get().clearShown();
