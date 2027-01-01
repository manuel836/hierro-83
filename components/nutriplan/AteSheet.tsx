'use client';

import { useEffect, useRef, useState } from 'react';
import { dropView, NUTRITION_VIEW } from '../../lib/offline/view';
import { num } from '../../lib/format';
import { scaleFoodMacros, type FoodRow } from '../../lib/foods/search';
import type { DayLog } from '../../lib/nutriplan/ate';
import { awayFor, awayItems, awayText, type AwaySize } from '../../lib/nutriplan/away';
import type { Diet, MealSlot } from '../../lib/nutriplan/types';
import { VALUES } from '../../lib/nutriplan/values';
import { menuKey, stableId } from '../../lib/nutrition/stable-id';
import type { FoodCreateInput } from '../../lib/validation/food';
import FoodWriter from '../ai/FoodWriter';
import FoodSearch from '../FoodSearch';
import OptionList from '../planner/OptionList';
import Sheet from '../Sheet';
import type { useFoods } from './useFoods';

interface AteSheetProps {
  /** Cerrada sigue montada: conserva lo escrito y lo que falta por confirmar. */
  open: boolean;
  slot: MealSlot;
  /** El platillo del menú que no se comió. */
  instead: string;
  date: string;
  diet: Diet;
  /** Plan por porciones: ni una caloría. */
  noNumbers: boolean;
  library: ReturnType<typeof useFoods>;
  /** Lo que el diario ya tiene de esta comida. */
  noted: DayLog[];
  /** Id del envío de «Más o menos»: el mismo contenido repite el suyo. */
  requestFor: (items: { slug: string; grams: number }[]) => string;
  /** Vuelve a leer el diario; null si no hay señal. */
  reread: () => Promise<DayLog[] | null>;
  /** Lo que se acaba de anotar en el diario; `finished`: con eso termina. */
  onSaved: (logs: DayLog[], finished: boolean) => void;
  onNothing: () => void;
  onClose: () => void;
}

const TABS = [
  ['escribir', 'Escribir'],
  ['parecido', 'Más o menos'],
  ['buscar', 'Buscar'],
] as const;
type Tab = (typeof TABS)[number][0];

const SIZES = ['Poco', 'Normal', 'Mucho'] as const;
const NOTHING = 'nada';
const FAILED = 'No se pudo guardar. Revisa tu conexión e inténtalo otra vez.';
const PRIMARY =
  'flex min-h-14 w-full items-center justify-center rounded-md bg-accent px-5 text-base font-semibold text-on-accent disabled:opacity-50';

/** 0 si no hubo respuesta. */
async function post(path: string, body: object): Promise<number> {
  try {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return res.status;
  } catch {
    return 0;
  }
}

