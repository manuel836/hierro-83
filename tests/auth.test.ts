/**
 * Tests del magic link por correo (I-1, fix round 1/5 de T0).
 *
 * `sendMagicLink(email, client?)` usa un cliente Supabase inyectable:
 * los tests usan un cliente falso que registra los args de
 * `signInWithOtp` y devuelve éxito o error a voluntad.
 */
import { describe, expect, test } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { sendMagicLink } from '../lib/auth/magic-link';

/** Cliente Supabase falso: registra los args de signInWithOtp. */
function fakeClient(result: { error: { message: string } | null } = { error: null }) {
  const calls: unknown[] = [];
  const client = {
    auth: {
      signInWithOtp: async (args: unknown) => {
        calls.push(args);
        return result;
      },
    },
  };
  return { calls, client: client as unknown as SupabaseClient };
}

describe('sendMagicLink', () => {
  test('email válido: llama a signInWithOtp con email y redirect', async () => {
    const fake = fakeClient();
    const res = await sendMagicLink('manuel@example.com', fake.client);
    expect(res).toEqual({ ok: true });
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]).toEqual({
      email: 'manuel@example.com',
      options: { emailRedirectTo: 'http://localhost:3000/auth/callback' },
    });
  });

  test('email inválido: no llama a Supabase y devuelve error tipado', async () => {
    const fake = fakeClient();
    const res = await sendMagicLink('no-es-un-email', fake.client);
    expect(res).toEqual({ ok: false, error: 'invalid_email' });
    expect(fake.calls).toHaveLength(0);
  });

  test('error de Supabase: devuelve error genérico sin exponer el mensaje', async () => {
    const fake = fakeClient({ error: { message: 'SMTP interno caído: secreto' } });
    const res = await sendMagicLink('manuel@example.com', fake.client);
    expect(res).toEqual({ ok: false, error: 'send_failed' });
    expect(JSON.stringify(res)).not.toContain('SMTP');
  });
});
