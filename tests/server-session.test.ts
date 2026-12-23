/**
 * Sesión en el servidor: la API debe reconocer la cookie de cada
 * petición. Antes usaba el cliente del navegador y respondía 401
 * a todos; estas pruebas fijan el arreglo.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { safeNextPath } from '../lib/auth/safe-next';

let requestCookies: { name: string; value: string }[] = [];
vi.mock('next/headers', () => ({
  cookies: () => ({ getAll: () => requestCookies, set: () => {} }),
}));

const b64 = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

/** Cookie con el formato de @supabase/ssr para el usuario dado. */
function sessionCookie(userId: string) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const accessToken = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: userId, exp })}.firma`;
  return {
    name: 'sb-prueba-auth-token',
    value: `base64-${b64({
      access_token: accessToken,
      refresh_token: 'r',
      token_type: 'bearer',
      expires_in: 3600,
      expires_at: exp,
      user: { id: userId },
    })}`,
  };
}

describe('getServerSupabaseClient', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://prueba.local');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon');
    // Auth falso: devuelve el usuario que diga el token recibido.
    vi.stubGlobal('fetch', async (_url: unknown, init?: RequestInit) => {
      const token = new Headers(init?.headers).get('Authorization') ?? '';
      const payload = JSON.parse(
        Buffer.from(token.split('.')[1], 'base64url').toString(),
      ) as { sub: string };
      return new Response(JSON.stringify({ id: payload.sub }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    requestCookies = [];
  });

  test('lee la sesión de la cookie y no la mezcla entre peticiones', async () => {
    const { getServerSupabaseClient } = await import(
      '../lib/db/supabase-server'
    );
    for (const id of ['usuario-a', 'usuario-b']) {
      requestCookies = [sessionCookie(id)];
      const { data } = await getServerSupabaseClient().auth.getUser();
      expect(data.user?.id).toBe(id);
    }
    requestCookies = [];
    const { data } = await getServerSupabaseClient().auth.getUser();
    expect(data.user).toBeNull();
  });
});

test('ninguna ruta del servidor usa el cliente del navegador', () => {
  const root = path.resolve(__dirname, '../app');
  const routes = fs
    .readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('route.ts'));
  expect(routes.length).toBeGreaterThan(30);
  const wrong = routes.filter((file) =>
    /lib\/db\/supabase'/.test(fs.readFileSync(path.join(root, file), 'utf8')),
  );
  expect(wrong).toEqual([]);
});

describe('safeNextPath', () => {
  test.each([
    ['/progreso?x=1#y', '/progreso?x=1#y'],
    [null, '/entreno'],
    ['', '/entreno'],
    ['progreso', '/entreno'],
    ['@example.com', '/entreno'],
    ['.example.com', '/entreno'],
    ['//example.com', '/entreno'],
    ['/\\example.com', '/entreno'],
    ['/\t/example.com', '/entreno'],
    ['https://example.com', '/entreno'],
  ])('%j → %s', (raw, expected) => {
    expect(safeNextPath(raw)).toBe(expected);
  });
});