/** Qué comió en lugar del menú: con sus palabras, lo más parecido o el buscador. Todo va al diario. */
export default function AteSheet({
  open,
  slot,
  instead,
  date,
  diet,
  noNumbers,
  library,
  noted,
  requestFor,
  reread,
  onSaved,
  onNothing,
  onClose,
}: AteSheetProps) {
  const [tab, setTab] = useState<Tab>('escribir');
  const [query, setQuery] = useState('');
  const [labelPhoto, setLabelPhoto] = useState<File | null>(null);
  const [choice, setChoice] = useState<string | null>(null);
  const [size, setSize] = useState<AwaySize>(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  /** Lo que se mandó antes sí estaba guardado. */
  const [arrived, setArrived] = useState(false);
  const busy = useRef(false);
  /** Ids de lo que se mandó sin saber si llegó. */
  const doubt = useRef<string[]>([]);
  /** Reintentar el mismo alimento no lo anota dos veces. */
  const attempt = useRef<{ key: string; id: string } | null>(null);
  const notedRef = useRef<HTMLHeadingElement>(null);
  const { foods, habits, failed, load, add } = library;

  useEffect(() => {
    if (!foods) void load();
  }, [foods, load]);

  const options = awayFor(slot.id, diet);
  const picked = options.find((o) => o.id === choice);
  const items = picked ? awayItems(picked, size) : [];
  const kcal = items.reduce((sum, { slug, grams }) => sum + (VALUES.get(slug)!.kcal * grams) / 100, 0);

  const logOf = (clientId: string, food: FoodRow, servings: number): DayLog => ({
    clientId,
    meal: slot.meal,
    foodName: food.name,
    servingG: Number(food.serving_g),
    servings,
    ...scaleFoodMacros(food, servings),
  });

  /** Una petición a la vez; false si no se guardó. */
  async function save(send: () => Promise<boolean>): Promise<boolean> {
    if (busy.current) return false;
    busy.current = true;
    setSaving(true);
    setError('');
    setArrived(false);
    const saved = await send();
    busy.current = false;
    setSaving(false);
    return saved;
  }

  const showNoted = () =>
    requestAnimationFrame(() => {
      notedRef.current?.focus({ preventScroll: true });
      notedRef.current?.scrollIntoView({ block: 'nearest' });
    });

  /**
   * Manda y dice si quedó en el diario. Sin respuesta, lo busca ahí: quizá sí llegó.
   * Si lo de antes quedó en duda, se aclara primero; ya guardado, no se manda otra cosa
   * encima (`before`): la persona ve qué quedó y decide.
   */
  async function send(path: string, body: object, ids: string[]): Promise<'saved' | 'failed' | 'before'> {
    const inDiary = (logs: DayLog[], wanted: string[]) =>
      wanted.every((id) => logs.some((log) => log.clientId === id));
    if (doubt.current.length > 0) {
      const logs = await reread();
      if (!logs) return 'failed';
      const before = doubt.current;
      doubt.current = [];
      if (inDiary(logs, before)) return before.join() === ids.join() ? 'saved' : 'before';
    }
    dropView(NUTRITION_VIEW);
    const status = await post(path, body);
    if (status >= 200 && status < 300) return 'saved';
    if (status > 0 && status < 500) return 'failed';
    const logs = await reread();
    if (!logs) doubt.current = ids;
    return logs && inDiary(logs, ids) ? 'saved' : 'failed';
  }

  /** Lo de antes ya estaba: se enseña en vez de anotar encima. */
  function tellBefore() {
    setArrived(true);
    showNoted();
  }

  const saveWritten = (written: { foodId: string; servings: number }[], requestId: string) =>
    save(async () => {
      const ids = await Promise.all(written.map((_, i) => stableId(requestId, String(i))));
      const body = { logDate: date, meal: slot.meal, items: written, requestId };
      const result = await send('/api/nutrition/logs', body, ids);
      if (result === 'failed') return false;
      if (result === 'before') tellBefore();
      else {
        const food = (id: string) => foods!.find((f) => f.id === id)!;
        onSaved(written.map(({ foodId, servings }, i) => logOf(ids[i], food(foodId), servings)), true);
      }
      return true;
    });

  const saveAway = () =>
    save(async () => {
      const requestId = requestFor(items);
      const ids = await Promise.all(items.map(({ slug }, i) => stableId(requestId, menuKey(i, slug))));
      const body = { date, meal: slot.meal, items, requestId };
      const result = await send('/api/nutrition/plan/log', body, ids);
      if (result === 'failed') setError(FAILED);
      else if (result === 'before') tellBefore();
      else {
        const logs = items.map(({ slug, grams }, i) => {
          const v = VALUES.get(slug)!;
          const name = picked!.items.find((item) => item.slug === slug)!.one;
          const food = foods?.find((f) => f.slug === slug) ?? {
            name: name.charAt(0).toUpperCase() + name.slice(1),
            serving_g: 100,
            kcal: v.kcal,
            protein_g: v.protein,
            carbs_g: v.carbs,
            fat_g: v.fat,
          };
          return logOf(ids[i], food as FoodRow, Math.round(grams) / 100);
        });
        onSaved(logs, true);
      }
      return result === 'saved';
    });

  const addOne = (food: FoodRow, servings: number) =>
    save(async () => {
      const key = `${food.id}:${servings}`;
      if (attempt.current?.key !== key) attempt.current = { key, id: crypto.randomUUID() };
      const { id } = attempt.current;
      const body = { foodId: food.id, logDate: date, meal: slot.meal, servings, clientId: id };
      const result = await send('/api/nutrition/log', body, [id]);
      if (result === 'failed') {
        setError(FAILED);
        return false;
      }
      attempt.current = null;
      if (result === 'before') tellBefore();
      else {
        onSaved([logOf(id, food, servings)], false);
        showNoted();
      }
      return true;
    });

  async function create(input: FoodCreateInput): Promise<FoodRow | null> {
    try {
      const res = await fetch('/api/foods', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      if (!res.ok) return null;
      const { food } = (await res.json()) as { food: FoodRow };
      add(food);
      return food;
    } catch {
      return null;
    }
  }

  /** Escribir y buscar necesitan la biblioteca. */
  const waiting = failed ? (
    <div role="alert" className="flex flex-col gap-3">
      <p className="text-base text-text">No se pudo cargar la lista de alimentos.</p>
      <button type="button" onClick={() => void load()} className={PRIMARY}>
        Reintentar
      </button>
    </div>
  ) : (
    <div role="status" className="flex flex-col gap-3">
      <span className="sr-only">Cargando alimentos…</span>
      <div className="h-24 animate-pulse rounded-md bg-surface-muted" />
      <div className="h-14 animate-pulse rounded-md bg-surface-muted" />
    </div>
  );

  return (
    <Sheet open={open} tall label="Comí otra cosa" onClose={onClose}>
      <p className="text-sm text-muted">
        {slot.label}, en lugar de «{instead}».
      </p>

      {noted.length > 0 && (
        <section aria-labelledby="ya-anotado" className="flex shrink-0 flex-col gap-2 rounded-lg border border-border p-3">
          <h3 id="ya-anotado" ref={notedRef} tabIndex={-1} className="text-base font-semibold text-text">
            Ya está en tu diario
          </h3>
          {arrived && (
            <p role="status" className="text-sm text-text">
              Lo que mandaste hace un momento sí se guardó. Si falta algo, agrégalo.
            </p>
          )}
          <ul className="flex flex-col gap-1">
            {noted.map((log) => (
              <li key={log.clientId} className="flex justify-between gap-3 text-base text-text">
                <span className="min-w-0 break-words">{log.foodName}</span>
                {log.servingG !== null && (
                  <span className="numeric shrink-0 text-muted">{num(log.servingG * log.servings, 0)} g</span>
                )}
              </li>
            ))}
          </ul>
          <button
            type="button"
            disabled={saving}
            onClick={() => onSaved([], true)}
            className="min-h-12 rounded-md bg-accent-soft px-4 text-base font-semibold text-accent disabled:opacity-50"
          >
            Eso fue todo
          </button>
        </section>
      )}

      <div role="tablist" aria-label="Formas de decirlo" className="grid shrink-0 grid-cols-[1fr_auto_1fr] gap-1 rounded-md bg-surface-muted p-1">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => {
              setError('');
              setTab(id);
            }}
            className={`h-11 whitespace-nowrap rounded-md px-2 text-sm font-semibold ${
              tab === id ? 'bg-surface text-accent' : 'text-muted'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Las pestañas se ocultan sin desmontarse: lo escrito no se pierde al ir a buscar. */}
      <div className={tab === 'escribir' ? 'flex flex-col gap-3' : 'hidden'}>
        <p className="text-sm text-muted">Cuenta también la bebida, las salsas y lo que picaste.</p>
        {foods ? (
          <FoodWriter
            foods={foods}
            usual={habits.usual}
            recentIds={habits.recentIds}
            noNumbers={noNumbers}
            destination={`${date}:${slot.id}`}
            onSave={saveWritten}
            onSearch={(text) => {
              setQuery(text);
              // El buscador se vuelve a montar: con la foto puesta, la leería otra vez.
              setLabelPhoto(null);
              setTab('buscar');
            }}
            onLabel={(photo) => {
              setLabelPhoto(photo);
              setTab('buscar');
            }}
          />
        ) : (
          waiting
        )}
      </div>

      <div className={tab === 'buscar' ? 'flex flex-col gap-3' : 'hidden'}>
        {error && tab === 'buscar' && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        {foods ? (
          <FoodSearch
            // Con otro texto empieza de nuevo: así llega escrito lo que no se encontró.
            key={query}
            startWith={query}
            labelPhoto={labelPhoto}
            foods={foods}
            onSelect={(food, servings) => void addOne(food, servings)}
            onCreate={create}
            noNumbers={noNumbers}
          />
        ) : (
          waiting
        )}
      </div>

      {tab === 'parecido' && (
        <>
          <p className="text-sm text-muted">Elige lo más parecido. Si no quedó exacto, lo corriges en el diario.</p>
          <OptionList
            label="¿A qué se parece?"
            options={[
              ...options.map((o) => ({ value: o.id, label: o.title, hint: awayText(o, 1) })),
              ...(noted.length === 0 ? [{ value: NOTHING, label: 'No comí nada', hint: 'Me la salté' }] : []),
            ]}
            selected={choice}
            onSelect={(id) => {
              setError('');
              setChoice(id);
              setSize(1);
            }}
          />
          {choice && (
            <div className="sticky bottom-[calc(-1*max(1rem,env(safe-area-inset-bottom)))] z-[1] -mx-4 mb-[calc(-1*max(1rem,env(safe-area-inset-bottom)))] flex flex-col gap-3 border-t border-border bg-surface px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
              {picked && (
                <>
                  <div role="group" aria-label="¿Cuánto comiste?" className="grid grid-cols-3 gap-2">
                    {SIZES.map((label, i) => (
                      <button
                        key={label}
                        type="button"
                        aria-pressed={size === i}
                        onClick={() => setSize(i as AwaySize)}
                        className={`h-11 rounded-md text-sm font-semibold ${
                          size === i ? 'bg-accent-soft text-accent' : 'bg-surface-muted text-text'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <p aria-live="polite" className="text-sm text-text">
                    {awayText(picked, size)}
                    {!noNumbers && (
                      <span className="numeric text-muted"> · unas {num(Math.round(kcal / 10) * 10, 0)} kcal</span>
                    )}
                  </p>
                </>
              )}
              {error && (
                <p role="alert" className="text-sm text-danger">
                  {error}
                </p>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={() => (picked ? void saveAway() : onNothing())}
                className={PRIMARY}
              >
                {saving ? 'Guardando…' : picked ? 'Anotar' : 'Listo'}
              </button>
            </div>
          )}
        </>
      )}
    </Sheet>
  );
}
