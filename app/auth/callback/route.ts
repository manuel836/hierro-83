import { NextResponse } from 'next/server';
import { safeNextPath } from '../../../lib/auth/safe-next';
import { getServerSupabaseClient } from '../../../lib/db/supabase-server';

/**
 * GET /auth/callback — destino del magic link
 * (lib/auth/magic-link.ts usa emailRedirectTo .../auth/callback).
 * Cambia el código por una sesión en cookies y prepara el perfil
 * (ensure_profile, migración 0003): sin fila en `profiles`, la base
 * rechaza todo lo que el usuario guarde. Sin código o con error
 * vuelve a /entrar?auth=error, sin exponer detalles internos.
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const fallback = `${origin}/entrar?auth=error`;

  if (!code) return NextResponse.redirect(fallback);
  try {
    const supabase = getServerSupabaseClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      console.error('auth/callback: exchangeCodeForSession falló', error.message);
      return NextResponse.redirect(fallback);
    }
    const { error: profileError } = await supabase.rpc('ensure_profile');
    if (profileError) {
      console.error('auth/callback: ensure_profile falló', profileError.message);
      await supabase.auth.signOut({ scope: 'local' });
      return NextResponse.redirect(fallback);
    }
    return NextResponse.redirect(
      `${origin}${safeNextPath(searchParams.get('next'))}`,
    );
  } catch {
    return NextResponse.redirect(fallback);
  }
}
