import { handleCallback } from '@vercel/queue';
import type { RestAlert } from '../../../../lib/rest/alert';
import { deliver } from '../../../../lib/rest/send';

/**
 * La cola llama aquí a la hora del aviso. Es privada por `experimentalTriggers`
 * de vercel.json. Tres intentos: más tarde ya no sirve.
 */
export const POST = handleCallback<RestAlert>(deliver, {
  retry: (_error, { deliveryCount }) =>
    deliveryCount < 3 ? { afterSeconds: 5 } : { acknowledge: true },
});
