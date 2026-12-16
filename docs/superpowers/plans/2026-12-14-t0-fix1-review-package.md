# T0 fix round 1 — re-review package (sin git: archivos nuevos/modificados con contenido)

## Hallazgos en revisión: I-1 (magic link ausente), I-2 (SW no instala: precache '/' con addAll atómico), M-3 (catch vacío en registro SW)

===== lib/auth/magic-link.ts =====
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

===== tests/auth.test.ts =====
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

===== app/api/auth/magic-link/route.ts =====
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { sendMagicLink } from '../../../../lib/auth/magic-link';

const bodySchema = z.object({ email: z.string().email() });

/**
 * POST /api/auth/magic-link — envía el enlace de acceso por correo.
 * Sin UI de login en T0 (ruling del coordinador). Errores genéricos:
 * el cliente solo ve el código tipado, nunca el detalle interno.
 */
export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_email' }, { status: 400 });
  }

  // try/catch: si falta la config de Supabase (o falla el cliente),
  // el cliente solo ve el error genérico, nunca el detalle interno.
  let result;
  try {
    result = await sendMagicLink(parsed.data.email);
  } catch {
    return NextResponse.json({ error: 'send_failed' }, { status: 500 });
  }
  if (!result.ok) {
    return NextResponse.json({ error: 'send_failed' }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

===== public/sw.js =====
/* Hierro 83 — service worker T0.
   Cachea el shell (manifest, iconos); /api/* siempre va a red
   (network-only); el resto es stale-while-revalidate.
   Fix round 1/5 (I-2): '/' NO está en el precache — no hay ruta '/'
   hasta que una tarea de pantallas cree app/page.tsx, y cache.addAll
   es atómico (un 404 aborta todo el install). El install cachea por
   entrada con try/catch y log, y nunca falla por una entrada suelta.
   Deuda T0: los PNG 192/512 del manifest aún no existen; se
   generarán antes del deploy (por ahora solo hay /icons/icon.svg). */

const CACHE = 'hierro83-shell-v1';
const SHELL = ['/manifest.webmanifest', '/icons/icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      for (const url of SHELL) {
        try {
          await cache.add(url);
        } catch (err) {
          console.error('[sw] precache falló para', url, err);
        }
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  // /api/* nunca se cachea: siempre a red.
  if (url.pathname.startsWith('/api/')) return;
  if (event.request.method !== 'GET') return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      const network = fetch(event.request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(event.request, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});

===== tests/foundation.test.ts =====
/**
 * Tests de fundación T0 — Hierro 83.
 *
 * Ruling del coordinador (2026-12-14): el hex SOLO puede vivir en los
 * archivos de definición de tokens: app/globals.css (variables CSS :root)
 * y tailwind.config.ts (theme.extend.colors apuntando a var()).
 * El test de "no hex crudo" escanea .ts/.tsx de app/, components/, lib/
 * EXCLUYENDO tailwind.config.ts y globals.css, y además verifica que
 * los tokens existen en globals.css.
 */
import 'fake-indexeddb/auto';
import { describe, expect, test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { localSets } from '../lib/db/dexie';

const ROOT = path.resolve(__dirname, '..');

/** Recorre un directorio y devuelve las rutas de archivos .ts/.tsx. */
function walkTsx(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkTsx(full));
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

/** Hex crudo: #RGB, #RGBA, #RRGGBB, #RRGGBBAA. */
const HEX_RE = /#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g;

describe('tokens', () => {
  test('no hex crudo en app/components/lib (salvo tailwind.config.ts y globals.css)', () => {
    const files = [
      ...walkTsx(path.join(ROOT, 'app')),
      ...walkTsx(path.join(ROOT, 'components')),
      ...walkTsx(path.join(ROOT, 'lib')),
    ].filter(
      (f) =>
        path.basename(f) !== 'tailwind.config.ts' &&
        path.basename(f) !== 'globals.css',
    );
    const hits: string[] = [];
    for (const file of files) {
      const src = fs.readFileSync(file, 'utf8');
      const found = src.match(HEX_RE);
      if (found) {
        hits.push(`${path.relative(ROOT, file)}: ${found.join(', ')}`);
      }
    }
    expect(hits).toEqual([]);
  });

  test('los tokens de DESIGN.md existen como variables CSS en app/globals.css', () => {
    const css = fs.readFileSync(path.join(ROOT, 'app', 'globals.css'), 'utf8');
    const expected: Record<string, string> = {
      '--color-bg': '#F8FAFC',
      '--color-surface': '#FFFFFF',
      '--color-surface-muted': '#F1F5F9',
      '--color-border': '#E2E8F0',
      '--color-border-input': '#64748B',
      '--color-text': '#0F172A',
      '--color-text-muted': '#475569',
      '--color-accent': '#92400E',
      '--color-on-accent': '#FFFFFF',
      '--color-danger': '#B91C1C',
      '--color-success': '#166534',
      '--color-warning': '#92400E',
    };
    for (const [name, hex] of Object.entries(expected)) {
      expect(
        css,
        `falta la variable ${name} con valor ${hex} en app/globals.css`,
      ).toContain(`${name}: ${hex}`);
    }
  });
});

describe('dexie offline', () => {
  test('dexie guarda una serie offline y la marca pending', async () => {
    const id = await localSets.add({ clientId: 'c1', weightKg: 100, reps: 5 });
    const saved = await localSets.get(id);
    expect(saved?.syncState).toBe('pending');
    expect(saved?.weightKg).toBe(100);
    expect(saved?.reps).toBe(5);
    expect(saved?.clientId).toBe('c1');
  });
});

describe('service worker precache (I-2, fix round 1/5)', () => {
  const swSrc = () => fs.readFileSync(path.join(ROOT, 'public', 'sw.js'), 'utf8');

  /** Entradas del precache declaradas como const SHELL = [...] en sw.js. */
  const precacheEntries = (): string[] => {
    const m = swSrc().match(/const SHELL = \[([\s\S]*?)\];/);
    expect(m, 'sw.js debe declarar const SHELL = [...]').not.toBeNull();
    return [...m![1].matchAll(/'([^']+)'/g)].map((x) => x[1]);
  };

  test('el precache no incluye rutas de página (sin "/")', () => {
    expect(precacheEntries()).not.toContain('/');
  });

  test('cada entrada del precache existe (archivo en public/ o ruta servida)', () => {
    for (const entry of precacheEntries()) {
      // Quitar la '/' inicial: path.join descarta el prefijo si el
      // segmento es absoluto.
      const rel = entry.replace(/^\//, '');
      const inPublic = fs.existsSync(path.join(ROOT, 'public', rel));
      // Ruta servida por App Router: app/manifest.webmanifest se sirve
      // en /manifest.webmanifest sin estar en public/.
      const inApp = fs.existsSync(path.join(ROOT, 'app', rel));
      expect(
        inPublic || inApp,
        `precache: falta ${entry} (ni en public/ ni en app/)`,
      ).toBe(true);
    }
  });

  test('el install no usa cache.addAll atómico', () => {
    // Llamada real ".addAll(", no la palabra en un comentario.
    expect(swSrc()).not.toMatch(/\.addAll\s*\(/);
  });
});

===== app/layout.tsx =====
import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import SyncBadge from '../components/SyncBadge';
import './globals.css';

const inter = Inter({ subsets: ['latin'], display: 'swap' });

export const metadata: Metadata = {
  title: 'Hierro 83',
  description:
    'Cada serie cuenta, también sin cobertura. Entreno, nutrición y coaching para un powerlifter.',
  manifest: '/manifest.webmanifest',
};

export const viewport: Viewport = {
  // Igual al token --color-bg. Se escribe en rgb() porque el meta
  // theme-color no acepta var() y el hex crudo está prohibido fuera
  // de globals.css / tailwind.config.ts (ruling T0 del coordinador).
  themeColor: 'rgb(248, 250, 252)',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" className={inter.className}>
      <body>
        <header className="sticky top-0 z-10 border-b border-border bg-surface">
          <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4">
            <span className="text-lg font-bold">Hierro 83</span>
            {/* Estado inicial; T8 lo conecta a navigator.onLine y al
                contador real de pendientes de Dexie. */}
            <SyncBadge online pendingCount={0} />
          </div>
        </header>
        <main className="mx-auto max-w-3xl px-4 py-6">{children}</main>
        {process.env.NODE_ENV === 'production' && (
          <script
            dangerouslySetInnerHTML={{
              __html: `if ('serviceWorker' in navigator) { window.addEventListener('load', function () { navigator.serviceWorker.register('/sw.js').catch(function (err) { console.error('No se pudo registrar el service worker:', err); }); }); }`,
            }}
          />
        )}
      </body>
    </html>
  );
}

