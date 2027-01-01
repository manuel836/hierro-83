import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

const ROUND = 'flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-surface-muted text-text';

interface BackProps {
  /** A dónde regresa, dicho: «Volver a Entreno». */
  label: string;
  href?: string;
  /** En lugar de `href`, si antes hay algo que hacer o preguntar. */
  onBack?: () => void;
}

/** El único botón de regresar de la app. Va junto al título o, si ese llega después, solo. */
export default function BackButton({ label, href, onBack }: BackProps) {
  const arrow = <ArrowLeft aria-hidden="true" className="h-5 w-5" />;
  return href ? (
    <Link href={href} aria-label={label} className={ROUND}>
      {arrow}
    </Link>
  ) : (
    <button type="button" aria-label={label} onClick={onBack} className={ROUND}>
      {arrow}
    </button>
  );
}

/** El botón y el título de la pantalla en un renglón. */
export function TitleBar({ children, ...back }: BackProps & { children: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <BackButton {...back} />
      <h1 className="min-w-0 break-words text-3xl font-extrabold text-text">{children}</h1>
    </div>
  );
}
