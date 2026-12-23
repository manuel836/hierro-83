'use client';

import { Apple, ChartLine, Dumbbell, Settings } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/entreno', label: 'Entreno', Icon: Dumbbell },
  { href: '/nutricion', label: 'Nutrición', Icon: Apple },
  { href: '/progreso', label: 'Progreso', Icon: ChartLine },
  { href: '/ajustes', label: 'Ajustes', Icon: Settings },
];

/**
 * TabBar — menú inferior fijo de 56 px (DESIGN.md, Layout). La pestaña
 * «Hoy» se añadirá cuando exista su página (v1.5).
 */
export default function TabBar() {
  const pathname = usePathname();
  if (pathname === '/entrar') return null;
  return (
    <nav
      aria-label="Principal"
      className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="mx-auto flex h-14 max-w-md">
        {TABS.map(({ href, label, Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <li key={href} className="flex-1">
              <Link
                href={href}
                aria-current={active ? 'page' : undefined}
                className={`flex h-full flex-col items-center justify-center gap-0.5 text-xs ${
                  active ? 'font-semibold text-accent' : 'font-medium text-muted'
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
