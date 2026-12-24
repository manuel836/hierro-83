'use client';

import { useCallback, useMemo, useState } from 'react';
import { ScanBarcode, Star } from 'lucide-react';
import BarcodeScanner from './BarcodeScanner';
import FoodPortion from './FoodPortion';
import { searchFoods, type FoodRow } from '../lib/foods/search';
import { num } from '../lib/format';
import type { FoodProposal } from '../lib/foods/openfoodfacts';
import type { FoodCreateInput } from '../lib/validation/food';

interface FoodSearchProps {
  foods: FoodRow[];
  /** Ids de alimentos usados hace poco, ya ordenados. */
  recentIds?: string[];
  /** Ids marcados como favoritos (los pasa la pantalla). */
  favoriteIds?: string[];
  onSelect: (food: FoodRow, servings: number) => void;
  /** Devuelve el alimento creado, o null si no se pudo. */
  onCreate?: (input: FoodCreateInput) => Promise<FoodRow | null>;
  onToggleFavorite?: (foodId: string) => void;
}

const MAX_RESULTS = 50;
/** Con más alimentos que estos, la lista aparece al escribir. */
const BROWSE_LIMIT = 30;
const INPUT = 'h-12 w-full rounded-md border border-border-input bg-surface px-3 text-base text-text';

interface Draft {
  /** Id del alimento a crear: el mismo al reintentar. */
  id: string;
  name: string;
  brand: string;
  serving: string;
  kcal: string;
  protein: string;
  carbs: string;
  fat: string;
  barcode: string | null;
  proposal: FoodProposal | null;
}

const EMPTY_DRAFT: Omit<Draft, 'id'> = {
  name: '',
  brand: '',
  serving: '100',
  kcal: '',
  protein: '',
  carbs: '',
  fat: '',
  barcode: null,
  proposal: null,
};

function draftFrom(proposal: FoodProposal): Draft {
  const show = (n: number | null) => (n === null ? '' : String(n));
  return {
    id: crypto.randomUUID(),
    name: proposal.name,
    brand: proposal.brand,
    serving: '100',
    kcal: show(proposal.kcal),
    protein: show(proposal.protein_g),
    carbs: show(proposal.carbs_g),
    fat: show(proposal.fat_g),
    barcode: proposal.barcode,
    proposal,
  };
}

