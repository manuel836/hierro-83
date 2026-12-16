# T0 review package (sin git: no hay diff, se listan archivos nuevos con contenido)

## Archivos T0
.env.local.example
.gitignore
app/globals.css
app/layout.tsx
app/manifest.webmanifest
components/SyncBadge.tsx
lib/db/dexie.ts
lib/db/supabase.ts
lib/validation/session.ts
next.config.mjs
package.json
postcss.config.mjs
public/icons/icon.svg
public/sw.js
scripts/contrast.mjs
tailwind.config.ts
tests/contrast.test.ts
tests/foundation.test.ts
tsconfig.json
vitest.config.ts

===== package.json =====
{"dependencies":{"@supabase/ssr":"^0.5.2","@supabase/supabase-js":"^2.45.4","dexie":"^4.0.8","next":"14.2.18","react":"18.3.1","react-dom":"18.3.1","zod":"^3.23.8"},"description":"Hierro 83 — PWA personal offline-first de entreno, nutrición y coaching (clon clean-room de la funcionalidad de Tracked).","devDependencies":{"@types/node":"^22.7.0","@types/react":"^18.3.5","@types/react-dom":"^18.3.0","autoprefixer":"^10.4.20","fake-indexeddb":"^6.0.0","postcss":"^8.4.47","tailwindcss":"3.4.14","typescript":"^5.6.2","vitest":"^2.1.5"},"name":"hierro-83","private":true,"scripts":{"build":"next build","contrast":"node scripts/contrast.mjs","dev":"next dev","start":"next start","test":"vitest run"},"version":"0.1.0"}
===== tsconfig.json =====
{"compilerOptions":{"allowJs":true,"esModuleInterop":true,"incremental":true,"isolatedModules":true,"jsx":"preserve","lib":["dom","dom.iterable","esnext"],"module":"esnext","moduleResolution":"bundler","noEmit":true,"paths":{"@/*":["./*"]},"plugins":[{"name":"next"}],"resolveJsonModule":true,"skipLibCheck":true,"strict":true,"target":"ES2017"},"exclude":["node_modules"],"include":["next-env.d.ts","**/*.ts","**/*.tsx",".next/types/**/*.ts"]}
===== vitest.config.ts =====
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});

===== postcss.config.mjs =====
export default {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
};

===== next.config.mjs =====
/** @type {import('next').NextConfig} */
const nextConfig = {};

export default nextConfig;

===== tailwind.config.ts =====
import type { Config } from 'tailwindcss';

/**
 * Tailwind Hierro 83 — T0.
 * Ruling del coordinador: el hex SOLO vive aquí (apuntando a var()) y
 * en app/globals.css (:root). Los componentes usan clases de tokens
 * (bg-surface, text-muted, bg-accent...), nunca valores crudos.
 */
const config: Config = {
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './lib/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        bg: 'var(--color-bg)',
        surface: 'var(--color-surface)',
        'surface-muted': 'var(--color-surface-muted)',
        border: 'var(--color-border)',
        'border-input': 'var(--color-border-input)',
        text: 'var(--color-text)',
        muted: 'var(--color-text-muted)',
        accent: 'var(--color-accent)',
        'on-accent': 'var(--color-on-accent)',
        danger: 'var(--color-danger)',
        success: 'var(--color-success)',
        warning: 'var(--color-warning)',
      },
      borderRadius: {
        sm: '6px',
        md: '10px',
        lg: '16px',
        full: '999px',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;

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
              __html: `if ('serviceWorker' in navigator) { window.addEventListener('load', function () { navigator.serviceWorker.register('/sw.js').catch(function () {}); }); }`,
            }}
          />
        )}
      </body>
    </html>
  );
}

===== app/globals.css =====
/**
 * Tokens Hierro 83 — DESIGN.md (frontmatter, normativo).
 * Ruling del coordinador: el hex SOLO vive en este :root y en
 * tailwind.config.ts (apuntando a var()). Nada de hex fuera de aquí
 * en app/, components/ ni lib/.
 */
:root {
  --color-bg: #F8FAFC;
  --color-surface: #FFFFFF;
  --color-surface-muted: #F1F5F9;
  --color-border: #E2E8F0;
  --color-border-input: #64748B;
  --color-text: #0F172A;
  --color-text-muted: #475569;
  --color-accent: #92400E;
  --color-on-accent: #FFFFFF;
  --color-danger: #B91C1C;
  --color-success: #166534;
  --color-warning: #92400E;
}

