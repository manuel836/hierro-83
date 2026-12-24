import { ChevronRight, MessageCircleQuestion } from 'lucide-react';
import Link from 'next/link';

/** Entrada a /dudas, con ejemplos según de dónde se llega. */
export default function AskLink({ from }: { from: 'entreno' | 'comida' }) {
  return (
    <Link
      href={`/dudas?desde=${from}`}
      className="flex min-h-14 w-full items-center gap-3 rounded-md border border-border bg-surface px-4"
    >
      <MessageCircleQuestion aria-hidden="true" className="h-5 w-5 shrink-0 text-accent" />
      <span className="min-w-0 flex-1 text-base font-semibold text-text">Pregunta una duda</span>
      <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted" />
    </Link>
  );
}
