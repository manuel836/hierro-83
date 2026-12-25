/**
 * Manda el aviso de fin de descanso. Solo en el servidor. No se guarda nada en la
 * base: la suscripción viaja con el aviso y lo cancelado dura unos minutos en caché.
 */
import { createECDH, hkdfSync } from 'node:crypto';
import { getCache } from '@vercel/functions';
import { send } from '@vercel/queue';
import { sendNotification, WebPushError } from 'web-push';
import type { RestAlert } from './alert';

const TOPIC = 'descansos';
/** Más de los 15 min que puede durar un descanso programado. */
const CANCELLED_S = 20 * 60;
/** Un aviso muy tarde estorba más de lo que ayuda. */
const LATE_MS = 90_000;
/** Con estas respuestas, insistir no cambia nada. */
const HOPELESS = [400, 403, 404, 410, 413];
/** El orden de la curva P-256: una clave privada va de 1 a n − 1. */
const ORDER = Buffer.from('ffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551', 'hex');

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

/**
 * La clave que firma sale de un secreto que ya existe: no hay variable nueva y
 * es la misma en cada arranque. null = el aviso no está activado.
 */
export function vapidKeys(secret = process.env.AWS_SECRET_ACCESS_KEY): VapidKeys | null {
  if (!secret) return null;
  for (let i = 0; ; i++) {
    const info = i === 0 ? 'aviso-descanso-v1' : `aviso-descanso-v1:${i}`;
    const key = Buffer.from(hkdfSync('sha256', secret, 'hierro83', info, 32));
    if (key.every((byte) => byte === 0) || Buffer.compare(key, ORDER) >= 0) continue;
    const curve = createECDH('prime256v1');
    curve.setPrivateKey(key);
    return {
      publicKey: curve.getPublicKey().toString('base64url'),
      privateKey: key.toString('base64url'),
    };
  }
}

function subject(): string {
  const url = process.env.NEXT_PUBLIC_APP_URL;
  return url?.startsWith('https://') ? url : 'https://hierro-83.vercel.app';
}

const cancelled = () => getCache({ namespace: 'descansos' });
/** Con la persona en la clave: nadie cancela lo de otro. */
const cacheKey = (userId: string, id: string) => `${userId}:${id}`;

export async function scheduleAlert(alert: RestAlert, seconds: number): Promise<void> {
  if (process.env.VERCEL) {
    await send(TOPIC, alert, {
      // Si el teléfono repite porque no le llegó la respuesta, sale uno solo.
      idempotencyKey: alert.id,
      delaySeconds: seconds,
      retentionSeconds: Math.max(60, seconds + 120),
    });
    return;
  }
  // Fuera de Vercel no hay cola: basta un temporizador para probar y desarrollar.
  setTimeout(() => void deliver(alert).catch(() => {}), seconds * 1000);
}

export async function cancelAlert(userId: string, id: string): Promise<void> {
  await cancelled().set(cacheKey(userId, id), true, { ttl: CANCELLED_S });
}

export async function deliver(alert: RestAlert): Promise<void> {
  if (Date.now() - alert.endsAt > LATE_MS) return;
  if (await cancelled().get(cacheKey(alert.userId, alert.id))) return;
  const keys = vapidKeys();
  if (!keys) return;
  // JSON declarativo: iOS 18.4 o más lo muestra aunque falle el service worker.
  const message = {
    web_push: 8030,
    notification: {
      title: 'Descanso terminado',
      body: alert.body,
      navigate: alert.url,
      lang: 'es-MX',
      tag: 'descanso',
    },
  };
  try {
    await sendNotification(alert.subscription, JSON.stringify(message), {
      vapidDetails: { subject: subject(), ...keys },
      TTL: 60,
      urgency: 'high',
      topic: 'descanso',
      timeout: 10_000,
    });
  } catch (error) {
    // Solo el código: el error original trae la dirección del teléfono.
    const code = error instanceof WebPushError ? error.statusCode : 0;
    console.error('[descanso] no salió el aviso', code);
    if (!HOPELESS.includes(code)) throw new Error(`push_failed_${code}`);
  }
}
