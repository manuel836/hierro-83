'use client';

import { useCallback, useRef, useState } from 'react';
import type { FoodRow } from '../../lib/foods/search';

/** La biblioteca de alimentos, que solo se pide cuando hace falta. */
export function useFoods() {
  const [foods, setFoods] = useState<FoodRow[] | null>(null);
  /** Lo que suele comer. Es un extra: si no llega, se anota como siempre. */
  const [habits, setHabits] = useState<{ usual?: Record<string, number>; recentIds?: string[] }>({});
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);

  const load = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setFailed(false);
    try {
      const res = await fetch('/api/foods');
      if (!res.ok) throw new Error('foods_load_failed');
      const body = (await res.json()) as { foods: FoodRow[] } & typeof habits;
      setHabits({ usual: body.usual, recentIds: body.recentIds });
      setFoods(body.foods);
    } catch {
      setFailed(true);
    }
    busy.current = false;
  }, []);

  const add = useCallback((food: FoodRow) => setFoods((prev) => [...(prev ?? []), food]), []);

  return { foods, habits, failed, load, add };
}
