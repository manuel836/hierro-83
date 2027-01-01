'use client';

import { useState } from 'react';
import type { PlannedDay } from '../../lib/coach/routine';
import { WEEKDAY_LABELS } from '../../lib/planner/focus';
import ProgramDay from '../ProgramDay';
import Stepper from './Stepper';

/** La rutina como la verá quien la entrena, semana por semana. */
export default function RoutineWeeks({
  days,
  weekdays,
  weeks,
  from = 1,
}: {
  days: PlannedDay[];
  weekdays: number[];
  weeks: number;
  /** Primera semana que se enseña. */
  from?: number;
}) {
  const [picked, setWeek] = useState(from);
  const week = Math.min(weeks, Math.max(from, picked));
  const ordered = [...weekdays].sort((a, b) => a - b);
  const list = days.filter((d) => d.week === week);
  const deload = list.some((d) => d.prescription.some((e) => e.sets.some((s) => s.deload)));

  return (
    <div className="flex flex-col gap-2">
      <Stepper
        arrows
        label="Semana que ves"
        less="Semana anterior"
        more="Semana siguiente"
        onLess={week > from ? () => setWeek(week - 1) : undefined}
        onMore={week < weeks ? () => setWeek(week + 1) : undefined}
      >
        <span aria-live="polite">
          Semana {week} de {weeks}
          {deload && <span className="block text-sm font-medium text-muted">Descarga</span>}
        </span>
      </Stepper>
      {list.map((day) => (
        <ProgramDay
          key={day.day}
          day={day}
          weekday={WEEKDAY_LABELS[ordered[day.day - 1]]}
          defaultOpen={day.day === 1}
        />
      ))}
    </div>
  );
}