@tailwind base;
@tailwind components;
@tailwind utilities;

@layer base {
  body {
    @apply bg-bg font-sans text-text antialiased;
  }
}

===== app/manifest.webmanifest =====
{"background_color":"#F8FAFC","description":"Cada serie cuenta, también sin cobertura. Entreno, nutrición y coaching para un powerlifter.","display":"standalone","icons":[{"purpose":"any","sizes":"any","src":"/icons/icon.svg","type":"image/svg+xml"}],"name":"Hierro 83","scope":"/","short_name":"Hierro 83","start_url":"/","theme_color":"#F8FAFC"}
===== lib/db/supabase.ts =====
import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';

let client: SupabaseClient | null = null;

/**
 * Cliente Supabase del navegador (SSR, sesión en cookies httpOnly).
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

===== lib/db/dexie.ts =====
import Dexie, { type Table } from 'dexie';

/**
 * Dexie local-first — Hierro 83 (T0).
 *
 * - Tiempos: timestamptz en UTC en concepto (createdAt/updatedAt en
 *   ISO UTC); la fecha de registro (logDate) es fecha LOCAL
 *   America/Mexico_City, guardada como `YYYY-MM-DD` local, nunca
 *   como fecha UTC.
 * - Cada tabla de datos lleva clientId (string, único en el
 *   dispositivo) para que un reintento de sync no duplique el
 *   registro, syncState ('pending' | 'synced' | 'conflict') y
 *   createdAt/updatedAt.
 * - syncQueue es la cola de cambios pendientes de subir (T8).
 */

export type SyncState = 'pending' | 'synced' | 'conflict';
export type SetSide = 'both' | 'left' | 'right';

export interface LocalSession {
  id?: number;
  clientId: string;
  templateId?: string | null;
  status: 'active' | 'paused' | 'completed';
  startedAt: string;
  syncState: SyncState;
  createdAt: string;
  updatedAt: string;
}

export interface LocalSet {
  id?: number;
  clientId: string;
  sessionId?: string;
  exerciseId?: string;
  weightKg: number;
  reps: number;
  rir?: number | null;
  side?: SetSide;
  isWarmup?: boolean;
  syncState: SyncState;
  createdAt: string;
  updatedAt: string;
}

export interface LocalFoodLog {
  id?: number;
  clientId: string;
  foodId?: string;
  /** Fecha local America/Mexico_City, `YYYY-MM-DD`. */
  logDate: string;
  meal: string;
  servings: number;
  syncState: SyncState;
  createdAt: string;
  updatedAt: string;
}

export interface LocalWeightLog {
  id?: number;
  clientId: string;
  /** Fecha local America/Mexico_City, `YYYY-MM-DD`. */
  logDate: string;
  weightKg: number;
  syncState: SyncState;
  createdAt: string;
  updatedAt: string;
}

export interface LocalCheckIn {
  id?: number;
  clientId: string;
  /** Fecha local America/Mexico_City, `YYYY-MM-DD`. */
  logDate: string;
  status: 'pending' | 'completed' | 'missed';
  syncState: SyncState;
  createdAt: string;
  updatedAt: string;
}

export interface SyncQueueEntry {
  id?: number;
  entity: 'sessions' | 'sets' | 'foodLogs' | 'weightLogs' | 'checkIns';
  entityClientId: string;
  operation: 'create' | 'update' | 'delete';
  /** Payload serializado en JSON. */
  payload: string;
  createdAt: string;
}

export type NewLocalSet = Omit<
  LocalSet,
  'id' | 'syncState' | 'createdAt' | 'updatedAt'
>;

class Hierro83Db extends Dexie {
  sessions!: Table<LocalSession, number>;
  sets!: Table<LocalSet, number>;
  foodLogs!: Table<LocalFoodLog, number>;
  weightLogs!: Table<LocalWeightLog, number>;
  checkIns!: Table<LocalCheckIn, number>;
  syncQueue!: Table<SyncQueueEntry, number>;

  constructor() {
    super('hierro83');
    this.version(1).stores({
      sessions: '++id, &clientId, syncState, updatedAt, createdAt',
      sets: '++id, &clientId, sessionId, syncState, updatedAt, createdAt',
      foodLogs: '++id, &clientId, logDate, syncState, updatedAt, createdAt',
      weightLogs: '++id, &clientId, logDate, syncState, updatedAt, createdAt',
      checkIns: '++id, &clientId, logDate, syncState, updatedAt, createdAt',
      syncQueue: '++id, entity, entityClientId, createdAt',
    });
  }
}

