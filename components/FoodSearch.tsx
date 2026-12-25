'use client';

import { useCallback, useMemo, useState } from 'react';
import { Camera, ChevronDown, ScanBarcode, Star } from 'lucide-react';
import LabelReader from './ai/LabelReader';
import BarcodeScanner from './BarcodeScanner';
import FoodPortion from './FoodPortion';
import FoodForm from './foods/FoodForm';
import { draftFromFood, draftFromProposal, newDraft, withLabel, type Draft } from '../lib/foods/draft';
import { searchFoods, type FoodRow } from '../lib/foods/search';
import { num } from '../lib/format';
import type { FoodProposal } from '../lib/foods/openfoodfacts';
import type { FoodCreateInput, FoodPatchInput } from '../lib/validation/food';

interface FoodSearchProps {
  foods: FoodRow[];
  /** Ids de alimentos usados hace poco, ya ordenados. */
  recentIds?: string[];
  /** Ids marcados como favoritos (los pasa la pantalla). */
  favoriteIds?: string[];
  onSelect: (food: FoodRow, servings: number) => void;
  /** Devuelve el alimento creado, o null si no se pudo. */
  onCreate?: (input: FoodCreateInput) => Promise<FoodRow | null>;
  /** Corregir uno propio; igual, null si no se pudo. */
  onUpdate?: (id: string, input: FoodPatchInput) => Promise<FoodRow | null>;
  /** Borrar uno propio, o regresarlo; false si no se pudo. */
  onHide?: (id: string, hidden: boolean) => Promise<boolean>;
  onToggleFavorite?: (foodId: string) => void;
  /** Con el plan por porciones, la app no cuenta calorías. */
  noNumbers?: boolean;
}

const MAX_RESULTS = 50;
/** Con más alimentos que estos, la lista aparece al escribir. */
const BROWSE_LIMIT = 30;
const INPUT = 'h-12 w-full rounded-md border border-border-input bg-surface px-3 text-base text-text';
/** Dos botones en la misma fila: a 320 px solo caben con letra chica. */
const HALF =
  'flex min-h-12 min-w-0 items-center justify-center gap-1.5 rounded-md bg-surface-muted px-2 text-sm font-semibold text-text';

/**
 * FoodSearch — buscador de alimentos (S15, T5).
 * Buscador, código de barras, recientes/favoritos, elección de porción
 * y "no encontrado → crear propio". Solo clases de tokens.
 */
