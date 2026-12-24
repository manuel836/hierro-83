interface SliderProps {
  label: string;
  /** El valor como se lee. */
  text: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}

/** Control en un renglón: nombre, barra y valor. */
export default function Slider(props: SliderProps) {
  const { label, text, value, min, max, step, disabled, onChange } = props;
  return (
    <label className="flex min-w-0 items-center gap-2 text-sm font-semibold text-text">
      <span className="w-[4.25rem] shrink-0">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-valuetext={text}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-11 min-w-0 flex-1 bg-transparent accent-accent disabled:opacity-50"
      />
      {/* Ancho fijo: si cambiara, la barra bailaría bajo el dedo. */}
      <span className="w-14 shrink-0 text-right tabular-nums">{text}</span>
    </label>
  );
}
