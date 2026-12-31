import { createRemoteJWKSet, errors, jwtVerify } from 'jose';
import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';

/**
 * Sesión con Neon Auth (Better Auth), solo en el servidor.
 *
 * El navegador nunca habla con Neon Auth: guarda dos cookies
 * httpOnly de esta app. SESSION_COOKIE lleva la sesión larga y
 * TOKEN_COOKIE un JWT de ~15 min, que evita consultar a Neon Auth en
 * cada petición y es lo que el Data API usa para aplicar RLS.
 */
const SESSION_COOKIE = 'h83_session';
const TOKEN_COOKIE = 'h83_token';
/** Nombre de la cookie de sesión en Neon Auth. */
const UPSTREAM_COOKIE = '__Secure-neon-auth.session_token';

export interface Session {
  user: { id: string; email: string };
  token: string;
}

/** `busy`: Neon frena. `down`: falla o contesta algo que no se esperaba. */
export type AuthFailure = 'busy' | 'down';
export type PasswordResult = 'saved' | 'invalid_code' | AuthFailure;
export type EnterResult = Session | 'wrong_login' | AuthFailure;

function authBaseUrl(): string {
  const url = process.env.NEON_AUTH_BASE_URL;
  if (!url) throw new Error('Falta NEON_AUTH_BASE_URL en el entorno.');
  return url.replace(/\/+$/, '');
}

function callAuth(
  path: string,
  options: { body?: unknown; session?: string } = {},
): Promise<Response> {
  const headers: Record<string, string> = {
    // Neon Auth solo acepta orígenes registrados como dominio de confianza.
    Origin: process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000',
  };
  if (options.session) {
    headers.Cookie = `${UPSTREAM_COOKIE}=${options.session}`;
  }
  if (options.body) headers['Content-Type'] = 'application/json';
  return fetch(`${authBaseUrl()}${path}`, {
    method: options.body ? 'POST' : 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  });
}

const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
  maxAge,
});

/** Copia a nuestra cookie la sesión que Neon Auth crea o renueva. */
async function storeUpstreamSession(res: Response): Promise<string | null> {
  const jar = await cookies();
  for (const header of res.headers.getSetCookie()) {
    if (!header.startsWith(`${UPSTREAM_COOKIE}=`)) continue;
    const value = header.slice(UPSTREAM_COOKIE.length + 1).split(';')[0];
    const maxAge = Number(/max-age=(\d+)/i.exec(header)?.[1] ?? 0);
    if (!value || maxAge <= 0) return null;
    jar.set(SESSION_COOKIE, value, cookieOptions(maxAge));
    return value;
  }
  return null;
}

async function clearSession(): Promise<void> {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  jar.delete(TOKEN_COOKIE);
}

let jwks: { url: string; keys: ReturnType<typeof createRemoteJWKSet> } | null =
  null;

/** Sesión del JWT, o null si no es válido. Lanza si Neon no responde. */
async function verifyToken(
  token: string,
): Promise<(Session & { exp: number }) | null> {
  const url = `${authBaseUrl()}/.well-known/jwks.json`;
  if (jwks?.url !== url) {
    jwks = { url, keys: createRemoteJWKSet(new URL(url)) };
  }
  try {
    const { payload } = await jwtVerify(token, jwks.keys, {
      requiredClaims: ['sub', 'exp', 'email'],
    });
    if (payload.role !== 'authenticated') return null;
    return {
      user: { id: payload.sub!, email: payload.email as string },
      token,
      exp: payload.exp!,
    };
  } catch (error) {
    if (
      error instanceof errors.JWTExpired ||
      error instanceof errors.JWTInvalid ||
      error instanceof errors.JWTClaimValidationFailed ||
      error instanceof errors.JWSInvalid ||
      error instanceof errors.JWSSignatureVerificationFailed ||
      error instanceof errors.JOSEAlgNotAllowed ||
      error instanceof errors.JOSENotSupported ||
      error instanceof errors.JWKSNoMatchingKey
    ) {
      return null;
    }
    throw error;
  }
}

/** Pide un JWT nuevo con la sesión larga; null si ya no vale. */
async function refresh(session: string): Promise<Session | null> {
  const res = await callAuth('/get-session', { session });
  if (res.status !== 401 && !res.ok) {
    throw new Error(`Neon Auth respondió ${res.status}`);
  }
  const body: unknown = res.ok ? await res.json() : null;
  if (!body) return null;
  await storeUpstreamSession(res);
  let token = res.headers.get('set-auth-jwt');
  if (!token) {
    const tokenRes = await callAuth('/token', { session });
    if (!tokenRes.ok) throw new Error(`Neon Auth respondió ${tokenRes.status}`);
    token = ((await tokenRes.json()) as { token: string }).token;
  }
  const verified = await verifyToken(token);
  if (!verified) throw new Error('Neon Auth entregó un JWT no válido');
  const maxAge = verified.exp - Math.floor(Date.now() / 1000) - 30;
  if (maxAge > 0) {
    (await cookies()).set(TOKEN_COOKIE, token, cookieOptions(maxAge));
  }
  return { user: verified.user, token };
}

