'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

/**
 * AccountLink — enlace a /entrar en la cabecera cuando no hay
 * sesión. Solo aparece con un 401 real: sin conexión o con un
 * fallo del servidor no se afirma que la sesión se perdió.
 */
export default function AccountLink() {
  const pathname = usePathname();
  const [signedOut, setSignedOut] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/me')
      .then((res) => {
        if (!cancelled) setSignedOut(res.status === 401);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  if (!signedOut || pathname === '/entrar') return null;
  return (
    <Link
      href="/entrar"
      className="flex h-12 items-center text-sm font-semibold text-accent"
    >
      Entrar
    </Link>
  );
}
