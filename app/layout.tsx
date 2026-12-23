import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import AccountLink from '../components/AccountLink';
import SyncBadgeLive from '../components/SyncBadgeLive';
import TabBar from '../components/TabBar';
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
    <html lang="es" className={inter.className}>
      <body>
        <header className="sticky top-0 z-10 border-b border-border bg-surface">
          <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4">
            <span className="text-lg font-bold">Hierro 83</span>
            {/* T8: conectado a navigator.onLine y al contador
                real de pendientes de Dexie; sincroniza al volver
                la conexión. */}
            <div className="flex items-center gap-3">
              <SyncBadgeLive />
              <AccountLink />
            </div>
          </div>
        </header>
        {/* Cada página trae su <main> y su margen; abajo queda libre
            el alto del menú. */}
        <div className="mx-auto max-w-3xl pb-24">{children}</div>
        <TabBar />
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
