import { Check, CircleHelp, Clock, Flame, Gauge, TriangleAlert, Trophy, type LucideIcon } from 'lucide-react';
import { STATE_LABEL } from '../../lib/goals/text';
import type { GoalState } from '../../lib/goals/types';

const LOOK: Record<GoalState, [LucideIcon, string]> = {
  done: [Trophy, 'text-success'],
  ready: [Flame, 'text-success'],
  ontrack: [Check, 'text-success'],
  unproven: [Gauge, 'text-accent'],
  behind: [TriangleAlert, 'text-warning'],
  expired: [Clock, 'text-muted'],
  nodata: [CircleHelp, 'text-muted'],
};

export default function GoalBadge({ state }: { state: GoalState }) {
  const [Icon, color] = LOOK[state];
  return (
    <span className={`flex shrink-0 items-center gap-1 text-sm font-semibold ${color}`}>
      <Icon aria-hidden="true" className="h-4 w-4" />
      {STATE_LABEL[state]}
    </span>
  );
}
