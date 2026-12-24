import { ChevronDown } from 'lucide-react';
import type { TargetsByDay } from '../../lib/foods/store';
import { num } from '../../lib/format';
import { NUTRI_EVIDENCE } from '../../lib/nutriplan/evidence';
import { aboutKg } from '../../lib/nutriplan/plan';
import type { NutriPlan, NutriReason, SupplementAdvice, Tracking } from '../../lib/nutriplan/types';
import ReasonList from '../planner/ReasonList';

const CARD = 'rounded-lg border border-border bg-surface p-4';

const VERDICTS: Record<SupplementAdvice['verdict'], string> = {
  needed: 'Hace falta',
  useful: 'Sirve',
  optional: 'Opcional',
  skip: 'No hace falta',
};

export const longDate = (date: string, today: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('es-MX', {
    day: 'numeric',
    month: 'long',
    ...(date.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }),
    timeZone: 'UTC',
  });

function weeklyText(kg: number): string {
  if (aboutKg(kg) === 0) return 'Tu peso se quedaría como está.';
  return `${kg < 0 ? 'Bajarías' : 'Subirías'} unos ${num(aboutKg(kg))} kg por semana.`;
}

/** Proteína y, si cuenta todo, carbohidrato y grasa. */
function macroList(t: TargetsByDay['default'], tracking: Tracking): [string, number][] {
  const protein: [string, number] = ['proteína', t.proteinG];
  return tracking === 'macros'
    ? [protein, ['carbohidrato', t.carbsG], ['grasa', t.fatG]]
    : [protein];
}

function Numbers({ plan, tracking }: { plan: NutriPlan; tracking: Tracking }) {
  if (tracking === 'portions') {
    const { protein, carbs, fat, vegetables } = plan.portions;
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm text-muted">Al día, con tu mano como medida:</p>
        <dl className="grid grid-cols-2 gap-3">
          {[
            [protein, 'palmas de proteína'],
            [carbs, 'puños de cereal, leguminosa o fruta'],
            [fat, 'pulgares de grasa'],
            [vegetables, 'puños de verdura'],
          ].map(([value, label]) => (
            <div key={label} className="flex flex-col-reverse justify-end">
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="numeric text-3xl text-text">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    );
  }
  const { default: base, training, rest } = plan.targets;
  return (
    <div className="flex flex-col gap-3">
      <p className="flex items-baseline gap-2">
        <span className="numeric text-4xl text-text">{num(base.kcal, 0)}</span>
        <span className="text-sm text-muted">kcal al día</span>
      </p>
      <dl className="flex flex-wrap gap-x-6 gap-y-2">
        {macroList(base, tracking).map(([label, grams]) => (
          <div key={label} className="flex flex-col-reverse justify-end">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="numeric text-2xl text-text">{num(grams, 0)} g</dd>
          </div>
        ))}
      </dl>
      {training.kcal !== rest.kcal && (
        <ul className="flex flex-col gap-1 text-sm text-text">
          {(
            [
              ['Días de entreno', training],
              ['Días de descanso', rest],
            ] as const
          ).map(([label, t]) => (
            <li key={label}>
              <span className="font-semibold">{label}:</span> {num(t.kcal, 0)} kcal
              {macroList(t, tracking)
                .map(([name, grams]) => `, ${name} ${num(grams, 0)} g`)
                .join('')}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Reasons({ title, items }: { title: string; items: NutriReason[] }) {
  if (items.length === 0) return null;
  return (
    <section className={CARD}>
      <h2 className="text-lg font-bold text-text">{title}</h2>
      <ReasonList reasons={items} studies={NUTRI_EVIDENCE} />
    </section>
  );
}

/** Lo que se consulta después: plegado para no alargar la página. */
function Folded({ title, items }: { title: string; items: NutriReason[] }) {
  if (items.length === 0) return null;
  return (
    <details className="group/folded rounded-lg border border-border bg-surface px-4">
      <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-text">{title}</h2>
        <span className="flex items-center gap-2 text-sm text-muted">
          {items.length}
          <ChevronDown
            aria-hidden="true"
            className="h-5 w-5 transition-transform group-open/folded:rotate-180"
          />
        </span>
      </summary>
      <ReasonList reasons={items} studies={NUTRI_EVIDENCE} />
    </details>
  );
}

interface PlanDetailsProps {
  plan: NutriPlan;
  tracking: Tracking;
  goalWeightKg: number | null;
  today: string;
  /** Avisos de la pantalla, además de los del plan. */
  notices?: string[];
}

/** Metas, avisos, porqués, consejos y suplementos: de la propuesta y del plan vigente. */
export default function PlanDetails({
  plan,
  tracking,
  goalWeightKg,
  today,
  notices = [],
}: PlanDetailsProps) {
  const warnings = [...notices, ...plan.warnings];
  const supplements = plan.supplements.map((s) => ({
    title: `${s.name} · ${VERDICTS[s.verdict]}`,
    text: s.text,
    evidence: s.evidence,
  }));
  return (
    <>
      {warnings.length > 0 && (
        <ul
          role="note"
          className="flex flex-col gap-2 rounded-lg border border-warning bg-surface p-4 text-sm text-text"
        >
          {warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}

      <section aria-label="Resumen" className="flex flex-col gap-4 rounded-lg bg-accent-soft p-5">
        <h2 className="text-xl font-bold text-text">{plan.name}</h2>
        <Numbers plan={plan} tracking={tracking} />
        <p className="text-base text-text">
          {weeklyText(plan.weeklyChangeKg)}
          {plan.goalDate &&
            goalWeightKg !== null &&
            ` Llegarías a ${num(goalWeightKg)} kg cerca del ${longDate(plan.goalDate, today)}.`}
        </p>
      </section>

      <Reasons title="Por qué" items={plan.reasons} />
      <Folded title="Consejos para ti" items={plan.tips} />
      <Folded title="Suplementos" items={supplements} />
    </>
  );
}
