import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { num } from '../../lib/format';
import { forToday } from '../../lib/goals/progress';
import { LIFT_NAME, type GoalBrief } from '../../lib/goals/types';
import GoalBadge from './GoalBadge';
import GoalMeter from './GoalMeter';

/** En Hoy: un renglón por meta. Sin metas no ocupa espacio. */
export default function GoalsToday({ goals, today }: { goals: GoalBrief[]; today: string }) {
  const shown = forToday(goals, today);
  if (!shown.length) return null;
  return (
    <Link href="/progreso#metas" className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4">
      <span className="flex items-center justify-between">
        <h2 className="text-base font-bold text-text">Tus metas</h2>
        <ChevronRight aria-hidden="true" className="h-5 w-5 text-muted" />
      </span>
      {shown.map((goal) => (
        <span key={goal.lift} className="flex flex-col gap-1.5">
          <span className="flex flex-wrap items-center justify-between gap-x-3">
            <span className="text-base text-text">
              {LIFT_NAME[goal.lift]} <strong className="numeric">{num(goal.targetKg, 1)} kg</strong>
            </span>
            <GoalBadge state={goal.state} />
          </span>
          <GoalMeter goal={goal} />
        </span>
      ))}
    </Link>
  );
}
