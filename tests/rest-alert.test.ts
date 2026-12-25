/** El aviso de fin de descanso en el servidor: a quién se manda, qué se manda y cuándo ya no. */
import { createDecipheriv, createECDH, hkdfSync, randomBytes, randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { sendNotification, WebPushError } from 'web-push';
import { alertRequestSchema, isPushEndpoint, type RestAlert } from '../lib/rest/alert';
import { NO_SESSION } from '../lib/rest/next';
import { send } from '@vercel/queue';
import { cancelAlert, deliver, scheduleAlert, vapidKeys } from '../lib/rest/send';
import { DELETE, GET, POST } from '../app/api/rest-alert/route';

vi.mock('web-push', async (original) => ({
  ...(await original<typeof import('web-push')>()),
  sendNotification: vi.fn(),
}));
vi.mock('@vercel/queue', () => ({ send: vi.fn(), handleCallback: () => undefined }));
let user: { id: string } | null;
vi.mock('../lib/db/server', () => ({
  getServerClient: () => ({ auth: { getUser: async () => ({ data: { user } }) } }),
}));

const phone = createECDH('prime256v1');
phone.generateKeys();
const secret = randomBytes(16);
const subscription = {
  endpoint: 'https://web.push.apple.com/abc',
  keys: { p256dh: phone.getPublicKey().toString('base64url'), auth: secret.toString('base64url') },
};
const alert = (over: Partial<RestAlert> = {}): RestAlert => ({
  id: randomUUID(),
  userId: 'ana',
  endsAt: Date.now(),
  body: 'Sigue: Sentadilla, 140 kg × 5',
  url: 'https://app.test/entreno/sesion#1',
  subscription,
  ...over,
});
const sent = vi.mocked(sendNotification);
const failure = (code: number) => new WebPushError('no', code, {}, '', subscription.endpoint);

beforeEach(() => {
  user = { id: 'ana' };
  sent.mockReset();
  vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'secreto-de-prueba');
  vi.stubEnv('VERCEL', '');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

test('en Vercel queda en la cola a su hora, y repetirlo no lo duplica', async () => {
  vi.stubEnv('VERCEL', '1');
  const one = alert();
  await scheduleAlert(one, 90);
  expect(send).toHaveBeenCalledWith('descansos', one, {
    idempotencyKey: one.id,
    delaySeconds: 90,
    retentionSeconds: 210,
  });
});

describe('lo que se acepta', () => {
  const body = { id: randomUUID(), seconds: 90, body: 'Sigue', sessionId: randomUUID(), subscription };

  test('los servicios de avisos conocidos', () => {
    for (const host of [
      'web.push.apple.com',
      'api.push.apple.com',
      'fcm.googleapis.com',
      'updates.push.services.mozilla.com',
      'wns2.notify.windows.com',
    ]) {
      expect(isPushEndpoint(`https://${host}/x`)).toBe(true);
    }
    expect(alertRequestSchema.safeParse(body).success).toBe(true);
  });

  test('ni otra dirección, ni http, ni puerto raro, ni usuario', () => {
    for (const endpoint of [
      'https://ejemplo.com/x',
      'https://fcm.googleapis.com.ejemplo.com/x',
      'https://malpush.apple.com/x',
      'https://otro.googleapis.com/x',
      'http://web.push.apple.com/x',
      'https://web.push.apple.com:8443/x',
      'https://yo@web.push.apple.com/x',
      'no es una dirección',
    ]) {
      expect(isPushEndpoint(endpoint), endpoint).toBe(false);
    }
  });

  test('ni descansos de más de 15 minutos o textos de más de 140', () => {
    for (const over of [{ seconds: 0 }, { seconds: 901 }, { body: '' }, { body: 'a'.repeat(141) }]) {
      expect(alertRequestSchema.safeParse({ ...body, ...over }).success).toBe(false);
    }
  });
});

describe('la clave que firma', () => {
  test('sale igual del mismo secreto y es una clave P-256', () => {
    const keys = vapidKeys('uno')!;
    expect(vapidKeys('uno')).toEqual(keys);
    expect(vapidKeys('dos')).not.toEqual(keys);
    const curve = createECDH('prime256v1');
    curve.setPrivateKey(Buffer.from(keys.privateKey, 'base64url'));
    expect(curve.getPublicKey().toString('base64url')).toBe(keys.publicKey);
  });

  test('sin secreto no hay aviso', () => {
    expect(vapidKeys('')).toBeNull();
  });
});

describe('entregar', () => {
  test('el teléfono puede descifrar lo que arma web-push', async () => {
    await deliver(alert());
    const [to, payload, options] = sent.mock.calls[0];
    const { generateRequestDetails } = await vi.importActual<typeof import('web-push')>('web-push');
    const request = generateRequestDetails(to, payload as string, options);
    expect(request.headers).toMatchObject({ TTL: 60, Urgency: 'high', Topic: 'descanso' });

    // RFC 8291: sal, tamaño de registro, clave de quien manda y el texto cifrado.
    const data = request.body as Buffer;
    const salt = data.subarray(0, 16);
    const sender = data.subarray(21, 21 + data[20]);
    const cipher = data.subarray(21 + data[20]);
    const info = Buffer.concat([Buffer.from('WebPush: info\0'), phone.getPublicKey(), sender]);
    const ikm = Buffer.from(hkdfSync('sha256', phone.computeSecret(sender), secret, info, 32));
    const derive = (label: string, length: number) =>
      Buffer.from(hkdfSync('sha256', ikm, salt, `Content-Encoding: ${label}\0`, length));
    const decipher = createDecipheriv('aes-128-gcm', derive('aes128gcm', 16), derive('nonce', 12));
    decipher.setAuthTag(cipher.subarray(-16));
    const plain = Buffer.concat([decipher.update(cipher.subarray(0, -16)), decipher.final()]);
    const end = plain.lastIndexOf(2);

    expect(JSON.parse(plain.subarray(0, end).toString())).toEqual({
      web_push: 8030,
      notification: {
        title: 'Descanso terminado',
        body: 'Sigue: Sentadilla, 140 kg × 5',
        navigate: 'https://app.test/entreno/sesion#1',
        lang: 'es-MX',
        tag: 'descanso',
      },
    });
  });

  test('lo cancelado no se manda, y lo de una persona no afecta a otra', async () => {
    const one = alert();
    await cancelAlert('beto', one.id);
    await deliver(one);
    expect(sent).toHaveBeenCalledTimes(1);
    await cancelAlert('ana', one.id);
    await deliver(one);
    expect(sent).toHaveBeenCalledTimes(1);
  });

  test('si ya pasaron más de 90 s, no se manda', async () => {
    await deliver(alert({ endsAt: Date.now() - 91_000 }));
    expect(sent).not.toHaveBeenCalled();
  });

  test('un 410 no se reintenta y solo se anota el código', async () => {
    sent.mockRejectedValue(failure(410));
    await expect(deliver(alert())).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalledWith('[descanso] no salió el aviso', 410);
  });

  test('un 500 se lanza para que la cola reintente, sin la dirección', async () => {
    sent.mockRejectedValue(failure(500));
    await expect(deliver(alert())).rejects.toThrow(/^push_failed_500$/);
  });
});

describe('/api/rest-alert', () => {
  const request = (method: string, body?: object) =>
    new Request('https://app.test/api/rest-alert', { method, body: body && JSON.stringify(body) });
  const ask = (sessionId = randomUUID(), id = randomUUID()) =>
    POST(request('POST', { id, seconds: 90, body: 'Sigue', sessionId, subscription }));

  test('pide sesión en las tres', async () => {
    user = null;
    expect((await GET()).status).toBe(401);
    expect((await ask()).status).toBe(401);
    expect((await DELETE(request('DELETE', { id: randomUUID() }))).status).toBe(401);
  });

  test('sin el secreto contesta que no está activado', async () => {
    vi.stubEnv('AWS_SECRET_ACCESS_KEY', '');
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'not_configured' });
    expect((await ask()).status).toBe(503);
  });

  test('programa, y a la hora manda al entreno', async () => {
    vi.useFakeTimers();
    expect((await ask('6f1a1c3e-8f0d-4c55-9a44-0d9b7a3f1e21')).status).toBe(202);
    await vi.advanceTimersByTimeAsync(90_000);
    expect(JSON.parse(sent.mock.calls[0][1] as string).notification.navigate).toBe(
      'https://app.test/entreno/sesion#6f1a1c3e-8f0d-4c55-9a44-0d9b7a3f1e21',
    );
  });

  test('lo que se cancela antes de la hora no sale', async () => {
    vi.useFakeTimers();
    const id = randomUUID();
    await ask(NO_SESSION, id);
    expect((await DELETE(request('DELETE', { id }))).status).toBe(204);
    await vi.advanceTimersByTimeAsync(90_000);
    expect(sent).not.toHaveBeenCalled();
  });
});
