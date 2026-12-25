'use client';

import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import FoodSwapSheet from '../../../../components/nutriplan/FoodSwapSheet';
import MenuMealCard from '../../../../components/nutriplan/MenuMealCard';
import { num } from '../../../../lib/format';
import { isCooked, loadKitchen } from '../../../../lib/kitchen/phone';
import { buildDayMenu, dishOptions, foodOptions } from '../../../../lib/nutriplan/menu';
import {
  addSwap,
  changeDish,
  forgetDeleted,
  gapText,
  loadDay,
  markFood,
  nextDish,
  pruneDays,
  requestFor,
  saveDay,
  type DayState,
  type DayStorage,
  type FoodList,
} from '../../../../lib/nutriplan/menu-day';
import { describePlan, slotsFor } from '../../../../lib/nutriplan/plan';
import type { NutriPlanView } from '../../../../lib/nutriplan/store';
import type { MenuItem, MenuMeal, SlotId } from '../../../../lib/nutriplan/types';
import { addDays, dateParam, toLocalDate } from '../../../../lib/stats/calendar';
import type { AppliesTo } from '../../../../lib/validation/food';
import type { Meal } from '../../../../lib/validation/nutrition';

const DAY_TYPES: [AppliesTo, string][] = [
  ['default', 'Normal'],
  ['training', 'Entreno'],
  ['rest', 'Descanso'],
];
const TOAST_MS = 6000;
const CARD = 'rounded-lg border border-border bg-surface p-4';
const PRIMARY =
  'flex h-14 w-full items-center justify-center rounded-md bg-accent px-5 text-base font-semibold text-on-accent';
const ARROW = 'flex h-12 w-11 shrink-0 items-center justify-center text-text disabled:opacity-50';

const today = () => toLocalDate(new Date());

/** En modo privado, hasta leer `localStorage` puede fallar. */
function storage(): DayStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

interface Loaded {
  date: string;
  plan: NutriPlanView | null;
  suggested: AppliesTo;
  /** Comidas del diario que ya tienen algo. */
  diary: Set<Meal>;
  /** El diario de este día no cargó; el menú sigue con el plan que ya había. */
  offline: boolean;
}

