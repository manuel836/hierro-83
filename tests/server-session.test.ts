/**
 * Sesión en el servidor (lib/auth/session.ts, lib/db/server.ts) con
 * un Neon Auth falso: JWT firmados de verdad y cookies en memoria.
 */
import { exportJWK, generateKeyPair, SignJWT, type JWK } from 'jose';
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { enter, getSession, sendCode, setPassword, signOut } from '../lib/auth/session';
import { getServerClient } from '../lib/db/server';
import { isOwnPath } from '../lib/storage/s3';

const jar = new Map<string, string>();
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      jar.has(name) ? { name, value: jar.get(name)! } : undefined,
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}));

const ANA = 'aaaaaaaa-0000-4000-8000-000000000001';
const BETO = 'bbbbbbbb-0000-4000-8000-000000000002';

let neonKey: CryptoKey;
let otherKey: CryptoKey;
let publicJwk: JWK;
let requests: Request[] = [];
/** Respuesta de Neon Auth en cada prueba. */
let authReply: () => Response | Promise<Response>;

function jwtFor(
  id: string,
  { key = neonKey, role = 'authenticated', exp = '15m' } = {},
) {
  return new SignJWT({ email: `${id}@example.com`, role })
    .setProtectedHeader({ alg: 'ES256', kid: 'k1' })
    .setSubject(id)
    .setExpirationTime(exp)
    .sign(key);
}

const asked = (path: string) =>
  requests.filter((request) => new URL(request.url).pathname.endsWith(path));

beforeAll(async () => {
  const pair = await generateKeyPair('ES256');
  neonKey = pair.privateKey;
  publicJwk = { ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'ES256' };
  otherKey = (await generateKeyPair('ES256')).privateKey;
});

