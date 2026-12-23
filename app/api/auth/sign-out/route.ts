import { NextResponse } from 'next/server';
import { getServerSupabaseClient } from '../../../../lib/db/supabase-server';

/** POST /api/auth/sign-out — cierra la sesión de este dispositivo. */
export async function POST() {
  try {
    const { error } = await getServerSupabaseClient().auth.signOut({
      scope: 'local',
    });
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}
