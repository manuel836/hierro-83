import type { ReactNode } from 'react';
import { dayName, listText, spanText, weekday } from '../../lib/kitchen/text';
import type { Kitchen } from '../../lib/kitchen/types';
import Check from './Check';
import Head, { listed } from './Head';
import { DAY, GROUP } from './styles';

interface PackListProps {
  kitchen: Kitchen;
  /** Lo marcado; sin `onToggle`, solo se lee. */
  done?: Record<string, number>;
  onToggle?: (id: string) => void;
}

/** Qué se pone en cada recipiente y dónde se guarda, por día; al final, lo que se comparte y el pescado. */
export default function PackList({ kitchen: { day, boxes, fish, midweek }, done = {}, onToggle }: PackListProps) {
  // Lo del repaso todavía no existe: se guarda ese día.
  const meals = boxes.filter(({ meal, store }) => meal && store !== 'midweek');
  const shared = boxes.filter(({ meal, store }) => !meal && store !== 'midweek');

  const row = (id: string, content: ReactNode) => (
    <li key={id}>
      {onToggle ? (
        <Check done={!!done[id]} onToggle={() => onToggle(id)}>
          {content}
        </Check>
      ) : (
        <div className="flex flex-col gap-1 break-words py-3">{content}</div>
      )}
    </li>
  );

  return (
    <div className="flex flex-col gap-3">
      {[...new Set(meals.map(({ date }) => date))].map((date) => (
        <section key={date} aria-label={dayName(date)} className={GROUP}>
          <h3 className={DAY}>{dayName(date)}</h3>
          <ul className="divide-y divide-border">
            {meals
              .filter((box) => box.date === date)
              .map(({ id, meal, foods, later, fresh, store }) =>
                row(
                  id,
                  <>
                    <Head store={store}>{meal!.label}</Head>
                    <span className="text-base text-text">{listed(foods)}</span>
                    {later.length > 0 && (
                      <span className="text-sm text-muted">
                        Al servir le pones lo que cueces el {weekday(midweek!.date)}: {listed(later)}
                      </span>
                    )}
                    {date === day && fresh.length > 0 && <span className="text-sm text-muted">Al servir: {listed(fresh)}</span>}
                  </>,
                ),
              )}
          </ul>
        </section>
      ))}
      {shared.length > 0 && (
        <section aria-label="Para varias comidas" className={GROUP}>
          <h3 className={DAY}>Para varias comidas</h3>
          <ul className="divide-y divide-border">
            {shared.map((box) =>
              row(
                box.id,
                <>
                  <Head store={box.store}>{box.foods[0].name}</Head>
                  <span className="text-base text-text">
                    {box.foods[0].measure}, {spanText(box)}.
                  </span>
                </>,
              ),
            )}
          </ul>
        </section>
      )}
      {fish.length > 0 && (
        <section aria-label="Crudo, en porciones" className={GROUP}>
          <h3 className={DAY}>Crudo, en porciones</h3>
          <p className="text-sm text-muted">Se cuece el día que toca:</p>
          <ul className="flex flex-col gap-1 pt-1">
            {fish.map(({ slug, name, how }) => (
              <li key={slug} className="text-sm text-text">
                <strong className="font-semibold">{name}:</strong> {how}
              </li>
            ))}
          </ul>
          <ul className="divide-y divide-border">
            {fish.flatMap(({ slug, name, portions }) =>
              (['fridge', 'freezer'] as const).map((store) => {
                const here = portions.filter((one) => one.store === store);
                return (
                  here.length > 0 &&
                  row(
                    `${slug} ${store}`,
                    <>
                      <Head store={store}>{name}</Head>
                      <span className="text-base text-text">
                        {listText(here.map(({ amount, date }) => `${amount} para el ${weekday(date)}`))}.
                      </span>
                    </>,
                  )
                );
              }),
            )}
          </ul>
        </section>
      )}
    </div>
  );
}
