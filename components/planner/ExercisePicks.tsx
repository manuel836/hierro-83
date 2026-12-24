'use client';

import { Ban, Heart } from 'lucide-react';
import { POOL } from '../../lib/planner/pool';
import type { PlannerAnswers } from '../../lib/planner/types';

interface ExercisePicksProps {
  equipment: PlannerAnswers['equipment'];
  favorites: string[];
  excluded: string[];
  onChange: (patch: { favorites: string[]; excluded: string[] }) => void;
}

/** Marca los ejercicios que quiere conservar y los que no quiere hacer. */
export default function ExercisePicks({
  equipment,
  favorites,
  excluded,
  onChange,
}: ExercisePicksProps) {
  const groups = new Map<string, typeof POOL>();
  for (const exercise of POOL) {
    if (!exercise.equipment.includes(equipment)) continue;
    const group = exercise.direct[0];
    groups.set(group, [...(groups.get(group) ?? []), exercise]);
  }
  const without = (list: string[], slug: string) => list.filter((s) => s !== slug);
  const flip = (slug: string, kind: 'favorites' | 'excluded') => {
    const other = kind === 'favorites' ? 'excluded' : 'favorites';
    const lists = { favorites, excluded };
    const on = lists[kind].includes(slug);
    onChange({
      ...lists,
      [kind]: on ? without(lists[kind], slug) : [...lists[kind], slug],
      [other]: without(lists[other], slug),
    });
  };
  return (
    <div className="flex flex-col gap-2">
      {[...groups].map(([group, exercises]) => {
        const marked = exercises.filter(
          (e) => favorites.includes(e.slug) || excluded.includes(e.slug),
        ).length;
        return (
          <details key={group} className="rounded-md border border-border bg-surface px-4">
            <summary className="flex min-h-12 cursor-pointer items-center justify-between text-base font-semibold text-text">
              <span className="first-letter:uppercase">{group}</span>
              <span className="text-sm font-normal text-muted">
                {marked > 0 ? `${marked} de ${exercises.length}` : exercises.length}
              </span>
            </summary>
            <ul className="flex flex-col pb-2">
              {exercises.map((e) => {
                const liked = favorites.includes(e.slug);
                const banned = excluded.includes(e.slug);
                return (
                  <li key={e.slug} className="flex items-center gap-2 border-t border-border py-1">
                    <span
                      className={`min-w-0 flex-1 text-sm ${
                        banned ? 'text-muted line-through' : 'text-text'
                      }`}
                    >
                      {e.name}
                    </span>
                    <button
                      type="button"
                      aria-pressed={liked}
                      aria-label={`Me gusta: ${e.name}`}
                      onClick={() => flip(e.slug, 'favorites')}
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-md ${
                        liked ? 'bg-accent text-on-accent' : 'bg-surface-muted text-muted'
                      }`}
                    >
                      <Heart aria-hidden="true" className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-pressed={banned}
                      aria-label={`No quiero: ${e.name}`}
                      onClick={() => flip(e.slug, 'excluded')}
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-md ${
                        banned ? 'bg-danger text-on-accent' : 'bg-surface-muted text-muted'
                      }`}
                    >
                      <Ban aria-hidden="true" className="h-4 w-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </details>
        );
      })}
    </div>
  );
}
