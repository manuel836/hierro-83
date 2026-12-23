import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';

let client: SupabaseClient | null = null;

/**
 * Cliente Supabase SOLO del navegador (lee document.cookie). En el
 * servidor no ve la sesión: las rutas usan lib/db/supabase-server.ts.
 * Sin valores reales: URL y anon key solo desde variables de entorno.
 */
export function getSupabaseClient(): SupabaseClient {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      'Faltan NEXT_PUBLIC_SUPABASE_URL y/o NEXT_PUBLIC_SUPABASE_ANON_KEY en el entorno.',
    );
  }
  client = createBrowserClient(url, anonKey);
  return client;
}
