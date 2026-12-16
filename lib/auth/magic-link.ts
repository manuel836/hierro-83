import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseClient } from '../db/supabase';

const emailSchema = z.string().email();

export type MagicLinkResult =
  | { ok: true }
  | { ok: false; error: 'invalid_email' | 'send_failed' };

/**
 * URL base pública de la app. El callback de destino
 * (/auth/callback) lo crea una tarea de pantallas; en T0 solo se
 * declara como destino del enlace.
 */
function appBaseUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
}

/**
 * Envía el magic link por correo con Supabase Auth.
 *
 * Cliente inyectable para testear (por defecto getSupabaseClient()).
 * Errores tipados y genéricos al cliente: nunca se expone el mensaje
 * de Supabase (el detalle solo va al log del servidor).
 */
export async function sendMagicLink(
  email: string,
  client: SupabaseClient = getSupabaseClient(),
): Promise<MagicLinkResult> {
  const parsed = emailSchema.safeParse(email);
  if (!parsed.success) return { ok: false, error: 'invalid_email' };

  const { error } = await client.auth.signInWithOtp({
    email: parsed.data,
    options: { emailRedirectTo: `${appBaseUrl()}/auth/callback` },
  });

  if (error) {
    console.error('sendMagicLink: signInWithOtp falló', error.message);
    return { ok: false, error: 'send_failed' };
  }
  return { ok: true };
}
