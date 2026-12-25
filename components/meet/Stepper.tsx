import { Minus, Plus } from 'lucide-react';
import { STEP_KG } from '../../lib/meet/attempts';
import { num } from '../../lib/format';

const BUTTON =
  'flex h-14 w-14 shrink-0 items-center justify-center rounded-md bg-surface-muted text-text disabled:opacity-40';

/** Un peso con − y +, de 2.5 en 2.5 kg. */
export default function Stepper({
  kg,
  leastKg,
  what,
  big = false,
  onChange,
}: {
  kg: number;
  /** Menos que esto no lo acepta el juez. */
  leastKg: number;
  /** «1.er intento de sentadilla». */
  what: string;
  big?: boolean;
  onChange: (kg: number) => void;
}) {
  return (
    <div role="group" aria-label={what} className="flex items-center justify-between gap-2">
      <button
        type="button"
        aria-label={`Bajar ${num(STEP_KG)} kg`}
        disabled={kg - STEP_KG < leastKg}
        onClick={() => onChange(kg - STEP_KG)}
        className={BUTTON}
      >
        <Minus aria-hidden="true" className="h-6 w-6" />
      </button>
      <output className={`numeric min-w-0 text-center font-extrabold text-text ${big ? 'text-5xl' : 'text-3xl'}`}>
        {num(kg)} <span className="text-lg font-semibold text-muted">kg</span>
      </output>
      <button
        type="button"
        aria-label={`Subir ${num(STEP_KG)} kg`}
        onClick={() => onChange(kg + STEP_KG)}
        className={BUTTON}
      >
        <Plus aria-hidden="true" className="h-6 w-6" />
      </button>
    </div>
  );
}
