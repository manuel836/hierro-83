import { createServerClient, type CookieOptions } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';

/**
 * Cliente Supabase de servidor: uno NUEVO por petición, con la
 * sesión leída de las cookies de esa petición. Nunca se guarda en
 * una variable de módulo: el proceso atiende a varios usuarios y
 * se mezclarían sus sesiones. El del navegador es lib/db/supabase.ts.
 *
 * Solo para rutas (route handlers): ahí setAll puede escribir las
 * cookies cuando Supabase renueva el token.
 */
export function getServerSupabaseClient(): SupabaseClient {
  // cookies() va primero: marca la ruta como dinámica en el build,
  // para que Next no guarde una respuesta 401 como estática.
  const cookieStore = cookies();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      'Faltan NEXT_PUBLIC_SUPABASE_URL y/o NEXT_PUBLIC_SUPABASE_ANON_KEY en el entorno.',
    );
  }
  return createServerClient(url, anonKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (
        cookiesToSet: { name: string; value: string; options: CookieOptions }[],
      ) => {
        for (const { name, value, options } of cookiesToSet) {
          cookieStore.set(name, value, options);
        }
      },
    },
  });
}
