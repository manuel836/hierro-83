import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';

const emailSchema = z.string().email();

export type MagicLinkResult =
  | { ok: true }
  | { ok: false; error: 'invalid_email' | 'send_failed' };

/**
 * URL base pública de la app: el enlace vuelve a su /auth/callback.
 */
function appBaseUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
}

/**
 * Envía el magic link por correo con Supabase Auth.
 *
 * El cliente lo pasa la ruta y debe ser el de servidor: guarda en
 * una cookie el verificador PKCE que /auth/callback necesita.
 * Errores tipados y genéricos al cliente: nunca se expone el mensaje
 * de Supabase (el detalle solo va al log del servidor).
 */
export async function sendMagicLink(
  email: string,
  client: Pick<SupabaseClient, 'auth'>,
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
