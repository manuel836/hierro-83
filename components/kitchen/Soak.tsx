import { dayName, listText } from '../../lib/kitchen/text';
import type { Kitchen } from '../../lib/kitchen/types';
import { addDays } from '../../lib/stats/calendar';
import { CARD, HEADING } from './styles';

/** Lo que hay que dejar en agua desde la noche anterior, o qué hacer si se olvidó. */
export default function Soak({ kitchen: { soak, day }, today }: { kitchen: Kitchen; today: string }) {
  if (!soak.length) return null;
  const what = listText(soak.map(({ raw }) => raw));
  const night = addDays(day, -1);
  const late = day === today;
  return (
    <section aria-label="Remojo" className={`${CARD} flex flex-col gap-1`}>
      <h2 className={HEADING}>{late ? '¿Ya lo remojaste?' : night === today ? 'Esta noche' : `${dayName(night)} en la noche`}</h2>
      <p className="text-base text-text">{late ? `Debió pasar la noche en agua: ${what}.` : `Deja en bastante agua ${what}.`}</p>
      <p className="text-sm text-muted">
        {late ? 'Si no, remójalo ahora al menos 5 horas y cuécelo al final.' : 'Necesita al menos 5 horas.'}
      </p>
    </section>
  );
}