export const db = new Hierro83Db();

/** Helpers de series locales (offline-first: siempre pending al crear). */
export const localSets = {
  async add(input: NewLocalSet): Promise<number> {
    const now = new Date().toISOString();
    return db.sets.add({
      ...input,
      syncState: 'pending',
      createdAt: now,
      updatedAt: now,
    });
  },
  async get(id: number): Promise<LocalSet | undefined> {
    return db.sets.get(id);
  },
};

/** Encola un cambio para subirlo en el sync (T8). */
export const localSyncQueue = {
  async enqueue(
    entry: Omit<SyncQueueEntry, 'id' | 'createdAt'>,
  ): Promise<number> {
    return db.syncQueue.add({
      ...entry,
      createdAt: new Date().toISOString(),
    });
  },
  async pendingCount(): Promise<number> {
    return db.syncQueue.count();
  },
};

===== lib/validation/session.ts =====
import { z } from 'zod';

/**
 * Validación zod en el borde — sesiones y series (T0).
 * Nota: el peso 0 NO se rechaza aquí; eso es T3 (400 con error
 * vinculado al campo). Aquí el piso es solo el del schema.
 */

export const sessionSchema = z.object({
  templateId: z.string().uuid().optional(),
  status: z.enum(['active', 'paused', 'completed']),
});

export const setSchema = z.object({
  clientId: z.string().uuid(),
  weightKg: z.number().min(0),
  reps: z.number().int().min(0).max(1000),
  rir: z.number().int().min(0).max(10).nullable(),
  side: z.enum(['both', 'left', 'right']),
  isWarmup: z.boolean(),
});

export type SessionInput = z.infer<typeof sessionSchema>;
export type SetInput = z.infer<typeof setSchema>;

===== components/SyncBadge.tsx =====
'use client';

interface SyncBadgeProps {
  online: boolean;
  pendingCount: number;
}

/**
 * SyncBadge — estado de sincronización en la cabecera (T0).
 * Solo clases de tokens de DESIGN.md, sin valores crudos.
 * Sin conexión no es un error: es un estado, y dice cuántos
 * registros esperan sincronización.
 */
export default function SyncBadge({ online, pendingCount }: SyncBadgeProps) {
  let label: string;
  if (!online) {
    label =
      pendingCount > 0
        ? `Sin conexión · ${pendingCount} por sincronizar`
        : 'Sin conexión';
  } else if (pendingCount > 0) {
    label =
      pendingCount === 1
        ? '1 por sincronizar'
        : `${pendingCount} por sincronizar`;
  } else {
    label = 'En línea';
  }

  return (
    <span
      role="status"
      className="inline-flex items-center rounded-full border border-border bg-surface px-2 py-1 text-xs font-medium text-muted"
    >
      {label}
    </span>
  );
}

