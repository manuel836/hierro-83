import { NextResponse } from 'next/server';
import { getServerClient } from '../db/server';
import { enter, signOut } from './session';

const STATUS = {
  wrong_login: 401,
  invalid_code: 400,
  busy: 503,
  down: 502,
  server_error: 500,
};

export function refused(error: keyof typeof STATUS) {
  return NextResponse.json({ error }, { status: STATUS[error] });
}

/**
 * Abre la sesión y prepara el perfil (ensure_profile, migración 0003): sin fila en
 * `profiles`, la base rechaza todo lo que el usuario guarde.
 */
export async function openSession(
  email: string,
  password: string,
): Promise<'ok' | 'wrong_login' | 'busy' | 'down' | 'server_error'> {
  try {
    const session = await enter(email, password);
    if (typeof session === 'string') return session;
    const { error } = await getServerClient(session).rpc('ensure_profile');
    if (!error) return 'ok';
    console.error('openSession: ensure_profile falló', error.message);
  } catch (error) {
    console.error('openSession:', error);
  }
  // Una sesión sin perfil no puede guardar nada: mejor no dejarla abierta.
  await signOut();
  return 'server_error';
}
