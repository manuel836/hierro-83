'use client';

'use client';

import { Apple, ChartLine, Dumbbell, House, Settings } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/hoy', label: 'Hoy', Icon: House, also: [] },
  {
    href: '/entreno',
    label: 'Entreno',
    Icon: Dumbbell,
    also: ['/programas', '/ejercicios', '/historial'],
  },
  { href: '/nutricion', label: 'Nutrición', Icon: Apple, also: [] },
  { href: '/progreso', label: 'Progreso', Icon: ChartLine, also: [] },
  { href: '/ajustes', label: 'Ajustes', Icon: Settings, also: [] },
];

/** TabBar — menú inferior flotante, al alcance del pulgar. */
export default function TabBar() {
  const pathname = usePathname();
  if (pathname === '/entrar') return null;
  const inside = (base: string) =>
    pathname === base || pathname.startsWith(`${base}/`);
  return (
    <nav
      aria-label="Principal"
      className="safe-bottom pointer-events-none fixed inset-x-0 bottom-0 z-10 bg-gradient-to-t from-bg via-bg to-transparent px-3 pt-6"
    >
      <ul className="pointer-events-auto mx-auto mb-3 flex h-16 max-w-md items-center rounded-lg border border-border bg-surface px-1 shadow-lg">
        {TABS.map(({ href, label, Icon, also }) => {
          const active = [href, ...also].some(inside);
          return (
            <li key={href} className="min-w-0 flex-1">
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                className={`flex h-14 flex-col items-center justify-center gap-0.5 rounded-md text-xs ${
                  active
                    ? 'bg-accent-soft font-semibold text-accent'
                    : 'font-medium text-muted'
                }`}
              >
                <Icon aria-hidden="true" className="h-5 w-5" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