beforeEach(() => {
  jar.clear();
  requests = [];
  authReply = () => Response.json(null);
  vi.stubEnv('NEON_AUTH_BASE_URL', 'http://auth.prueba/neondb/auth');
  vi.stubEnv('NEON_DATA_API_URL', 'http://datos.prueba/rest/v1');
  vi.stubGlobal('fetch', async (input: RequestInfo, init?: RequestInit) => {
    const request = new Request(input, init);
    requests.push(request);
    const { pathname } = new URL(request.url);
    if (pathname.endsWith('/jwks.json')) {
      return Response.json({ keys: [publicJwk] });
    }
    if (request.url.startsWith('http://datos.prueba')) return Response.json([]);
    return authReply();
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('getSession', () => {
  test('sin cookies no hay sesión ni llamadas a Neon Auth', async () => {
    expect(await getSession()).toBeNull();
    expect(requests).toEqual([]);
  });

  test('un JWT vigente basta: no consulta /get-session', async () => {
    jar.set('h83_session', 's');
    jar.set('h83_token', await jwtFor(ANA));
    expect((await getSession())?.user.id).toBe(ANA);
    expect(asked('/get-session')).toEqual([]);
  });

  test.each([
    ['firmado con otra clave', () => jwtFor(BETO, { key: otherKey })],
    ['vencido', () => jwtFor(BETO, { exp: '-1m' })],
    ['anónimo', () => jwtFor(BETO, { role: 'anonymous' })],
    ['con basura', async () => 'no-es-un-jwt'],
  ])('un JWT %s no vale: decide la sesión larga', async (_name, forged) => {
    jar.set('h83_session', 'sesion-de-ana');
    jar.set('h83_token', await forged());
    const fresh = await jwtFor(ANA);
    authReply = () =>
      Response.json({ user: {} }, { headers: { 'set-auth-jwt': fresh } });
    expect((await getSession())?.user.id).toBe(ANA);
    expect(asked('/get-session')[0].headers.get('cookie')).toBe(
      '__Secure-neon-auth.session_token=sesion-de-ana',
    );
    expect(jar.get('h83_token')).toBe(fresh);
  });

  test('sesión revocada: null y cookies borradas', async () => {
    jar.set('h83_session', 'revocada');
    expect(await getSession()).toBeNull();
    expect(jar.size).toBe(0);
  });

  test('si Neon Auth falla lanza y conserva la sesión', async () => {
    jar.set('h83_session', 's');
    authReply = () => new Response('caído', { status: 503 });
    await expect(getSession()).rejects.toThrow('503');
    expect(jar.get('h83_session')).toBe('s');
  });
});

describe('entrar y salir', () => {
  const signedIn = async (id: string) => {
    const token = await jwtFor(id);
    return () =>
      Response.json(
        { user: {} },
        {
          headers: {
            'set-auth-jwt': token,
            'set-cookie':
              '__Secure-neon-auth.session_token=nueva%3D; Max-Age=604800; Path=/; HttpOnly; Secure',
          },
        },
      );
  };

  const MAL = 'correcta-pero-no';
  const quiet = () => vi.spyOn(console, 'error').mockImplementation(() => {});
  const paths = () => requests.map((r) => new URL(r.url).pathname.replace('/neondb/auth', ''));
  afterEach(() => vi.restoreAllMocks());

  test('correo y contraseña abren la sesión y sustituyen a la cuenta anterior', async () => {
    jar.set('h83_token', await jwtFor(BETO));
    authReply = await signedIn(ANA);
    expect(await enter('ana@example.com', MAL)).toMatchObject({ user: { id: ANA } });
    expect(jar.get('h83_session')).toBe('nueva%3D');
    expect((await getSession())?.user.id).toBe(ANA);
    expect(await asked('/sign-in/email')[0].json()).toEqual({ email: 'ana@example.com', password: MAL });
  });

  test.each([
    ['mala contraseña', 401, 'INVALID_EMAIL_OR_PASSWORD', 'wrong_login'],
    ['correo sin verificar', 403, 'EMAIL_NOT_VERIFIED', 'wrong_login'],
    ['Neon frena', 429, undefined, 'busy'],
    ['Neon caído', 503, undefined, 'down'],
    ['origen no autorizado', 403, 'INVALID_ORIGIN', 'down'],
  ])('entrar con %s no abre sesión', async (_name, status, code, expected) => {
    quiet();
    authReply = () => Response.json({ code }, { status });
    expect(await enter('ana@example.com', MAL)).toBe(expected);
    expect(jar.size).toBe(0);
  });

  test('sin red o sin cookie de sesión es una falla nuestra', async () => {
    quiet();
    authReply = () => Promise.reject(new Error('sin red'));
    expect(await enter('ana@example.com', MAL)).toBe('down');
    authReply = () => Response.json({ user: {} });
    expect(await enter('ana@example.com', MAL)).toBe('down');
    expect(jar.size).toBe(0);
  });

  test('un 404 anota la causa probable, sin correo ni contraseña', async () => {
    const log = quiet();
    authReply = () => new Response('no', { status: 404 });
    expect(await enter('ana@example.com', MAL)).toBe('down');
    const written = log.mock.calls.flat().join(' ');
    expect(written).toContain('/sign-in/email');
    expect(written).toContain('¿está apagado correo y contraseña en Neon Auth?');
    expect(written).not.toMatch(/ana@|correcta-pero-no/);
  });

  test('cuenta nueva: primero se registra con una contraseña al azar y luego pide el código', async () => {
    authReply = () => Response.json({ success: true });
    expect(await sendCode('ana@example.com', 'new')).toBe('sent');
    expect(await sendCode('ana@example.com', 'new')).toBe('sent');
    expect(paths()).toEqual(Array(2).fill(['/sign-up/email', '/email-otp/request-password-reset']).flat());
    const [one, two] = await Promise.all(asked('/sign-up/email').map((r) => r.json()));
    expect(one).toMatchObject({ name: '', email: 'ana@example.com' });
    expect(one.password).toMatch(/^[\w-]{43}$/);
    expect(two.password).not.toBe(one.password);
    expect(jar.size).toBe(0);
  });

  test('olvido: pide el código sin registrar', async () => {
    authReply = () => Response.json({ success: true });
    expect(await sendCode('ana@example.com', 'reset')).toBe('sent');
    expect(paths()).toEqual(['/email-otp/request-password-reset']);
  });

  test.each([400, 422])('si la cuenta ya existe (%s) sigue sin decirlo', async (status) => {
    authReply = () =>
      asked('/request-password-reset').length
        ? Response.json({ success: true })
        : Response.json({ code: 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL' }, { status });
    expect(await sendCode('ana@example.com', 'new')).toBe('sent');
  });

  test.each([
    [429, 'busy'],
    [404, 'down'],
    [500, 'down'],
    [400, 'down'],
  ])('si el registro contesta %s no se pide el código', async (status, expected) => {
    quiet();
    authReply = () => Response.json({}, { status });
    expect(await sendCode('ana@example.com', 'new')).toBe(expected);
    expect(paths()).toEqual(['/sign-up/email']);
  });

  test.each([
    [200, undefined, 'saved'],
    [400, 'INVALID_OTP', 'invalid_code'],
    [400, 'OTP_EXPIRED', 'invalid_code'],
    [403, 'TOO_MANY_ATTEMPTS', 'invalid_code'],
    [429, 'TOO_MANY_ATTEMPTS', 'invalid_code'],
    [429, undefined, 'busy'],
    [502, undefined, 'down'],
  ])('poner contraseña: %s %s → %s, sin abrir sesión', async (status, code, expected) => {
    quiet();
    authReply = () => Response.json({ code }, { status });
    expect(await setPassword('ana@example.com', '000000', MAL)).toBe(expected);
    expect(jar.size).toBe(0);
  });

  test('salir borra las cookies aunque Neon Auth no responda', async () => {
    jar.set('h83_session', 's');
    jar.set('h83_token', 't');
    authReply = () => Promise.reject(new Error('sin red'));
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    await signOut();
    expect(jar.size).toBe(0);
  });
});

const post = async (route: 'enter' | 'verify-code', body: object) => {
  const { POST } =
    route === 'enter'
      ? await import('../app/api/auth/enter/route')
      : await import('../app/api/auth/verify-code/route');
  return POST(
    new Request(`http://localhost/api/auth/${route}`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  );
};
/** Acepta la contraseña, pero falla al pedir el JWT. */
const halfway = () =>
  asked('/get-session').length > 0
    ? new Response('caído', { status: 503 })
    : Response.json(
        { user: {} },
        {
          headers: {
            'set-cookie':
              '__Secure-neon-auth.session_token=nueva; Max-Age=604800; Path=/',
          },
        },
      );
const credentials = { email: 'ana@example.com', password: 'sentadilla-profunda' };

test('si el acceso falla a la mitad no queda una sesión a medias', async () => {
  authReply = halfway;
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const res = await post('enter', credentials);
  log.mockRestore();
  expect(res.status).toBe(502);
  expect(await res.json()).toEqual({ error: 'down' });
  expect(jar.size).toBe(0);
});

test('si la contraseña quedó guardada pero no se pudo entrar, se dice', async () => {
  authReply = () => (asked('/reset-password').length && !asked('/sign-in/email').length
    ? Response.json({ success: true })
    : halfway());
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const res = await post('verify-code', { ...credentials, code: '123456' });
  log.mockRestore();
  expect(res.status).toBe(502);
  expect(await res.json()).toEqual({ error: 'saved' });
  expect(jar.size).toBe(0);
});

test('una contraseña débil no gasta el código', async () => {
  const res = await post('verify-code', { ...credentials, password: 'password', code: '123456' });
  expect(res.status).toBe(400);
  expect(requests).toEqual([]);
});

describe('getServerClient', () => {
  test('cada petición consulta con el JWT de su usuario', async () => {
    for (const id of [ANA, BETO]) {
      const token = await jwtFor(id);
      jar.set('h83_session', id);
      jar.set('h83_token', token);
      const client = getServerClient();
      const { data } = await client.auth.getUser();
      expect(data.user?.id).toBe(id);
      await client.from('profiles').select('id');
      expect(asked('/profiles').at(-1)?.headers.get('authorization')).toBe(
        `Bearer ${token}`,
      );
    }
  });

  test('sin sesión no consulta la base', () => {
    expect(() => getServerClient().from('profiles')).toThrow(
      'Consulta sin sesión',
    );
    expect(asked('/profiles')).toEqual([]);
  });
});

describe('isOwnPath', () => {
  test.each([
    [`${ANA}/2026-12-14/front.jpg`, true],
    [`${BETO}/2026-12-14/front.jpg`, false],
    [`${ANA}/../${BETO}/front.jpg`, false],
    [`${ANA}//front.jpg`, false],
    [`${ANA}`, false],
    [`${ANA}x/front.jpg`, false],
    ['', false],
  ])('%s → %s', (path, expected) => {
    expect(isOwnPath(ANA, path)).toBe(expected);
  });
});
