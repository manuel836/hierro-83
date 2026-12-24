import type { NutritionTarget } from '../../lib/foods/store';
import { handPortions } from '../../lib/nutriplan/plan';
import type { EatingMethod } from '../../lib/nutriplan/types';

interface PortionGuideProps {
  target: NutritionTarget;
  method: EatingMethod;
  /** false al ver otro día. */
  isToday: boolean;
}

/** Las porciones del día con la mano como medida, sin calorías ni gramos. */
export default function PortionGuide({ target, method, isToday }: PortionGuideProps) {
  const portions = handPortions(target, method);
  const rows = [
    { label: 'Proteína', n: portions.protein, one: 'palma', many: 'palmas' },
    { label: 'Carbohidrato', n: portions.carbs, one: 'puño', many: 'puños' },
    { label: 'Grasa', n: portions.fat, one: 'pulgar', many: 'pulgares' },
    { label: 'Verdura', n: portions.vegetables, one: 'puño', many: 'puños' },
  ];
  return (
    <section aria-label="Porciones del día" className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4">
      <h2 className="text-lg font-bold text-text">{isToday ? 'Tus porciones de hoy' : 'Tus porciones del día'}</h2>
      <dl className="grid grid-cols-2 gap-2">
        {rows.map((row) => (
          <div key={row.label} className="flex flex-col rounded-md bg-surface-muted p-3">
            <dt className="text-sm text-muted">{row.label}</dt>
            <dd className="text-base text-text">
              <span className="numeric text-2xl">{row.n}</span> {row.n === 1 ? row.one : row.many}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-muted">
        Mide con tu mano: la palma es un trozo de carne, pescado o tofu de su tamaño y grosor; el puño,
        cereal, frijoles, fruta o verdura; el pulgar, aceite, crema o nueces.
      </p>
    </section>
  );
}
