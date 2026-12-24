import type { PostgrestClient } from '@supabase/postgrest-js';

/**
 * Lo que los stores necesitan para hablar con la base: el
 * constructor de consultas de PostgREST, el protocolo del Data API
 * de Neon. Las rutas pasan getServerClient(); las pruebas, uno falso.
 */
export type DbClient = Pick<PostgrestClient, 'from' | 'rpc'>;
