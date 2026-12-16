import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

/**
 * GET /auth/callback (T14, fix S2): destino del magic link
 * (lib/auth/magic-link.ts usa emailRedirectTo .../auth/callback).
 * Hasta T13 esta ruta no existía: el enlace de acceso llevaba a
 * un 404 y el login no se podía completar. Intercambia el código
 * por sesión en cookies httpOnly (Supabase SSR) y redirige a
 * Entreno. Sin código o con error: redirige con ?auth=error, sin
 * exponer ningún detalle interno.
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const next = searchParams.get('next') ?? '/entreno';
  const fallback = `${origin}/entreno?auth=error`;

  if (!code) return NextResponse.redirect(fallback);
  try {
    const cookieStore = cookies();
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
      {
        cookies: {
          getAll: () => cookieStore.getAll(),
          setAll: (
            cookiesToSet: {
              name: string;
              value: string;
              options: CookieOptions;
            }[],
          ) => {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          },
        },
      },
    );
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return NextResponse.redirect(fallback);
    return NextResponse.redirect(`${origin}${next}`);
  } catch {
    return NextResponse.redirect(fallback);
  }
}
