'use client';

import { Check } from 'lucide-react';
import type { Good } from '../../lib/market/goods';
import { amountText } from '../../lib/market/needs';
import type { Choice, Need } from '../../lib/market/types';
import { offerLine, pesos } from '../../lib/market/week';
import GoodPhoto from './GoodPhoto';

interface GoodRowProps {
  good: Good;
  need: Need;
  choice: Choice | undefined;
  /** Ya está en el carrito. */
  done: boolean;
  onDone: () => void;
  onOpen: () => void;
}

/** Renglón de la lista: la foto, que es la casilla del carrito, qué y cuánto, y cuánto cuesta. */
export default function GoodRow({ good, need, choice, done, onDone, onOpen }: GoodRowProps) {
  const detail = choice && offerLine(choice);
  const struck = done ? 'line-through' : '';

  return (
    <li className="flex items-stretch gap-2">
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={`${good.name} en el carrito`}
        onClick={onDone}
        className="flex w-14 shrink-0 items-center justify-center py-1"
      >
        <span aria-hidden="true" className="relative block h-14 w-14">
          <GoodPhoto id={good.id} className={`h-14 w-14 ${done ? 'opacity-50' : ''}`} />
          {/* Encima de la foto y sin atenuarse: es lo que dice si ya está. */}
          <span
            className={`absolute bottom-0 right-0 flex h-6 w-6 items-center justify-center rounded-sm border-2 ${
              done ? 'border-accent bg-accent text-on-accent' : 'border-border-input bg-surface'
            }`}
          >
            {done && <Check className="h-4 w-4" />}
          </span>
        </span>
      </button>
      <button
        type="button"
        onClick={onOpen}
        className={`flex min-h-14 min-w-0 flex-1 items-center gap-2 py-2 text-left ${done ? 'opacity-50' : ''}`}
      >
        <span className="min-w-0 flex-1 break-words">
          <span className={`block text-base font-semibold text-text ${struck}`}>{good.name}</span>
          <span className={`numeric block text-sm text-text ${struck}`}>{amountText(need)}</span>
          {detail && <span className="block text-sm text-muted">{detail}</span>}
        </span>
        <span className={`numeric min-w-[3.5rem] shrink-0 text-right text-base text-text ${struck}`}>
          {choice && pesos(choice.cost)}
        </span>
      </button>
    </li>
  );
}
