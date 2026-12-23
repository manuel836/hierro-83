import { PostgrestClient } from '@supabase/postgrest-js';
import { cookies } from 'next/headers';
import { getSession, type Session } from '../auth/session';
import { userStorage } from '../storage/s3';

/**
 * Cliente de servidor: uno NUEVO por petición. Nunca se guarda en una
 * variable de módulo, porque el proceso atiende a varios usuarios.
 *
 * Las consultas van al Data API de Neon con el JWT del usuario, así
 * que RLS decide qué filas ve. Hay que llamar antes a auth.getUser():
 * sin sesión, cualquier consulta lanza.
 */
export function getServerClient(known?: Session) {
  // cookies() va primero: marca la ruta como dinámica en el build.
  cookies();
  const url = process.env.NEON_DATA_API_URL;
  if (!url || !process.env.NEON_AUTH_BASE_URL) {
    throw new Error(
      'Faltan NEON_DATA_API_URL y/o NEON_AUTH_BASE_URL en el entorno.',
    );
  }
  let session = known ?? null;
  const requireSession = () => {
    if (!session) throw new Error('Consulta sin sesión');
    return session;
  };
  const db = new PostgrestClient(url, {
    fetch: (input, init) => {
      const headers = new Headers(init?.headers);
      headers.set('Authorization', `Bearer ${requireSession().token}`);
      return fetch(input, { ...init, headers, cache: 'no-store' });
    },
  });
  return {
    from: ((table: string) => {
      requireSession();
      return db.from(table);
    }) as PostgrestClient['from'],
    rpc: ((name: string, args?: object) => {
      requireSession();
      return db.rpc(name, args);
    }) as PostgrestClient['rpc'],
    auth: {
      async getUser() {
        session ??= await getSession();
        return { data: { user: session?.user ?? null } };
      },
    },
    storage: userStorage(() => requireSession().user.id),
  };
}
