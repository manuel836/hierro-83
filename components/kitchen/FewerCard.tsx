import type { Swap } from '../../lib/kitchen/fewer';
import { dayName, duration } from '../../lib/kitchen/text';
import type { Kitchen } from '../../lib/kitchen/types';
import { count } from '../../lib/format';
import { SECONDARY } from '../technique/styles';
import { CARD, HEADING } from './styles';

interface FewerCardProps {
  swaps: Swap[];
  /** Cómo está y cómo quedaría. */
  now: Kitchen;
  then: Kitchen;
  onApply: () => void;
}

/** Lo que sale en una sola comida se puede cambiar por algo que ya se va a cocer. */
export default function FewerCard({ swaps, now, then, onApply }: FewerCardProps) {
  const sooner = now.minutes.total - then.minutes.total;
  const lighter = now.minutes.hands - then.minutes.hands;
  const saves = sooner >= lighter ? `Acabas unos ${duration(sooner)} antes` : `Trabajas unos ${duration(lighter)} menos`;
  return (
    <section aria-labelledby="menos" className={`${CARD} flex flex-col gap-3`}>
      <div className="flex flex-col gap-1">
        <h2 id="menos" className={HEADING}>
          Cocina {count(swaps.length, 'cosa', 'cosas')} menos
        </h2>
        <p className="text-base text-text">
          {saves} si cambias lo que sale una sola vez por algo que ya vas a cocer. Tu día sigue cuadrando.
        </p>
      </div>
      <ul className="flex flex-col gap-2">
        {swaps.map(({ date, slot, label, fromName, toName }) => (
          <li key={`${date} ${slot} ${fromName}`} className="break-words text-base text-text">
            <span className="block text-sm text-muted">
              {dayName(date)}, {label.toLowerCase()}
            </span>
            {fromName} por <strong className="font-semibold">{toName}</strong>
          </li>
        ))}
      </ul>
      <button type="button" onClick={onApply} className={SECONDARY}>
        Cambiar mi menú
      </button>
      <p className="text-sm text-muted">También cambia tu lista del súper: hazlo antes de comprar.</p>
    </section>
  );
}
