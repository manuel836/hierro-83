'use client';

import { Ban, Heart } from 'lucide-react';
import { useState } from 'react';
import { fits, GROUP_LABELS, POOL } from '../../lib/nutriplan/pool';
import type { NutriAnswers, PoolFood, PoolGroup } from '../../lib/nutriplan/types';

interface FoodPicksProps {
  diet: NutriAnswers['diet'];
  allergens: NutriAnswers['allergens'];
  lowSodium: boolean;
  favorites: string[];
  excluded: string[];
  unavailable: string[];
  onChange: (patch: { favorites: string[]; excluded: string[]; unavailable: string[] }) => void;
}

/** Minúsculas y sin acentos, para buscar. */
const plain = (text: string) =>
  text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

const without = (list: string[], slug: string) => list.filter((s) => s !== slug);

/** Marca los alimentos que quiere ver más y los que no quiere ver. */
export default function FoodPicks({
  diet,
  allergens,
  lowSodium,
  favorites,
  excluded,
  unavailable,
  onChange,
}: FoodPicksProps) {
  const [query, setQuery] = useState('');
  const wanted = plain(query.trim());
  const groups = new Map<PoolGroup, PoolFood[]>();
  for (const food of POOL) {
    if (!fits(food, diet, allergens) || (lowSodium && food.salty)) continue;
    if (!plain(food.name).includes(wanted)) continue;
    groups.set(food.group, [...(groups.get(food.group) ?? []), food]);
  }
  const like = (slug: string) =>
    onChange({
      favorites: favorites.includes(slug) ? without(favorites, slug) : [...favorites, slug],
      excluded: without(excluded, slug),
      unavailable: without(unavailable, slug),
    });
  const ban = (slug: string) =>
    onChange({
      favorites: without(favorites, slug),
      excluded: excluded.includes(slug) ? without(excluded, slug) : [...excluded, slug],
      unavailable,
    });
  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1">
        <span className="text-sm font-semibold text-text">Buscar alimento</span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-12 w-full rounded-md border border-border-input bg-surface px-3 text-base text-text"
        />
      </label>
      {groups.size === 0 && (
        <p role="status" className="text-sm text-muted">
          No hay alimentos con ese nombre.
        </p>
      )}
      {[...groups].map(([group, foods]) => {
        const marked = foods.filter(
          (f) => favorites.includes(f.slug) || excluded.includes(f.slug),
        ).length;
        return (
          <details
            key={group}
            open={wanted ? true : undefined}
            className="rounded-md border border-border bg-surface px-4"
          >
            <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-2 text-base font-semibold text-text">
              <span>{GROUP_LABELS[group]}</span>
              <span className="shrink-0 text-sm font-normal text-muted">
                {marked > 0 ? `${marked} de ${foods.length}` : foods.length}
              </span>
            </summary>
            <ul className="flex flex-col pb-2">
              {foods.map((food) => {
                const liked = favorites.includes(food.slug);
                const banned = excluded.includes(food.slug);
                return (
                  <li key={food.slug} className="flex items-center gap-2 border-t border-border py-1">
                    <span
                      className={`min-w-0 flex-1 text-sm ${
                        banned ? 'text-muted line-through' : 'text-text'
                      }`}
                    >
                      {food.name}
                    </span>
                    <button
                      type="button"
                      aria-pressed={liked}
                      aria-label={`Me gusta: ${food.name}`}
                      onClick={() => like(food.slug)}
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-md ${
                        liked ? 'bg-accent text-on-accent' : 'bg-surface-muted text-muted'
                      }`}
                    >
                      <Heart aria-hidden="true" className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-pressed={banned}
                      aria-label={`No me gusta: ${food.name}`}
                      onClick={() => ban(food.slug)}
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