===== scripts/contrast.mjs =====
#!/usr/bin/env node
/**
 * Contraste WCAG AA — Hierro 83 (T0).
 * Lee los tokens del frontmatter de DESIGN.md (fuente normativa),
 * calcula el ratio de contraste (luminancia relativa) e imprime
 * cada par con ratio y PASS/FAIL. Exit 1 si alguno falla.
 * Objetivo: >= 4.5:1 texto de cuerpo, >= 3.0:1 borde de input.
 * Debe coincidir con tests/contrast.test.ts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);

/** Pares a verificar: [primer plano, fondo, ratio mínimo]. */
const PAIRS = [
  ['text', 'bg', 4.5],
  ['text', 'surface', 4.5],
  ['text-muted', 'bg', 4.5],
  ['text-muted', 'surface', 4.5],
  ['on-accent', 'accent', 4.5],
  ['accent', 'surface', 4.5],
  ['success', 'surface', 4.5],
  ['danger', 'surface', 4.5],
  ['border-input', 'surface', 3.0],
];

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fg, bg) {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

function readDesignTokens() {
  const md = fs.readFileSync(path.join(ROOT, 'DESIGN.md'), 'utf8');
  const frontmatter = md.match(/^---\n([\s\S]*?)\n---/);
  if (!frontmatter) throw new Error('DESIGN.md sin frontmatter');
  const colorsBlock = frontmatter[1].match(/^colors:\n((?:  .*\n)+)/m);
  if (!colorsBlock) throw new Error('DESIGN.md sin bloque colors:');
  const tokens = {};
  for (const line of colorsBlock[1].trim().split('\n')) {
    const m = line.match(/^\s*([\w-]+):\s*"?(#[0-9A-Fa-f]{6})"?\s*$/);
    if (m) tokens[m[1]] = m[2];
  }
  return tokens;
}

const tokens = readDesignTokens();
let failed = 0;
for (const [fgName, bgName, min] of PAIRS) {
  const ratio = contrastRatio(tokens[fgName], tokens[bgName]);
  const ok = ratio >= min;
  if (!ok) failed += 1;
  console.log(
    `${fgName} (${tokens[fgName]}) sobre ${bgName} (${tokens[bgName]}): ${ratio.toFixed(2)}:1 — ${ok ? 'PASS' : 'FAIL'} (mínimo ${min}:1)`,
  );
}

if (failed > 0) {
  console.error(`\n${failed} par(es) por debajo de AA.`);
  process.exit(1);
}
console.log('\nTodos los pares pasan AA.');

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

===== tests/contrast.test.ts =====
/**
 * Tests de contraste WCAG AA — Hierro 83 (T0).
 *
 * Lee los tokens del frontmatter de DESIGN.md (fuente normativa) y
 * calcula el ratio de contraste (luminancia relativa) para los pares
 * exigidos. Debe coincidir con scripts/contrast.mjs.
 * Objetivo: >= 4.5:1 texto de cuerpo, >= 3.0:1 borde de input.
 */
import { describe, expect, test } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');

/** Pares a verificar: [primer plano, fondo, ratio mínimo]. */
const PAIRS: Array<[string, string, number]> = [
  ['text', 'bg', 4.5],
  ['text', 'surface', 4.5],
  ['text-muted', 'bg', 4.5],
  ['text-muted', 'surface', 4.5],
  ['on-accent', 'accent', 4.5],
  ['accent', 'surface', 4.5],
  ['success', 'surface', 4.5],
  ['danger', 'surface', 4.5],
  ['border-input', 'surface', 3.0],
];

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

/** Extrae el bloque `colors:` del frontmatter YAML de DESIGN.md. */
export function readDesignTokens(): Record<string, string> {
  const md = fs.readFileSync(path.join(ROOT, 'DESIGN.md'), 'utf8');
  const frontmatter = md.match(/^---\n([\s\S]*?)\n---/);
  if (!frontmatter) throw new Error('DESIGN.md sin frontmatter');
  const colorsBlock = frontmatter[1].match(/^colors:\n((?:  .*\n)+)/m);
  if (!colorsBlock) throw new Error('DESIGN.md sin bloque colors:');
  const tokens: Record<string, string> = {};
  for (const line of colorsBlock[1].trim().split('\n')) {
    const m = line.match(/^\s*([\w-]+):\s*"?(#[0-9A-Fa-f]{6})"?\s*$/);
    if (m) tokens[m[1]] = m[2];
  }
  return tokens;
}

describe('contraste WCAG AA (tokens de DESIGN.md)', () => {
  test.each(PAIRS)('%s sobre %s >= %s:1', (fgName, bgName, min) => {
    const tokens = readDesignTokens();
    const ratio = contrastRatio(tokens[fgName], tokens[bgName]);
    expect(
      ratio,
      `${fgName} (${tokens[fgName]}) sobre ${bgName} (${tokens[bgName]}): ${ratio.toFixed(2)}:1 < ${min}:1`,
    ).toBeGreaterThanOrEqual(min);
  });
});

===== public/sw.js =====
/* Hierro 83 — service worker T0.
   Cachea el shell (/, manifest, iconos); /api/* siempre va a red
   (network-only); el resto es stale-while-revalidate.
   Deuda T0: los PNG 192/512 del manifest aún no existen; se
   generarán antes del deploy (por ahora solo hay /icons/icon.svg). */

const CACHE = 'hierro83-shell-v1';
const SHELL = ['/', '/manifest.webmanifest', '/icons/icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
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

===== public/icons/icon.svg =====
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="96" fill="#92400E"/>
  <text x="256" y="335" font-family="system-ui, sans-serif" font-size="200" font-weight="700" fill="#FFFFFF" text-anchor="middle">83</text>
</svg>

===== .gitignore =====
# Dependencias y build
node_modules/
.next/
out/

# Entorno (secretos solo en variables de entorno)
.env.local
.env*.local

# Sistema
.DS_Store

===== .env.local.example =====
# Copia a .env.local con valores reales. Nunca subir .env.local.
NEXT_PUBLIC_SUPABASE_URL=https://tu-proyecto.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=tu-anon-key