/** Menú del día: qué y cuánto comer, cambiar lo que no hay y registrar. */
export default function MenuPage(props: { searchParams: Promise<{ fecha?: string }> }) {
  const { fecha } = use(props.searchParams);
  const [date, setDate] = useState(() => dateParam(fecha) ?? today());
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [days, setDays] = useState<Record<string, DayState>>({});
  const daysRef = useRef(days);
  const [open, setOpen] = useState<Set<SlotId>>(new Set());
  const [swapping, setSwapping] = useState<{ slot: SlotId; item: MenuItem } | null>(null);
  /** Por `fecha|comida`. */
  const [sending, setSending] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const busy = useRef(new Set<string>());
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Las marcas van en orden: «Deshacer» no puede llegar antes que la marca. */
  const marks = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef(date);
  const wasToday = useRef(true);
  const [kitchen] = useState(() => loadKitchen(storage(), today()));
  const known = useRef<NutriPlanView | null>(null);
  latest.current = date;

  const update = useCallback((day: string, change: (state: DayState) => DayState) => {
    const next = change(daysRef.current[day] ?? loadDay(storage(), day));
    saveDay(storage(), day, next);
    daysRef.current = { ...daysRef.current, [day]: next };
    setDays(daysRef.current);
  }, []);

  const load = useCallback(
    async (day: string) => {
      setFailed(false);
      setData(null);
      let next: Loaded;
      try {
        const [planRes, dayRes] = await Promise.all([
          fetch('/api/nutrition/plan'),
          fetch(`/api/nutrition/${day}`),
        ]);
        if (!planRes.ok || !dayRes.ok) throw new Error('menu_load_failed');
        const { plan } = (await planRes.json()) as { plan: NutriPlanView | null };
        const body = (await dayRes.json()) as { logs?: { meal: Meal }[]; dayType?: AppliesTo };
        const diary = new Set((body.logs ?? []).map((l) => l.meal));
        next = { date: day, plan, suggested: body.dayType ?? 'default', diary, offline: false };
      } catch {
        if (latest.current !== day) return;
        if (!known.current) {
          setFailed(true);
          return;
        }
        next = { date: day, plan: known.current, suggested: 'default', diary: new Set(), offline: true };
      }
      if (latest.current !== day) return;
      known.current = next.plan;
      update(day, (state) => (next.offline ? state : forgetDeleted(state, next.diary)));
      if (next.plan) {
        const { logged } = daysRef.current[day];
        const first = slotsFor(next.plan.answers).find(
          (s) => !logged?.[s.id] && !next.diary.has(s.meal),
        );
        setOpen(new Set(first ? [first.id] : []));
      }
      setData(next);
    },
    [update],
  );

  useEffect(() => {
    pruneDays(storage(), today());
    return () => clearTimeout(toastTimer.current);
  }, []);

  useEffect(() => {
    setSwapping(null);
    wasToday.current = date === today();
    const { pathname } = window.location;
    window.history.replaceState(null, '', wasToday.current ? pathname : `${pathname}?fecha=${date}`);
    void load(date);
  }, [date, load]);

  // La app puede volver al frente al día siguiente sin recargarse.
  useEffect(() => {
    function onVisible() {
      if (document.visibilityState === 'visible' && wasToday.current) setDate(today());
    }
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  const plan = data?.date === date ? data.plan : null;
  const state = days[date] ?? {};
  const differs =
    !!plan &&
    DAY_TYPES.some(([key]) =>
      (['kcal', 'proteinG', 'carbsG', 'fatG'] as const).some(
        (m) => plan.targets[key][m] !== plan.targets.default[m],
      ),
    );
  // Con la comida ya hecha, el menú no cambia porque ese día entrene: es la que se coció.
  const cooked = isCooked(kitchen, date);
  const dayType = differs ? (state.dayType ?? (cooked ? 'default' : data!.suggested)) : 'default';
  const target = plan?.targets[dayType];
  const context = useMemo(
    () =>
      plan && target
        ? { answers: plan.answers, target, date, overrides: { dishes: state.dishes, foods: state.foods } }
        : null,
    [plan, target, date, state.dishes, state.foods],
  );
  const menu = useMemo(() => (context ? buildDayMenu(context) : null), [context]);
  const meals: MenuMeal[] = menu ? menu.meals.map((m) => state.logged?.[m.slot] ?? m) : [];
  const options = useMemo(
    () =>
      context && swapping
        ? foodOptions(context, swapping.slot, swapping.item.slug).slice(0, 8)
        : [],
    [context, swapping],
  );

  function notify(text: string, undo?: () => void) {
    clearTimeout(toastTimer.current);
    setToast({ text, undo });
    toastTimer.current = setTimeout(() => setToast(null), TOAST_MS);
  }

  /** Cambia las listas en pantalla, sin esperar al servidor. */
  function setFood(slug: string, list: FoodList, on: boolean) {
    const current = known.current;
    if (!current) return;
    const changed = { ...current, answers: markFood(current.answers, slug, list, on) };
    known.current = changed;
    setData((prev) => prev && { ...prev, plan: changed });
  }

  function sendMark(planId: string, slug: string, list: FoodList, on: boolean): Promise<boolean> {
    const result = marks.current.then(async () => {
      try {
        const res = await fetch('/api/nutrition/plan', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ planId, slug, list, on }),
        });
        return res.ok;
      } catch {
        return false;
      }
    });
    marks.current = result;
    return result;
  }

  async function removeFood(item: MenuItem, list: 'unavailable' | 'excluded') {
    if (!plan) return;
    const planId = plan.id;
    const was = plan.answers[list].includes(item.slug);
    const favorite = plan.answers.favorites.includes(item.slug);
    const restore = () => {
      setFood(item.slug, list, was);
      if (favorite) setFood(item.slug, 'favorites', true);
    };
    setSwapping(null);
    setFood(item.slug, list, true);
    notify(`${item.name} ya no sale en tus menús.`, () => {
      setToast(null);
      restore();
      void (async () => {
        let ok = await sendMark(planId, item.slug, list, was);
        if (ok && favorite) ok = await sendMark(planId, item.slug, 'favorites', true);
        if (ok) return;
        setFood(item.slug, list, true);
        notify('No se pudo deshacer. Inténtalo otra vez.');
      })();
    });
    if (await sendMark(planId, item.slug, list, true)) return;
    restore();
    notify(`No se pudo quitar ${item.name.toLowerCase()}. Revisa tu conexión.`);
  }

  function otherDish(meal: MenuMeal) {
    if (!context) return;
    const next = nextDish(
      dishOptions(context, meal.slot, 100).map((d) => d.id),
      state.seen?.[meal.slot] ?? [],
      meal.dishId,
    );
    if (!next) {
      notify('Con lo que puedes comer no hay otro platillo para esta comida.');
      return;
    }
    update(date, (s) => changeDish(s, meal.slot, next.id, next.seen));
  }

  async function logMeal(meal: MenuMeal) {
    const day = date;
    const key = `${day}|${meal.slot}`;
    if (busy.current.has(key)) return;
    const setError = (text: string) => setErrors((prev) => ({ ...prev, [key]: text }));
    const items = meal.items.map(({ slug, grams }) => ({ slug, grams }));
    let request: NonNullable<DayState['requests']>[SlotId];
    busy.current.add(key);
    setSending((prev) => ({ ...prev, [key]: true }));
    setError('');
    try {
      update(day, (s) => {
        const next = requestFor(s, meal.slot, meal.meal, items, () => crypto.randomUUID());
        request = next.state.requests![meal.slot];
        return next.state;
      });
      const res = await fetch('/api/nutrition/plan/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: day, meal: meal.meal, items, requestId: request!.id }),
      });
      if (res.ok) {
        // El id se vuelve a anotar: cambiar de fecha mientras se enviaba pudo borrarlo.
        update(day, (s) => ({
          ...s,
          requests: { ...s.requests, [meal.slot]: request },
          logged: { ...s.logged, [meal.slot]: meal },
        }));
        setData((prev) =>
          prev?.date === day ? { ...prev, diary: new Set([...prev.diary, meal.meal]) } : prev,
        );
      } else {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(
          body.error === 'food_missing'
            ? 'Falta un alimento de este platillo en la biblioteca. Cámbialo y vuelve a registrar.'
            : 'No se pudo registrar. Inténtalo otra vez.',
        );
      }
    } catch {
      setError('Sin conexión: no se registró. Tu menú se queda aquí; inténtalo cuando vuelva la señal.');
    } finally {
      busy.current.delete(key);
      setSending((prev) => ({ ...prev, [key]: false }));
    }
  }

  const isToday = date === today();
  const dateLabel = new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(new Date(`${date}T12:00:00Z`));
  const sum = (key: 'kcal' | 'proteinG' | 'carbsG' | 'fatG') =>
    num(meals.reduce((total, m) => total + m.macros[key], 0), 0);
  const tracking = plan?.answers.tracking;

  function summary() {
    if (!plan || !target) return null;
    /** Cantidad, nombre y meta, si la tiene. */
    let cells: [string, string, string?][];
    if (tracking === 'portions') {
      const { portions } = describePlan(
        plan.answers,
        plan.state,
        { ...plan.targets, default: target },
        date,
      );
      cells = [
        [num(portions.protein), 'palmas de proteína'],
        [num(portions.carbs), 'puños de cereal o fruta'],
        [num(portions.fat), 'pulgares de grasa'],
        [num(portions.vegetables), 'puños de verdura'],
      ];
    } else {
      cells = [
        [sum('kcal'), 'kcal', num(target.kcal, 0)],
        [sum('proteinG'), 'proteína', `${num(target.proteinG, 0)} g`],
      ];
      if (tracking === 'macros') {
        cells.push(
          [sum('carbsG'), 'carbohidrato', `${num(target.carbsG, 0)} g`],
          [sum('fatG'), 'grasa', `${num(target.fatG, 0)} g`],
        );
      }
    }
    return (
      <section aria-label="Resumen del día" className={CARD}>
        <dl className="grid grid-cols-2 gap-3">
          {cells.map(([value, label, goal]) => (
            <div key={label} className="flex min-w-0 flex-col-reverse justify-end">
              <dt className="text-sm text-muted">{label}</dt>
              <dd className="numeric text-xl text-text">
                {value}
                {goal && (
                  <span className="text-sm text-muted">
                    <span className="sr-only"> de</span>
                    <span aria-hidden="true"> /</span> {goal}
                  </span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-3">
        <div className="flex items-center gap-3">
          <Link
            href="/nutricion"
            aria-label="Volver a nutrición"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-surface-muted text-text"
          >
            <ArrowLeft aria-hidden="true" className="h-5 w-5" />
          </Link>
          <h1 className="text-3xl font-extrabold text-text">Tu menú</h1>
        </div>
        <div className="flex items-center rounded-md bg-surface-muted">
          <button
            type="button"
            aria-label="Día anterior"
            onClick={() => setDate((d) => addDays(d, -1))}
            className={ARROW}
          >
            <ChevronLeft aria-hidden="true" className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setDate(today())}
            className="h-12 min-w-[4.5rem] px-1 text-sm font-semibold text-text"
          >
            <span className="inline-block first-letter:uppercase">{isToday ? 'Hoy' : dateLabel}</span>
            {!isToday && <span className="sr-only">, volver a hoy</span>}
          </button>
          <button
            type="button"
            aria-label="Día siguiente"
            disabled={date >= addDays(today(), 6)}
            onClick={() => setDate((d) => addDays(d, 1))}
            className={ARROW}
          >
            <ChevronRight aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
      </div>

      {failed ? (
        <div className={`${CARD} flex flex-col gap-3`}>
          <p role="alert" className="text-base text-text">No se pudo cargar tu menú.</p>
          <button type="button" onClick={() => void load(date)} className={PRIMARY}>
            Reintentar
          </button>
        </div>
      ) : data?.date !== date ? (
        <div role="status" className="flex flex-col gap-4">
          <span className="sr-only">Cargando menú…</span>
          <div className="h-32 animate-pulse rounded-lg bg-surface-muted" />
          <div className="h-80 animate-pulse rounded-lg bg-surface-muted" />
          <div className="h-20 animate-pulse rounded-lg bg-surface-muted" />
        </div>
      ) : !plan || !menu || !target ? (
        <div className={`${CARD} flex flex-col gap-3`}>
          <p className="text-base text-text">
            Todavía no tienes un plan. Contesta unas preguntas y aquí verás qué comer y cuánto.
          </p>
          <Link href="/nutricion/plan" className={PRIMARY}>
            Armar mi plan
          </Link>
        </div>
      ) : (
        <>
          {differs && (
            <div role="group" aria-labelledby="tipo-de-dia" className="grid grid-cols-3 gap-2">
              <p id="tipo-de-dia" className="col-span-3 text-sm font-semibold text-muted">
                Tipo de día
              </p>
              {DAY_TYPES.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={dayType === key}
                  onClick={() => update(date, (s) => ({ ...s, dayType: key }))}
                  className={`h-12 rounded-md text-sm font-semibold ${
                    dayType === key ? 'bg-accent-soft text-accent' : 'bg-surface-muted text-text'
                  }`}
                >
                  {label}
                </button>
              ))}
              {cooked && !state.dayType && (
                <p className="col-span-3 text-sm text-muted">Es el menú de lo que ya cocinaste.</p>
              )}
            </div>
          )}

          {summary()}

          {data.offline && (
            <p className="text-sm text-muted">Sin conexión con tu diario: te muestro el menú que ya tenía.</p>
          )}

          {meals.map((meal) => {
            const key = `${date}|${meal.slot}`;
            return (
              <MenuMealCard
                key={meal.slot}
                meal={meal}
                diaryHref={isToday ? '/nutricion' : `/nutricion?fecha=${date}`}
                open={open.has(meal.slot)}
                showKcal={tracking !== 'portions'}
                logged={!!state.logged?.[meal.slot]}
                already={data.diary.has(meal.meal)}
                sending={!!sending[key]}
                error={errors[key] ?? ''}
                onToggle={() =>
                  setOpen((prev) => {
                    const next = new Set(prev);
                    if (!next.delete(meal.slot)) next.add(meal.slot);
                    return next;
                  })
                }
                onItem={(item) => setSwapping({ slot: meal.slot, item })}
                onOther={() => otherDish(meal)}
                onLog={() => void logMeal(meal)}
              />
            );
          })}

          {menu.gap && (
            <div className={`${CARD} flex flex-col gap-1`}>
              <p className="text-base text-text">{gapText(menu.gap, target, plan.answers.tracking)}</p>
              <Link
                href="/nutricion/plan?rehacer=1"
                className="flex h-11 w-fit items-center text-sm font-semibold text-accent"
              >
                Revisar mis gustos
              </Link>
            </div>
          )}

          <div className="flex flex-wrap gap-x-6">
            <Link
              href="/nutricion/super"
              className="flex h-11 w-fit items-center text-sm font-semibold text-accent"
            >
              Lista del súper
            </Link>
            <Link
              href="/nutricion/cocina"
              className="flex h-11 w-fit items-center text-sm font-semibold text-accent"
            >
              Cocina de la semana
            </Link>
          </div>

          <p className="text-sm text-muted">
            Valores de referencia del USDA.
            {plan.answers.allergens.length > 0 && ' Lee siempre la etiqueta.'}
          </p>

          <FoodSwapSheet
            open={swapping !== null}
            name={swapping?.item.name ?? ''}
            options={options}
            onClose={() => setSwapping(null)}
            onSwap={(slug) => {
              if (!swapping) return;
              const { slot, item } = swapping;
              update(date, (s) => addSwap(s, slot, item.slug, slug));
              setSwapping(null);
            }}
            onRemove={(list) => swapping && void removeFood(swapping.item, list)}
          />
        </>
      )}

      {toast && (
        <div
          role="status"
          className="fixed inset-x-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-[11] mx-auto flex max-w-sm items-center justify-between gap-3 rounded-md bg-text px-4 py-1 text-sm text-surface shadow-lg"
        >
          <p className="min-w-0 break-words py-2">{toast.text}</p>
          {toast.undo && (
            <button type="button" onClick={toast.undo} className="h-11 shrink-0 px-2 font-bold underline">
              Deshacer
            </button>
          )}
        </div>
      )}
    </main>
  );
}
