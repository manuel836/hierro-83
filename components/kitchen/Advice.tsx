import { KITCHEN_EVIDENCE, KITCHEN_REASONS } from '../../lib/kitchen/evidence';
import ReasonList from '../planner/ReasonList';
import { CARD, HEADING, SUMMARY } from './styles';

export const KEEP = [
  'Al refri antes de 2 horas; si hace mucho calor, antes de 1. El arroz, siempre antes de 1.',
  'En recipientes bajitos, de menos de 8 centímetros, y tapados flojo hasta que se enfríe.',
  'Al congelador, con un dedo de espacio libre y escrito qué es y para qué día.',
];
export const EAT = [
  'Hasta que humee parejo: 74\u00a0°C al centro.',
  'Si se te olvidó descongelarlo, caliéntalo congelado. Es seguro, solo tarda más.',
];

/** De dónde sale cada regla. */
export function Sources() {
  return (
    <details className={`${CARD} py-1`}>
      <summary className={SUMMARY}>De dónde salen estas reglas</summary>
      <ReasonList reasons={KITCHEN_REASONS} studies={KITCHEN_EVIDENCE} />
    </details>
  );
}

export default function Advice({ title, tips }: { title: string; tips: readonly string[] }) {
  return (
    <section aria-label={title} className={`${CARD} flex flex-col gap-2`}>
      <h2 className={HEADING}>{title}</h2>
      <ul className="flex list-disc flex-col gap-2 pl-5 text-base text-text marker:text-muted">
        {tips.map((text) => (
          <li key={text}>{text}</li>
        ))}
      </ul>
    </section>
  );
}
