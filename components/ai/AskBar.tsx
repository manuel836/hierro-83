import { MessageCircleQuestion } from 'lucide-react';
import Link from 'next/link';
import PhotoButton from './PhotoButton';

/** Entrada de Hoy: preguntar, contar lo que comió o mandar una foto. */
export default function AskBar() {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-border bg-surface p-2">
      <Link
        href="/dudas"
        className="flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-md border border-border-input px-3 py-1"
      >
        <MessageCircleQuestion aria-hidden="true" className="h-5 w-5 shrink-0 text-accent" />
        <span className="min-w-0 text-sm text-muted">Pregunta o cuenta qué comiste</span>
      </Link>
      <PhotoButton label="Foto de tu comida" />
    </div>
  );
}
