import type { Metadata, Viewport } from 'next';
import { Archivo, Inter } from 'next/font/google';
import Link from 'next/link';
import AccountLink from '../components/AccountLink';
import AutoBackup from '../components/backup/AutoBackup';
import SyncBadgeLive from '../components/SyncBadgeLive';
import TabBar from '../components/TabBar';
import { BOOT_SCRIPT } from '../lib/theme';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
});
const archivo = Archivo({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-archivo',
});

export const metadata: Metadata = {
  title: 'Hierro 83',
  description:
    'Tu entreno, tu comida y tu progreso, también sin cobertura.',
  manifest: '/manifest.webmanifest',
};

export const viewport: Viewport = {
  // Iguales al token --color-bg de cada tema. Van en rgb() porque
  // theme-color no acepta var() y el hex solo vive en globals.css.
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: 'rgb(244, 244, 246)' },
    { media: '(prefers-color-scheme: dark)', color: 'rgb(12, 12, 15)' },
  ],
  // Da acceso a env(safe-area-inset-*) para no quedar bajo la barra
  // de inicio del iPhone.
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    // El script del tema cambia un atributo de <html> antes de hidratar.
    <html
      lang="es"
      className={`${inter.variable} ${archivo.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
      </head>
      <body>
        <header className="sticky top-0 z-10 bg-bg pt-[env(safe-area-inset-top)]">
          <div className="mx-auto flex h-14 max-w-md items-center justify-between gap-3 px-4">
            <Link href="/hoy" className="flex h-12 items-center gap-2">
              <span
                aria-hidden="true"
                className="numeric flex h-8 w-8 items-center justify-center rounded-sm bg-accent text-sm text-on-accent"
              >
                83
              </span>
              <span className="font-display text-base font-bold">Hierro 83</span>
            </Link>
            <div className="flex items-center gap-3">
              <SyncBadgeLive />
              <AccountLink />
            </div>
          </div>
        </header>
        {/* Cada página trae su <main> y su margen; abajo queda libre
            el alto del menú. */}
        <div className="mx-auto max-w-3xl pb-32">{children}</div>
        <TabBar />
        <AutoBackup />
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
