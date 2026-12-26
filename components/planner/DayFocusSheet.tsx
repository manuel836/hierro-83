'use client';

import { useState } from 'react';
import type { MuscleGroup } from '../../lib/exercises/muscles';
import { FOCUS_GROUPS, FOCUS_NAMES, WEEKDAY_NAMES } from '../../lib/planner/focus';
import BottomSheet from '../BottomSheet';
import OptionList from './OptionList';

interface DayFocusSheetProps {
  /** 0 = lunes. */
  day: number;
  /** Lo que toca ahora ese día. */
  groups: readonly MuscleGroup[];
  onSave: (groups: MuscleGroup[]) => void;
  /** Regresarle ese día a la app; sin esto ya lo elige ella. */
  onAuto?: () => void;
  onClose: () => void;
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Elegir qué músculos tocan un día. */
export default function DayFocusSheet({ day, groups, onSave, onAuto, onClose }: DayFocusSheetProps) {
  const [picked, setPicked] = useState<MuscleGroup[]>([...groups]);
  const options = [...new Set([...FOCUS_GROUPS, ...groups])];
  return (
    <BottomSheet open title={`¿Qué entrenas el ${WEEKDAY_NAMES[day]}?`} onClose={onClose}>
      <div className="flex flex-col gap-3 pt-3">
        <p className="text-base text-muted">Elige uno o varios músculos.</p>
        <OptionList
          label={`Músculos del ${WEEKDAY_NAMES[day]}`}
          columns={2}
          options={options.map((group) => ({
            value: group,
            label: capital(FOCUS_NAMES[group] ?? group),
          }))}
          selected={picked}
          onSelect={(group) =>
            setPicked(picked.includes(group) ? picked.filter((g) => g !== group) : [...picked, group])
          }
        />
        <div className="sticky bottom-0 flex flex-col gap-2 bg-bg py-2">
          <button
            type="button"
            disabled={picked.length === 0}
            onClick={() => onSave(picked)}
            className="flex min-h-14 w-full items-center justify-center rounded-md bg-accent px-5 text-base font-semibold text-on-accent disabled:opacity-50"
          >
            Usar en el {WEEKDAY_NAMES[day]}
          </button>
          {onAuto && (
            <button
              type="button"
              onClick={onAuto}
              className="flex min-h-12 w-full items-center justify-center rounded-md bg-surface-muted px-5 text-sm font-semibold text-text"
            >
              Elige tú por mí
            </button>
          )}
        </div>
      </div>
    </BottomSheet>
  );
}
