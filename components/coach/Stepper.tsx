import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react';
import type { ReactNode } from 'react';

const BUTTON =
  'flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-surface-muted text-text disabled:opacity-40';

/** − y + alrededor de lo que se esté contando. */
export default function Stepper({
  label,
  less,
  more,
  onLess,
  onMore,
  arrows,
  children,
}: {
  label: string;
  /** Nombres de los botones. */
  less: string;
  more: string;
  /** Sin función, el botón se apaga. */
  onLess?: () => void;
  onMore?: () => void;
  /** Para pasar de uno a otro, no para sumar. */
  arrows?: boolean;
  children: ReactNode;
}) {
  const [Less, More] = arrows ? [ChevronLeft, ChevronRight] : [Minus, Plus];
  return (
    <div role="group" aria-label={label} className="flex items-center gap-2">
      <button type="button" aria-label={less} disabled={!onLess} onClick={onLess} className={BUTTON}>
        <Less aria-hidden="true" className="h-5 w-5" />
      </button>
      <div className="min-w-0 flex-1 text-center text-base font-semibold tabular-nums text-text">{children}</div>
      <button type="button" aria-label={more} disabled={!onMore} onClick={onMore} className={BUTTON}>
        <More aria-hidden="true" className="h-5 w-5" />
      </button>
    </div>
  );
}
