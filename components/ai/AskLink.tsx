'use client';

import { ChevronRight, MessageCircleQuestion } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

/**
 * Entrada a /dudas, con ejemplos según de dónde se llega. Pesa y siempre necesita internet: no se
 * baja por adelantado, sino al poner el dedo, antes de soltarlo.
 */
export default function AskLink({ from }: { from: 'entreno' | 'comida' }) {
  const router = useRouter();
  const href = `/dudas?desde=${from}`;
  return (
    <Link
      href={href}
      prefetch={false}
      onPointerDown={() => router.prefetch(href)}
      className="flex min-h-14 w-full items-center gap-3 rounded-md border border-border bg-surface px-4"
    >
      <MessageCircleQuestion aria-hidden="true" className="h-5 w-5 shrink-0 text-accent" />
      <span className="min-w-0 flex-1 text-base font-semibold text-text">Pregunta una duda</span>
      <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted" />
    </Link>
  );
}
