import { dayName, listText, spanText, thawText } from '../../lib/kitchen/text';
import type { Kitchen } from '../../lib/kitchen/types';
import { restOfWeek } from '../../lib/kitchen/week';
import Head, { listed } from './Head';
import { DAY, GROUP } from './styles';

/** Lo que queda de la semana: qué pasar al refri la noche anterior y qué ponerle a cada plato al servir. */
export default function WeekList({ kitchen, today }: { kitchen: Kitchen; today: string }) {
  const { days, shared, fish } = restOfWeek(kitchen, today);
  return (
    <div className="flex flex-col gap-3">
      {days.map(({ date, thaw, meals }) => (
        <section key={date} aria-label={dayName(date)} className={GROUP}>
          <h3 className={DAY}>{date === today ? 'Hoy' : dayName(date)}</h3>
          {thaw.length > 0 && (
            <p className="text-base font-semibold text-text">
              {thawText(date, today)}: {listText(thaw)}.
            </p>
          )}
          <ul className="divide-y divide-border">
            {meals.map(({ id, meal, later, fresh, store }) => (
              <li key={id} className="flex flex-col gap-1 break-words py-3">
                <Head store={store}>
                  {meal!.label}: {meal!.title}
                </Head>
                {later.length + fresh.length > 0 && <span className="text-base text-text">Al servir: {listed([...later, ...fresh])}</span>}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {fish.map(({ slug, name, how }) => (
        <p key={slug} className={`${GROUP} text-base text-text`}>
          <strong className="font-semibold">{name}:</strong> {how}
        </p>
      ))}
      {shared.length > 0 && (
        <section aria-label="Para varias comidas" className={GROUP}>
          <h3 className={DAY}>Para varias comidas</h3>
          <ul className="divide-y divide-border">
            {shared.map((box) => (
              <li key={box.id} className="flex flex-col gap-1 break-words py-3">
                <Head store={box.store}>{box.foods[0].name}</Head>
                <span className="text-base text-text first-letter:uppercase">{spanText(box)}.</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
