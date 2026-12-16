'use client';

import { useMemo, useState } from 'react';
import {
  scaleFoodMacros,
  searchFoods,
  type FoodRow,
} from '../lib/foods/search';
import type { FoodCreateInput } from '../lib/validation/food';

interface FoodSearchProps {
  foods: FoodRow[];
  /** Ids de alimentos usados hace poco (los pasa la pantalla). */
  recentIds?: string[];
  /** Ids marcados como favoritos (los pasa la pantalla). */
  favoriteIds?: string[];
  onSelect: (food: FoodRow, servings: number) => void;
  onCreate?: (input: FoodCreateInput) => void;
  onToggleFavorite?: (foodId: string) => void;
}

/**
 * FoodSearch — buscador de alimentos (S15, T5).
 * Buscador + recientes/favoritos + porción con macros recalculados
 * antes de guardar + "no encontrado → crear propio". Solo clases
 * de tokens de DESIGN.md, sin valores crudos. Estados: default,
 * no-results ("No encontrado — crear alimento propio"), custom
 * (formulario de alimento propio), recientes/favoritos.
 */
export default function FoodSearch({
  foods,
  recentIds = [],
  favoriteIds = [],
  onSelect,
  onCreate,
  onToggleFavorite,
}: FoodSearchProps) {
  const [query, setQuery] = useState('');
  const [servings, setServings] = useState(1);
  const [selected, setSelected] = useState<FoodRow | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customServing, setCustomServing] = useState('100');
  const [customKcal, setCustomKcal] = useState('');
  const [customProtein, setCustomProtein] = useState('');
  const [customCarbs, setCustomCarbs] = useState('');
  const [customFat, setCustomFat] = useState('');

  const filtered = useMemo(
    () => searchFoods(foods, { q: query }),
    [foods, query],
  );

  const recent = useMemo(
    () => foods.filter((f) => f.id && recentIds.includes(f.id)),
    [foods, recentIds],
  );
  const favorites = useMemo(
    () => foods.filter((f) => f.id && favoriteIds.includes(f.id)),
    [foods, favoriteIds],
  );

  const scaled = selected ? scaleFoodMacros(selected, servings) : null;

  function pick(food: FoodRow) {
    setSelected(food);
    setServings(1);
  }

  function confirmSelection() {
    if (!selected) return;
    onSelect(selected, servings);
    setSelected(null);
    setServings(1);
  }

  function createCustom() {
    if (!onCreate) return;
    const name = customName.trim();
    const serving = Number(customServing);
    const kcal = Number(customKcal);
    const protein = Number(customProtein);
    const carbs = Number(customCarbs);
    const fat = Number(customFat);
    if (!name || !(serving > 0) || [kcal, protein, carbs, fat].some((n) => Number.isNaN(n) || n < 0)) {
      return;
    }
    onCreate({
      name,
      serving_g: serving,
      kcal,
      protein_g: protein,
      carbs_g: carbs,
      fat_g: fat,
    });
    setCustomName('');
    setCustomServing('100');
    setCustomKcal('');
    setCustomProtein('');
    setCustomCarbs('');
    setCustomFat('');
    setShowCreate(false);
  }

  return (
    <div className="flex flex-col gap-4 bg-surface p-4">
      <label className="flex flex-col gap-2">
        <span className="text-sm font-semibold text-text">Buscar alimento</span>
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setSelected(null);
          }}
          placeholder="Buscar alimento"
          aria-label="Buscar alimento"
          className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
        />
      </label>

      {query === '' && favorites.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-text">Favoritos</h3>
          <ul className="mt-2 flex flex-col gap-2">
            {favorites.map((food) => (
              <li key={food.id ?? food.name}>
                <button
                  type="button"
                  onClick={() => pick(food)}
                  className="flex w-full flex-col gap-1 rounded-lg border border-border bg-surface p-4 text-left"
                >
                  <span className="text-base font-semibold text-text">{food.name}</span>
                  <span className="text-sm text-muted">
                    {food.serving_g} g · {food.kcal} kcal · P {food.protein_g} g · C{' '}
                    {food.carbs_g} g · G {food.fat_g} g
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {query === '' && recent.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-text">Recientes</h3>
          <ul className="mt-2 flex flex-col gap-2">
            {recent.map((food) => (
              <li key={food.id ?? food.name}>
                <button
                  type="button"
                  onClick={() => pick(food)}
                  className="flex w-full flex-col gap-1 rounded-lg border border-border bg-surface p-4 text-left"
                >
                  <span className="text-base font-semibold text-text">{food.name}</span>
                  <span className="text-sm text-muted">
                    {food.serving_g} g · {food.kcal} kcal · P {food.protein_g} g · C{' '}
                    {food.carbs_g} g · G {food.fat_g} g
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface-muted p-4">
          <p className="text-base text-text">
            No encontrado — crear alimento propio.
          </p>
          <div className="mt-3">
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
            >
              Crear alimento propio
            </button>
          </div>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {filtered.map((food) => (
            <li key={food.id ?? food.name}>
              <button
                type="button"
                onClick={() => pick(food)}
                className="flex w-full flex-col gap-1 rounded-lg border border-border bg-surface p-4 text-left"
              >
                <span className="text-base font-semibold text-text">{food.name}</span>
                <span className="text-sm text-muted">
                  {food.serving_g} g · {food.kcal} kcal · P {food.protein_g} g · C{' '}
                  {food.carbs_g} g · G {food.fat_g} g
                </span>
                {food.id && onToggleFavorite && (
                  <span className="text-sm text-accent">
                    {favoriteIds.includes(food.id) ? 'En favoritos' : 'Añadir a favoritos'}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}

      {selected && scaled && (
        <div className="rounded-lg border border-border bg-surface p-4">
          <h3 className="text-lg font-semibold text-text">{selected.name}</h3>
          <label className="mt-3 flex flex-col gap-2">
            <span className="text-sm font-semibold text-text">Porciones</span>
            <input
              type="number"
              inputMode="decimal"
              min={0.25}
              step={0.25}
              value={servings}
              onChange={(e) => setServings(Math.max(0.25, Number(e.target.value) || 0.25))}
              aria-label="Porciones"
              className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
            />
          </label>
          <p className="mt-3 text-base text-text">
            {scaled.kcal} kcal · P {scaled.proteinG} g · C {scaled.carbsG} g · G{' '}
            {scaled.fatG} g
          </p>
          <p className="text-sm text-muted">
            Porción: {selected.serving_g} g · {servings} porciones
          </p>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={confirmSelection}
              className="h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
            >
              Añadir {servings} porciones
            </button>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="h-12 rounded-md bg-surface px-5 text-sm font-semibold text-text"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {showCreate && (
        <div className="rounded-lg border border-border bg-surface p-4">
          <h3 className="text-lg font-semibold text-text">Crear alimento propio</h3>
          <p className="text-sm text-muted">
            Solo lo verás tú. Se guarda con tu usuario, no en la base compartida.
          </p>
          <label className="mt-3 flex flex-col gap-2">
            <span className="text-sm font-semibold text-text">Nombre</span>
            <input
              type="text"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="Nombre del alimento"
              className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
            />
          </label>
          <label className="mt-3 flex flex-col gap-2">
            <span className="text-sm font-semibold text-text">Porción (g)</span>
            <input
              type="number"
              inputMode="decimal"
              value={customServing}
              onChange={(e) => setCustomServing(e.target.value)}
              className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
            />
          </label>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-2">
              <span className="text-sm font-semibold text-text">Kcal</span>
              <input
                type="number"
                inputMode="decimal"
                value={customKcal}
                onChange={(e) => setCustomKcal(e.target.value)}
                className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
              />
            </label>
            <label className="flex flex-col gap-2">
              <span className="text-sm font-semibold text-text">Proteína (g)</span>
              <input
                type="number"
                inputMode="decimal"
                value={customProtein}
                onChange={(e) => setCustomProtein(e.target.value)}
                className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
              />
            </label>
            <label className="flex flex-col gap-2">
              <span className="text-sm font-semibold text-text">Carbohidratos (g)</span>
              <input
                type="number"
                inputMode="decimal"
                value={customCarbs}
                onChange={(e) => setCustomCarbs(e.target.value)}
                className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
              />
            </label>
            <label className="flex flex-col gap-2">
              <span className="text-sm font-semibold text-text">Grasa (g)</span>
              <input
                type="number"
                inputMode="decimal"
                value={customFat}
                onChange={(e) => setCustomFat(e.target.value)}
                className="h-12 rounded-md border border-border-input bg-surface px-3 text-base text-text"
              />
            </label>
          </div>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={createCustom}
              className="h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
            >
              Crear alimento propio
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="h-12 rounded-md bg-surface px-5 text-sm font-semibold text-text"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