/**
 * Sesión de la petición actual, o null si no hay. Un fallo de Neon
 * Auth lanza: «sin sesión» y «no se pudo comprobar» no son lo mismo.
 */
export async function getSession(): Promise<Session | null> {
  const jar = await cookies();
  const token = jar.get(TOKEN_COOKIE)?.value;
  const session = jar.get(SESSION_COOKIE)?.value;
  if (!session) return null;
  const verified = token ? await verifyToken(token) : null;
  if (verified) return { user: verified.user, token: verified.token };
  const refreshed = await refresh(session);
  if (!refreshed) await clearSession();
  return refreshed;
}

/** POST a Neon Auth; lo que sea culpa suya sale ya como `busy` o `down`. */
async function askAuth(
  path: string,
  body: unknown,
): Promise<{ res: Response; code: string } | AuthFailure> {
  let res: Response;
  try {
    res = await callAuth(path, { body });
  } catch (error) {
    console.error(`${path}: Neon Auth no respondió`, error);
    return 'down';
  }
  const { code = '' } = res.ok
    ? {}
    : ((await res.json().catch(() => null)) ?? ({} as { code?: string }));
  if (res.status === 429 && code !== 'TOO_MANY_ATTEMPTS') {
    console.error(`${path}: Neon Auth respondió 429`);
    return 'busy';
  }
  if (res.status === 404) {
    console.error(`${path}: Neon Auth respondió 404; ¿está apagado correo y contraseña en Neon Auth?`);
    return 'down';
  }
  if (res.status >= 500) return unexpected(path, res.status, code);
  return { res, code };
}

function unexpected(path: string, status: number, code: string): 'down' {
  console.error(`${path}: Neon Auth respondió`, status, code);
  return 'down';
}

/**
 * Envía el código para poner una contraseña. Contesta igual exista o no la cuenta.
 * En una cuenta nueva primero la crea con una contraseña que nadie conoce: así nadie deja
 * puesta la suya en el correo de otra persona.
 */
export async function sendCode(
  email: string,
  kind: 'new' | 'reset',
): Promise<'sent' | AuthFailure> {
  if (kind === 'new') {
    const path = '/sign-up/email';
    // No abre sesión: sus cookies se ignoran.
    const answer = await askAuth(path, {
      name: '',
      email,
      password: randomBytes(32).toString('base64url'),
    });
    if (typeof answer === 'string') return answer;
    const { res, code } = answer;
    if (!res.ok && !code.startsWith('USER_ALREADY_EXISTS')) {
      return unexpected(path, res.status, code);
    }
  }
  const path = '/email-otp/request-password-reset';
  const answer = await askAuth(path, { email });
  if (typeof answer === 'string') return answer;
  return answer.res.ok ? 'sent' : unexpected(path, answer.res.status, answer.code);
}

/** Pone la contraseña con el código del correo. No abre sesión. */
export async function setPassword(
  email: string,
  otp: string,
  password: string,
): Promise<PasswordResult> {
  const path = '/email-otp/reset-password';
  const answer = await askAuth(path, { email, otp, password });
  if (typeof answer === 'string') return answer;
  const { res, code } = answer;
  if (res.ok) return 'saved';
  // Sin distinguirlos: solo hay intentos que agotar si el correo tiene cuenta.
  if (['INVALID_OTP', 'OTP_EXPIRED', 'TOO_MANY_ATTEMPTS'].includes(code)) return 'invalid_code';
  return unexpected(path, res.status, code);
}

/** Cambia correo y contraseña por una sesión y guarda sus cookies. */
export async function enter(email: string, password: string): Promise<EnterResult> {
  const path = '/sign-in/email';
  const answer = await askAuth(path, { email, password });
  if (typeof answer === 'string') return answer;
  const { res, code } = answer;
  if (code === 'INVALID_EMAIL_OR_PASSWORD' || code === 'EMAIL_NOT_VERIFIED') {
    return 'wrong_login';
  }
  if (!res.ok) return unexpected(path, res.status, code);
  try {
    // Un token de una cuenta anterior no debe sobrevivir al cambio.
    (await cookies()).delete(TOKEN_COOKIE);
    const session = await storeUpstreamSession(res);
    const created = session ? await refresh(session) : null;
    if (created) return created;
    console.error(`${path}: Neon Auth no abrió la sesión`);
  } catch (error) {
    console.error(`${path}:`, error);
  }
  await signOut();
  return 'down';
}

/** Cierra la sesión, aquí o en todos los dispositivos, y borra las cookies. */
export async function signOut(scope: 'local' | 'all' = 'local'): Promise<void> {
  const session = (await cookies()).get(SESSION_COOKIE)?.value;
  await clearSession();
  if (!session) return;
  const path = scope === 'all' ? '/revoke-sessions' : '/sign-out';
  try {
    const res = await callAuth(path, { session, body: {} });
    if (!res.ok) console.error('signOut: Neon Auth respondió', res.status);
  } catch (error) {
    console.error('signOut: Neon Auth no respondió', error);
  }
}