const NUMBER_FIELDS = [
  ['kcal', 'Kcal'],
  ['protein', 'Proteína (g)'],
  ['carbs', 'Carbohidratos (g)'],
  ['fat', 'Grasa (g)'],
] as const;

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
  onToggleFavorite,
}: FoodSearchProps) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<FoodRow | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [scanning, setScanning] = useState(false);
  const [looking, setLooking] = useState(false);
  const [notice, setNotice] = useState('');
  const [failedCode, setFailedCode] = useState('');
  const [draftError, setDraftError] = useState('');
  const [saving, setSaving] = useState(false);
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
        setDraft(draftFrom(body.proposal));
        setNotice(
          res.ok
            ? 'Revisa los valores por 100 g con la etiqueta y guarda.'
            : 'Faltan datos de este producto: complétalos con la etiqueta.',
        );
      } else if (res.status === 404) {
        setDraft({ ...EMPTY_DRAFT, id: crypto.randomUUID(), barcode: code });
        setNotice('No encontramos ese producto. Créalo con los datos de la etiqueta.');
      } else {
        throw new Error('lookup_failed');
      }
    } catch {
      setFailedCode(code);
    } finally {
      setLooking(false);
    }
  }

  async function saveDraft() {
    if (!draft || !onCreate) return;
    const name = draft.name.trim();
    const serving = Number(draft.serving);
    const values = [draft.kcal, draft.protein, draft.carbs, draft.fat];
    const [kcal, protein, carbs, fat] = values.map(Number);
    if (!name || !(serving > 0) || values.some((v) => v.trim() === '' || !(Number(v) >= 0))) {
      setDraftError('Completa el nombre, la porción y los cuatro valores.');
      return;
    }
    setDraftError('');
    setSaving(true);
    const extra = draft.proposal;
    const created = await onCreate({
      id: draft.id,
      name,
      serving_g: serving,
      kcal,
      protein_g: protein,
      carbs_g: carbs,
      fat_g: fat,
      ...(draft.brand.trim() && { brand: draft.brand.trim() }),
      ...(draft.barcode && { barcode: draft.barcode }),
      ...(extra && { portions: extra.portions, micronutrients: extra.micronutrients }),
    });
    setSaving(false);
    if (!created) {
      setDraftError('No se pudo guardar. Inténtalo otra vez.');
      return;
    }
    setDraft(null);
    setNotice('');
    setSelected(created);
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
            {food.serving_g} g · {food.kcal} kcal · P {food.protein_g} g · C {food.carbs_g} g · G{' '}
            {food.fat_g} g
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

      <button
        type="button"
        onClick={() => setScanning(true)}
        className="flex h-12 shrink-0 items-center justify-center gap-2 rounded-md bg-surface-muted px-5 text-sm font-semibold text-text"
      >
        <ScanBarcode aria-hidden="true" className="h-5 w-5" />
        Escanear código de barras
      </button>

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

      {draft && (
        <div className="flex flex-col gap-3 border-t border-border pt-4">
          <h3 className="text-lg font-semibold text-text">Crear alimento propio</h3>
          {!notice && (
            <p className="text-sm text-muted">
              Solo lo verás tú. Se guarda con tu usuario, no en la base compartida.
            </p>
          )}
          {draft.barcode && <p className="text-sm text-muted">Código: {draft.barcode}</p>}
          {draft.proposal && (
            <p className="text-sm text-muted">
              Datos de{' '}
              <a
                href={`https://world.openfoodfacts.org/product/${draft.proposal.barcode}`}
                target="_blank"
                rel="noreferrer"
                className="text-accent underline"
              >
                Open Food Facts
              </a>
              , disponibles bajo la{' '}
              <a
                href="https://opendatacommons.org/licenses/odbl/1-0/"
                target="_blank"
                rel="noreferrer"
                className="text-accent underline"
              >
                Open Database License
              </a>
            </p>
          )}
          {(['name', 'brand'] as const).map((key) => (
            <label key={key} className="flex flex-col gap-2">
              <span className="text-sm font-semibold text-text">
                {key === 'name' ? 'Nombre' : 'Marca (opcional)'}
              </span>
              <input
                type="text"
                value={draft[key]}
                maxLength={key === 'name' ? 100 : 120}
                onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                className={INPUT}
              />
            </label>
          ))}
          <label className="flex flex-col gap-2">
            <span className="text-sm font-semibold text-text">Porción (g)</span>
            <input
              type="number"
              inputMode="decimal"
              value={draft.serving}
              // Los valores de Open Food Facts son por 100 g.
              readOnly={draft.proposal !== null}
              onChange={(e) => setDraft({ ...draft, serving: e.target.value })}
              className={INPUT}
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            {NUMBER_FIELDS.map(([key, label]) => (
              <label key={key} className="flex flex-col justify-end gap-2">
                <span className="text-sm font-semibold text-text">{label}</span>
                <input
                  type="number"
                  inputMode="decimal"
                  value={draft[key]}
                  onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                  className={INPUT}
                />
              </label>
            ))}
          </div>
          {draftError && (
            <p role="alert" className="text-sm text-danger">
              {draftError}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void saveDraft()}
              className="h-12 rounded-md bg-accent px-5 text-sm font-semibold text-on-accent disabled:opacity-50"
            >
              Guardar alimento
            </button>
            <button
              type="button"
              onClick={() => {
                setDraft(null);
                setNotice('');
                setDraftError('');
              }}
              className="h-12 rounded-md bg-surface-muted px-5 text-sm font-semibold text-text"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {group('Favoritos', favorites)}
      {group('Recientes', recent)}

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

      {onCreate && !draft && (
        <button
          type="button"
          onClick={() => {
            setNotice('');
            setDraft({
              ...EMPTY_DRAFT,
              id: crypto.randomUUID(),
              name: filtered.length === 0 ? query.trim() : '',
            });
          }}
          className="h-12 shrink-0 text-sm font-semibold text-accent"
        >
          Crear alimento propio
        </button>
      )}

      {scanning && (
        <BarcodeScanner onCode={(code) => void lookup(code)} onClose={() => setScanning(false)} />
      )}
      {selected && (
        <FoodPortion
          key={selected.id ?? selected.name}
          food={selected}
          onClose={closePortion}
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
