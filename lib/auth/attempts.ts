/**
 * Freno para pedir y probar códigos sin sesión. La cuenta vive en la memoria de cada servidor de
 * Vercel: con varios a la vez deja pasar algo más, pero corta a quien insiste miles de veces.
 * Cada código además tiene sus propios intentos, que cuenta Neon.
 */
const WINDOW_MS = 10 * 60_000;
/** Con muchas llaves distintas se borran las viejas: la memoria no crece sin fin. */
const MAX_KEYS = 5000;

export class Attempts {
  private readonly seen = new Map<string, { count: number; until: number }>();

  constructor(private readonly limit: number) {}

  /** Cuenta un intento; `false` si ya pasó del tope. */
  take(key: string, now = Date.now()): boolean {
    const entry = this.seen.get(key);
    if (entry && entry.until > now) {
      entry.count += 1;
      return entry.count <= this.limit;
    }
    this.seen.delete(key);
    if (this.seen.size >= MAX_KEYS) this.sweep(now);
    this.seen.set(key, { count: 1, until: now + WINDOW_MS });
    return true;
  }

  private sweep(now: number) {
    for (const [key, { until }] of this.seen) if (until <= now) this.seen.delete(key);
    // Si todas siguen vigentes, salen las más antiguas.
    for (const key of this.seen.keys()) {
      if (this.seen.size < MAX_KEYS) break;
      this.seen.delete(key);
    }
  }
}

/** Una casa o un gimnasio comparten conexión: el tope por conexión es más alto que por correo. */
const byConnection = new Attempts(30);
/** Por correo y conexión: quien insiste con el correo de otro se bloquea a sí mismo, no a esa persona. */
const limits = {
  send: { here: new Attempts(5), anywhere: new Attempts(40) },
  verify: { here: new Attempts(15), anywhere: new Attempts(120) },
};

export function mayTry(request: Request, what: 'send' | 'verify', email: string): boolean {
  const mail = email.trim().toLowerCase();
  // Vercel siempre pone aquí la dirección real, mande lo que mande la persona. En local no existe.
  const address = request.headers.get('x-real-ip');
  // En orden: lo que ya se rechazó aquí no le cuenta al correo ni ocupa memoria.
  if (address && !byConnection.take(address)) return false;
  return limits[what].here.take(`${address ?? ''} ${mail}`) && limits[what].anywhere.take(mail);
}
