'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, ChevronDown, ScanBarcode, Star } from 'lucide-react';
import LabelReader from './ai/LabelReader';
import { renewal } from './ai/useAi';
import BarcodeScanner from './BarcodeScanner';
import FoodPortion from './FoodPortion';
import FoodForm from './foods/FoodForm';
import { draftFromFood, draftFromProposal, newDraft, withLabel, type Draft } from '../lib/foods/draft';
import { searchFoods, type FoodRow } from '../lib/foods/search';
import { num } from '../lib/format';
import { limitText } from '../lib/limits/kinds';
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
  /** Con qué texto abre. */
  startWith?: string;
  /** Una etiqueta que ya se fotografió en otra parte: se lee sola. */
  labelPhoto?: File | null;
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
  startWith = '',
  labelPhoto = null,
}: FoodSearchProps) {
  const [query, setQuery] = useState(startWith);
  const [selected, setSelected] = useState<FoodRow | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [scanning, setScanning] = useState(false);
  const [reading, setReading] = useState(false);
  /** Solo la primera vez: si vuelve a abrir el lector, empieza vacío. */
  const [label, setLabel] = useState<File | null>(null);
  useEffect(() => {
    if (!labelPhoto) return;
    setLabel(labelPhoto);
    setReading(true);
  }, [labelPhoto]);
  const closeLabel = () => {
    setReading(false);
    setLabel(null);
  };
  /** El que acaba de borrar, por si se arrepiente. */
  const [removed, setRemoved] = useState<FoodRow | null>(null);
  const removedRef = useRef<HTMLDivElement>(null);
  const [looking, setLooking] = useState(false);
  const [notice, setNotice] = useState('');
  const [failedCode, setFailedCode] = useState('');
  /** Con el tope del día alcanzado: qué decir, sin ofrecer reintento. */
  const [limit, setLimit] = useState('');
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

  /** Cada cosa que se abre cuenta: una búsqueda que contesta tarde no pisa lo que se hizo después. */
  const turn = useRef(0);

  function open(next: Draft | null, message = '') {
    turn.current += 1;
    setLooking(false);
    setFailedCode('');
    setRemoved(null);
    setDraft(next);
    setNotice(message);
  }

  function select(food: FoodRow) {
    turn.current += 1;
    setLooking(false);
    setSelected(food);
  }

  /** Lo que se sabe de un código; si ya es suyo, sin preguntar. Lanza si no se pudo consultar. */
  async function findCode(
    code: string,
  ): Promise<{ food?: FoodRow; proposal?: FoodProposal; partial?: boolean; limit?: string }> {
    // Un UPC de 12 dígitos es el mismo con un cero delante.
    const plain = (one: string) => one.replace(/^0(?=\d{12}$)/, '');
    const mine = own.find((food) => food.barcode && plain(food.barcode) === plain(code));
    if (mine) return { food: mine };
    const res = await fetch(`/api/foods/barcode/${code}`);
    if (res.status === 429) return { limit: limitText(renewal()) };
    const { food, proposal } = (await res.json()) as { food?: FoodRow; proposal?: FoodProposal };
    if (!food && !proposal && res.status !== 404) throw new Error('lookup_failed');
    return { food, proposal, partial: !res.ok };
  }

  async function lookup(code: string) {
    setScanning(false);
    open(null);
    setLooking(true);
    const mine = turn.current;
    try {
      const { food, proposal, partial, limit = '' } = await findCode(code);
      if (mine !== turn.current) return;
      if (limit) {
        setLooking(false);
        setLimit(limit);
        setFailedCode(code);
      } else if (food) {
        select(food);
      } else if (proposal) {
        open(
          draftFromProposal(crypto.randomUUID(), proposal),
          partial ? 'Faltan datos de este producto: complétalos con la etiqueta.' : 'Revisa los valores por 100 g con la etiqueta y guarda.',
        );
      } else {
        open(
          newDraft(crypto.randomUUID(), { barcode: code }),
          'No encontramos ese producto. Créalo con los datos de la etiqueta: puedes tomarle una foto.',
        );
      }
    } catch {
      if (mine !== turn.current) return;
      setLooking(false);
      setLimit('');
      setFailedCode(code);
    }
  }

  // Se borra desde el final del formulario: que «Deshacer» quede a la vista.
  useEffect(() => {
    if (removed) removedRef.current?.scrollIntoView({ block: 'center' });
  }, [removed]);

  /** Uno nuevo, con lo que buscaba si no existe. */
  const blank = () => newDraft(crypto.randomUUID(), { name: filtered.length === 0 ? query.trim() : '' });

  function edit(food: FoodRow) {
    setSelected(null);
    open(draftFromFood(food));
  }

  async function remove(food: FoodRow): Promise<boolean> {
    if (!(await onHide!(food.id!, true))) return false;
    open(null);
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
          onClick={() => select(food)}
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
      {/* El formulario ocupa el panel: con la búsqueda a la vista, un toque lo tiraba a medias. */}
      {!draft && (
        <>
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
        </>
      )}

      {/* Siempre montada para que el lector de pantalla anuncie los cambios. */}
      <p role="status" className={looking || notice ? 'text-sm text-muted' : 'sr-only'}>
        {looking ? 'Buscando el producto…' : notice}
      </p>
      {failedCode && (
        <div role="alert" className="flex flex-col gap-2">
          <p className="text-base text-text">{limit || `No se pudo consultar el código ${failedCode}.`}</p>
          {!limit && (
            <button
              type="button"
              onClick={() => void lookup(failedCode)}
              className="h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent"
            >
              Reintentar
            </button>
          )}
        </div>
      )}

      {removed && (
        <div
          ref={removedRef}
          role="status"
          className="flex items-center justify-between gap-3 rounded-md bg-surface-muted px-4 py-2"
        >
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
          onChange={(update) => setDraft((now) => (now?.id === draft.id ? update(now) : now))}
          onCreate={onCreate}
          onUpdate={onUpdate}
          onCode={findCode}
          onRemove={onHide && remove}
          onCancel={() => open(null)}
          onSaved={(food) => {
            open(null, draft.food ? 'Guardado. Lo que ya registraste no cambia.' : '');
            setSelected(food);
          }}
        />
      )}

      {!draft && (
        <>
          {group('Favoritos', favorites)}
          {group('Recientes', recent)}
          {query === '' && own.length > 0 && (
            <details className="group">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-muted [&::-webkit-details-marker]:hidden">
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
            <div className="rounded-md bg-surface-muted p-4">
              <p className="text-base text-text">No encontrado — crear alimento propio.</p>
            </div>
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
          onClick={() => open(blank())}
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
          start={label ?? undefined}
          onClose={closeLabel}
          onRead={(values, photo) => {
            closeLabel();
            open(withLabel(blank(), values, photo));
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
