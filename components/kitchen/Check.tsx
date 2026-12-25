import { Check as Tick } from 'lucide-react';
import type { ReactNode } from 'react';

interface CheckProps {
  done: boolean;
  onToggle: () => void;
  children: ReactNode;
}

/** Un renglón que se marca entero: con las manos ocupadas, atinarle a una casilla es difícil. */
export default function Check({ done, onToggle, children }: CheckProps) {
  return (
    <button type="button" role="checkbox" aria-checked={done} onClick={onToggle} className="flex min-h-14 w-full items-start gap-3 py-3 text-left">
      <span
        aria-hidden="true"
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border-2 ${done ? 'border-accent bg-accent text-on-accent' : 'border-border-input'}`}
      >
        {done && <Tick className="h-5 w-5" />}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1 break-words">{children}</span>
    </button>
  );
}
