import type { ReactNode } from 'react';
import { dayName, listText, weekday } from '../../lib/kitchen/text';
import type { Kitchen, Step } from '../../lib/kitchen/types';
import { CARD, HEADING } from './styles';

/** El repaso de media semana, si algo no se puede congelar: qué día, para cuándo y qué se cuece. */
export default function Again({ kitchen: { midweek, boxes }, today, children }: { kitchen: Kitchen; today: string; children: (steps: Step[]) => ReactNode }) {
  if (!midweek) return null;
  const days = [...new Set(boxes.filter(({ later, store }) => later.length > 0 || store === 'midweek').map(({ date }) => date))].sort();
  return (
    <section aria-label="Repaso" className={CARD}>
      <h2 className={HEADING}>
        {midweek.date === today
          ? 'Hoy toca un repaso'
          : midweek.date < today
            ? `Te falta el repaso del ${weekday(midweek.date)}`
            : `${dayName(midweek.date)}: un repaso corto`}
      </h2>
      <p className="text-sm text-muted">
        Congelado no queda bien. Se cuece ese día y se guarda en el refri para el {listText(days.map(weekday))}.
      </p>
      {children(midweek.steps)}
    </section>
  );
}
