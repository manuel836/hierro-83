interface ProgressRingProps {
  /** De 0 a 1; por encima de 1 se dibuja lleno. */
  value: number;
  label: string;
  children: React.ReactNode;
}

const RADIUS = 42;
const LENGTH = 2 * Math.PI * RADIUS;

/** Anillo de avance con su cifra dentro. El dato siempre va en texto. */
export default function ProgressRing({ value, label, children }: ProgressRingProps) {
  const filled = Math.min(1, Math.max(0, value));
  return (
    <div role="img" aria-label={label} className="relative h-28 w-28 shrink-0">
      <svg viewBox="0 0 100 100" aria-hidden="true" className="h-full w-full -rotate-90">
        <circle cx="50" cy="50" r={RADIUS} fill="none" strokeWidth="9" className="stroke-surface-muted" />
        {filled > 0 && (
          <circle
            cx="50"
            cy="50"
            r={RADIUS}
            fill="none"
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={`${filled * LENGTH} ${LENGTH}`}
            className="stroke-accent"
          />
        )}
      </svg>
      <div
        aria-hidden="true"
        className="absolute inset-0 flex flex-col items-center justify-center text-center"
      >
        {children}
      </div>
    </div>
  );
}
