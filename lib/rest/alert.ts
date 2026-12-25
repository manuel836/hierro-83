/** El aviso de fin de descanso: lo que viaja y lo que se acepta. */
import { z } from 'zod';

/**
 * Solo los servicios de avisos conocidos: el servidor llama a esta dirección,
 * y sin la lista llamaría a donde le digan.
 */
export function isPushEndpoint(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  const host = url.hostname;
  return (
    url.protocol === 'https:' &&
    !url.username &&
    !url.password &&
    !url.port &&
    (host === 'web.push.apple.com' ||
      host === 'fcm.googleapis.com' ||
      host === 'updates.push.services.mozilla.com' ||
      host.endsWith('.push.apple.com') ||
      host.endsWith('.notify.windows.com'))
  );
}

const subscriptionSchema = z.object({
  endpoint: z.string().max(2048).refine(isPushEndpoint),
  keys: z.object({
    // 65 y 16 bytes en base64url.
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}=?$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{22}(==)?$/),
  }),
});

export const alertRequestSchema = z.object({
  id: z.uuid(),
  seconds: z.number().int().min(1).max(900),
  body: z.string().trim().min(1).max(140),
  sessionId: z.uuid(),
  subscription: subscriptionSchema,
});

export const alertCancelSchema = z.object({ id: z.uuid() });

export type AlertRequest = z.infer<typeof alertRequestSchema>;

export interface RestAlert {
  id: string;
  userId: string;
  /** Cuándo acaba el descanso, en ms. */
  endsAt: number;
  body: string;
  /** A dónde lleva al tocarlo. */
  url: string;
  subscription: AlertRequest['subscription'];
}