export default function FoodSearch({
  foods,
  recentIds = [],
  favoriteIds = [],
  onSelect,
  onCreate,
  onUpdate,
  onHide,
  onToggleFavorite,
  noNumbers = false,
}: FoodSearchProps) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<FoodRow | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [scanning, setScanning] = useState(false);
  const [reading, setReading] = useState(false);
  /** El que acaba de borrar, por si se arrepiente. */
  const [removed, setRemoved] = useState<FoodRow | null>(null);
  const [looking, setLooking] = useState(false);
  const [notice, setNotice] = useState('');
  const [failedCode, setFailedCode] = useState('');
  const closePortion = useCallback(() => setSelected(null), []);

  const filtered = useMemo(() => searchFoods(foods, { q: query }), [foods, query]);
  const byId = useMemo(() => new Map(foods.map((f) => [f.id, f])), [foods]);
  const pickIds = (ids: string[]) =>
    ids.flatMap((id) => {
      const food = byId.get(id);
      return food ? [food] : [];
    });
  const favorites = pickIds(favoriteIds);
  const recent = pickIds(recentIds).filter((f) => !favoriteIds.includes(f.id!));
  const own = foods.filter((f) => f.user_id !== null && f.id);

  async function lookup(code: string) {
    setScanning(false);
    setNotice('');
    setFailedCode('');
    setDraft(null);
    setLooking(true);
    try {
      const res = await fetch(`/api/foods/barcode/${code}`);
      const body = (await res.json()) as { food?: FoodRow; proposal?: FoodProposal };
      if (body.food) {
        setSelected(body.food);
      } else if (body.proposal) {
        setDraft(draftFromProposal(crypto.randomUUID(), body.proposal));
        setNotice(
          res.ok
            ? 'Revisa los valores por 100 g con la etiqueta y guarda.'
            : 'Faltan datos de este producto: complétalos con la etiqueta.',
        );
      } else if (res.status === 404) {
        setDraft(newDraft(crypto.randomUUID(), { barcode: code }));
        setNotice('No encontramos ese producto. Créalo con los datos de la etiqueta: puedes tomarle una foto.');
      } else {
        throw new Error('lookup_failed');
      }
    } catch {
      setFailedCode(code);
    } finally {
      setLooking(false);
    }
  }

  function closeForm(next = '') {
    setDraft(null);
    setNotice(next);
  }

  /** Uno nuevo, con lo que buscaba si no existe. */
  const blank = () => newDraft(crypto.randomUUID(), { name: filtered.length === 0 ? query.trim() : '' });

  function edit(food: FoodRow) {
    setSelected(null);
    setRemoved(null);
    setNotice('');
    setDraft(draftFromFood(food));
  }

  async function remove(food: FoodRow): Promise<boolean> {
    if (!(await onHide!(food.id!, true))) return false;
    closeForm();
    setRemoved(food);
    return true;
  }

  async function restore(food: FoodRow) {
    if (await onHide!(food.id!, false)) setRemoved(null);
  }

  function row(food: FoodRow) {
    const favorite = food.id ? favoriteIds.includes(food.id) : false;
    const nameId = `food-${food.id ?? food.name}`;
    return (
      <li key={food.id ?? food.name} className="flex items-center gap-2 border-t border-border">
        <button
          type="button"
          onClick={() => setSelected(food)}
          className="flex min-h-[3.5rem] min-w-0 flex-1 flex-col justify-center py-2 text-left"
        >
          <span className="break-words text-base font-semibold text-text">{food.name}</span>
          <span className="text-sm text-muted">
            {food.brand ? `${food.brand} · ` : ''}
            {food.serving_g} g
            {!noNumbers && ` · ${food.kcal} kcal · P ${food.protein_g} g · C ${food.carbs_g} g · G ${food.fat_g} g`}
          </span>
        </button>
        {food.id && onToggleFavorite && (
          // El nombre del alimento va como descripción para no duplicar el del botón de la fila.
          <button
            type="button"
            aria-label="Favorito"
            aria-describedby={nameId}
            aria-pressed={favorite}
            onClick={() => onToggleFavorite(food.id!)}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md text-accent"
          >
            <Star aria-hidden="true" className="h-5 w-5" fill={favorite ? 'currentColor' : 'none'} />
            <span id={nameId} className="sr-only">
              {food.name}
            </span>
          </button>
        )}
      </li>
    );
  }

  function group(title: string, list: FoodRow[]) {
    if (query !== '' || list.length === 0) return null;
    return (
      <div>
        <h3 className="pb-1 text-sm font-semibold text-muted">{title}</h3>
        <ul className="flex flex-col">{list.map(row)}</ul>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <label className="flex flex-col gap-2">
        <span className="sr-only">Buscar alimento</span>
        <input
          type="search"
          enterKeyHint="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar alimento"
          aria-label="Buscar alimento"
          className={INPUT}
        />
      </label>

      <div className="grid grid-cols-2 gap-2">
        <button type="button" aria-label="Escanear código de barras" onClick={() => setScanning(true)} className={HALF}>
          <ScanBarcode aria-hidden="true" className="h-5 w-5 shrink-0" />
          Escanear código
        </button>
        {onCreate && (
          <button type="button" onClick={() => setReading(true)} className={HALF}>
            <Camera aria-hidden="true" className="h-5 w-5 shrink-0" />
            Foto a la etiqueta
          </button>
        )}
      </div>

      {/* Siempre montada para que el lector de pantalla anuncie los cambios. */}
      <p role="status" className={looking || notice ? 'text-sm text-muted' : 'sr-only'}>
        {looking ? 'Buscando el producto…' : notice}
      </p>
      {failedCode && (
        <div role="alert" className="flex flex-col gap-2">
          <p className="text-base text-text">No se pudo consultar el código {failedCode}.</p>
          <button
            type="button"
            onClick={() => void lookup(failedCode)}
            className="h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
          >
            Reintentar
          </button>
        </div>
      )}

      {removed && (
        <div role="status" className="flex items-center justify-between gap-3 rounded-md bg-surface-muted px-4 py-2">
          <p className="min-w-0 break-words text-sm text-text">
            Borraste «{removed.name}». Lo que ya registraste se queda.
          </p>
          <button
            type="button"
            onClick={() => void restore(removed)}
            className="min-h-11 shrink-0 px-2 text-sm font-semibold text-accent"
          >
            Deshacer
          </button>
        </div>
      )}

      {draft && onCreate && (
        <FoodForm
          key={draft.id}
          draft={draft}
          notice={notice}
          noNumbers={noNumbers}
          onChange={setDraft}
          onCreate={onCreate}
          onUpdate={onUpdate}
          onRemove={onHide && remove}
          onCancel={() => closeForm()}
          onSaved={(food) => {
            closeForm(draft.food ? 'Guardado. Lo que ya registraste no cambia.' : '');
            setSelected(food);
          }}
        />
      )}

      {/* Con el formulario abierto, la lista solo estorba; lo que se busque sí se ve. */}
      {(!draft || query.trim() !== '') && (
        <>
          {group('Favoritos', favorites)}
          {group('Recientes', recent)}
          {query === '' && own.length > 0 && (
            <details className="group">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-muted">
                Los que creaste ({num(own.length)})
                <ChevronDown aria-hidden="true" className="h-5 w-5 shrink-0 group-open:rotate-180" />
              </summary>
              <ul className="flex flex-col">{own.map(row)}</ul>
            </details>
          )}

          {query.trim() === '' && foods.length > BROWSE_LIMIT ? (
            <p className="text-sm text-muted">
              Escribe para buscar entre {num(foods.length)} alimentos.
            </p>
          ) : filtered.length === 0 ? (
            !draft && (
              <div className="rounded-md bg-surface-muted p-4">
                <p className="text-base text-text">No encontrado — crear alimento propio.</p>
              </div>
            )
          ) : (
            <ul className="flex flex-col">{filtered.slice(0, MAX_RESULTS).map(row)}</ul>
          )}
          {query.trim() !== '' && filtered.length > MAX_RESULTS && (
            <p className="text-sm text-muted">
              Se muestran {MAX_RESULTS} de {num(filtered.length)}. Escribe para acotar.
            </p>
          )}
        </>
      )}

      {onCreate && !draft && (
        <button
          type="button"
          onClick={() => {
            setNotice('');
            setDraft(blank());
          }}
          className="h-12 shrink-0 text-sm font-semibold text-accent"
        >
          Crear alimento propio
        </button>
      )}

      {scanning && (
        <BarcodeScanner onCode={(code) => void lookup(code)} onClose={() => setScanning(false)} />
      )}
      {reading && (
        <LabelReader
          onClose={() => setReading(false)}
          onRead={(label, photo) => {
            setReading(false);
            setNotice('');
            setDraft(withLabel(draft ?? blank(), label, photo));
          }}
        />
      )}
      {selected && (
        <FoodPortion
          key={selected.id ?? selected.name}
          food={selected}
          noNumbers={noNumbers}
          onClose={closePortion}
          onEdit={selected.user_id !== null && selected.id && onUpdate ? () => edit(selected) : undefined}
          onConfirm={(servings) => {
            onSelect(selected, servings);
            setSelected(null);
            setQuery('');
          }}
        />
      )}
    </div>
  );
}
