'use client';

import { ArrowLeft, Camera, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { use, useCallback, useEffect, useMemo, useState } from 'react';
import TicketReader from '../../../../components/ai/TicketReader';
import BasketSummary, { type SummaryNote } from '../../../../components/market/BasketSummary';
import GoodRow from '../../../../components/market/GoodRow';
import GoodSheet from '../../../../components/market/GoodSheet';
import StorePrefsSheet from '../../../../components/market/StorePrefsSheet';
import { useOffers } from '../../../../components/market/useOffers';
import NoMenuCard, { knownNoMenu, rememberMenu } from '../../../../components/nutriplan/NoMenuCard';
import { useToday } from '../../../../components/useToday';
import { takeHanded } from '../../../../lib/ai/handoff';
import { num } from '../../../../lib/format';
import { bulkTips, shoppingPlan } from '../../../../lib/market/basket';
import { AISLES, GOOD_BY_ID, type Aisle } from '../../../../lib/market/goods';
import { needsFor } from '../../../../lib/market/needs';
import type { OwnPrice } from '../../../../lib/market/store';
import {
  STORES,
  STORE_ORDER,
  type Basket,
  type Need,
  type ShopPrefs,
  type StoreId,
} from '../../../../lib/market/types';
import {
  loadLast,
  loadMarks,
  NO_MARKS,
  offerLine,
  offerName,
  periodText,
  placeName,
  saveLast,
  saveMarks,
  toggleMark,
  weekMenus,
  type LastResult,
  type Marks,
  type WeekPlan,
} from '../../../../lib/market/week';
import type { DayStorage } from '../../../../lib/nutriplan/menu-day';
import type { NutriPlanView } from '../../../../lib/nutriplan/store';
import { addDays, dateParam, shortDate } from '../../../../lib/stats/calendar';

const CARD = 'rounded-lg border border-border bg-surface p-4';
const PRIMARY =
  'flex h-14 w-full items-center justify-center rounded-md bg-accent px-5 text-base font-semibold text-on-accent';
const SECONDARY =
  'min-h-12 w-full rounded-md bg-surface-muted px-3 text-base font-semibold text-text';
/** Dos botones en la misma fila: a 320 px solo caben con letra chica. */
const HALF =
  'flex min-h-12 min-w-0 items-center justify-center gap-1.5 rounded-md bg-surface-muted px-2 text-center text-sm font-semibold text-text';
const ARROW =
  'flex h-12 w-11 shrink-0 items-center justify-center text-text disabled:opacity-50';
const AISLE_ORDER = Object.keys(AISLES) as Aisle[];

/** En modo privado, hasta leer `localStorage` puede fallar. */
function storage(): DayStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const goodOf = (need: Need) => GOOD_BY_ID.get(need.good)!;
const byAisle = (a: Need, b: Need) =>
  AISLE_ORDER.indexOf(goodOf(a).aisle) - AISLE_ORDER.indexOf(goodOf(b).aisle);

/** Qué renglones hay, dónde y con qué texto: si no cambia, nada se mueve. */
const shapeOf = ({ stores, choices, missing }: Basket) =>
  JSON.stringify([
    stores,
    choices.map((c) => [c.need.good, c.offer.store, offerLine(c)]),
    missing.map((n) => n.good),
  ]);

/** Con señal débil, a los ocho segundos se sigue con lo guardado. */
const LOAD_TIMEOUT_MS = 8000;

interface Loaded {
  plan: WeekPlan | null;
  prefs: ShopPrefs;
  prices: OwnPrice[];
  /**
   * De qué día es lo que se ve y por qué no es lo de hoy: apenas viene, no hay
   * conexión o el servidor falló. null: recién traído.
   */
  saved: { on: string; why: 'loading' | 'offline' | 'error' } | null;
}

class ServerError extends Error {}

async function fetchList(): Promise<Loaded> {
  const signal = AbortSignal.timeout(LOAD_TIMEOUT_MS);
  const [planRes, marketRes] = await Promise.all([
    fetch('/api/nutrition/plan', { signal }),
    fetch('/api/market', { signal }),
  ]);
  if (!planRes.ok || !marketRes.ok) throw new ServerError();
  const { plan } = (await planRes.json()) as { plan: NutriPlanView | null };
  const { prefs, prices } = (await marketRes.json()) as { prefs: ShopPrefs; prices: OwnPrice[] };
  return { plan: plan && { answers: plan.answers, targets: plan.targets }, prefs, prices, saved: null };
}

/** Lista del súper de la semana: qué comprar, dónde y cuánto se paga. */
export default function ShoppingPage(props: { searchParams: Promise<{ desde?: string }> }) {
  const { desde } = use(props.searchParams);
  const now = useToday();
  /** Día elegido con las flechas, o el que trae el enlace; null: hoy. */
  const [chosen, setChosen] = useState(() => dateParam(desde));
  const start = chosen && chosen > now ? chosen : now;
  const [data, setData] = useState<Loaded | null>(null);
  const [last, setLast] = useState<LastResult | null>(null);
  const [failed, setFailed] = useState(false);
  /** Su plan va sin menú: no hay lista que hacer. */
  const [without, setWithout] = useState(false);
  /** Lo marcado hoy en esta pantalla; antes, y al otro día, se lee del teléfono. */
  const [marked, setMarked] = useState<{ on: string; marks: Marks } | null>(null);
  /** Lo que había antes de «Desmarcar todo». */
  const [cleared, setCleared] = useState<Marks | null>(null);
  const [selected, setSelected] = useState<StoreId | null>(null);
  const [openGood, setOpenGood] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [reading, setReading] = useState(false);
  /** La foto de precios que llegó de otra pantalla. */
  const [handed, setHanded] = useState<File | null>(null);

  useEffect(() => {
    const photo = takeHanded('precios')?.photo;
    if (!photo) return;
    setHanded(photo);
    setReading(true);
  }, []);

  const load = useCallback(async () => {
    setFailed(false);
    const known = knownNoMenu();
    setWithout(known);
    // Lo guardado puede ser de un plan anterior, con menú.
    const kept = known ? null : loadLast(storage());
    if (kept) {
      // Lo guardado se ve al instante; lo nuevo lo reemplaza cuando llega.
      setLast((prev) => prev ?? kept);
      const { plan, prefs, prices, on } = kept;
      setData((prev) => prev ?? { plan, prefs, prices, saved: { on, why: 'loading' } });
    }
    try {
      const next = await fetchList();
      const noMenu = Boolean(next.plan?.answers.noMenu);
      rememberMenu(noMenu);
      setWithout(noMenu);
      setData(next);
    } catch (error) {
      const why = error instanceof ServerError ? 'error' : 'offline';
      if (kept) setData((prev) => prev && { ...prev, saved: { on: kept.on, why } });
      else setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
    const onOnline = () => void load();
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [load]);

  const noMenu = without || Boolean(data?.plan?.answers.noMenu);
  const plan = noMenu ? null : (data?.plan ?? null);
  const city = data?.prefs.city ?? null;
  const needs = useMemo(
    () => (plan ? needsFor(weekMenus(plan, start, storage())).sort(byAisle) : []),
    [plan, start],
  );
  const known = useMemo(() => (last && last.prefs.city === city ? last.offers : {}), [last, city]);
  const { offers, newer, apply, byGood, progress, missed, retry } = useOffers({
    goods: needs.map((n) => n.good).join(','),
    city,
    today: now,
    online: !!data && data.saved === null,
    known,
  });

  useEffect(() => {
    if (!data?.plan || data.saved !== null) return;
    const { prefs, prices } = data;
    saveLast(storage(), { on: now, plan: data.plan, prefs, prices, offers: byGood });
  }, [data, byGood, now]);

  const marks = marked?.on === now ? marked.marks : now ? loadMarks(storage(), now) : NO_MARKS;
  const shopNeeds = needs.filter((n) => !marks.have[n.good]);
  const allOffers = useMemo(() => [...offers, ...(data?.prices ?? [])], [offers, data?.prices]);
  const planWith = (published: typeof offers) =>
    data && shoppingPlan(shopNeeds, [...published, ...data.prices], data.prefs, now);
  const shown = (from: typeof shop) => from?.single.find((b) => b.stores[0] === selected) ?? from?.best;
  const shop = planWith(offers);
  const basket = shown(shop);
  const next = newer && shown(planWith(newer));
  /** Con los precios de hoy algún producto cambiaría de lugar: decide la persona. */
  const moves = !!next && !!basket && shapeOf(next) !== shapeOf(basket);
  useEffect(() => {
    if (newer && !moves) apply();
  }, [newer, moves, apply]);
  const choices = new Map(basket?.choices.map((c) => [c.need.good, c]));
  const tips = data ? bulkTips(shopNeeds, allOffers, data.prefs, now) : [];

  const unpriced = shopNeeds.filter((n) => !choices.has(n.good));
  const listed = shopNeeds.filter((n) => choices.has(n.good));
  const groups: [title: string | null, needs: Need[]][] =
    basket && basket.stores.length > 1
      ? basket.stores.map((s) => [STORES[s], listed.filter((n) => choices.get(n.good)?.offer.store === s)])
      : [[null, listed]];
  const have = needs.filter((n) => marks.have[n.good]);
  const openNeed = needs.find((n) => n.good === openGood);
  const anyMark = needs.some((n) => marks.have[n.good] || marks.done[n.good]);

  function noteFor(): SummaryNote | null {
    const { saved } = data!;
    if (saved && saved.why !== 'loading') {
      const why = saved.why === 'offline' ? 'Sin conexión' : 'No se pudo actualizar';
      return {
        text: `${why}: lista del ${shortDate(saved.on)}`,
        warning: true,
        action: { label: 'Reintentar', run: () => void load() },
      };
    }
    if (progress) return { text: `Actualizando precios… ${progress.done} de ${progress.total}` };
    if (moves) return { text: 'Llegaron los precios de hoy', action: { label: 'Actualizar', run: apply } };
    if (missed) return { text: 'Faltan algunos precios de hoy', action: { label: 'Reintentar', run: retry } };
    return null;
  }

  function keepMarks(next: Marks) {
    saveMarks(storage(), next);
    setMarked({ on: now, marks: next });
  }

  function mark(kind: keyof Marks, good: string) {
    setCleared(null);
    keepMarks(toggleMark(marks, kind, good, now));
  }

  function aisles(items: Need[]) {
    return AISLE_ORDER.map((aisle) => {
      const inAisle = items.filter((n) => goodOf(n).aisle === aisle);
      if (inAisle.length === 0) return null;
      return (
        <div key={aisle}>
          <h3 className="pt-2 text-sm font-semibold text-muted">{AISLES[aisle]}</h3>
          <ul className="divide-y divide-border">{inAisle.map(row)}</ul>
        </div>
      );
    });
  }

  function row(need: Need) {
    return (
      <GoodRow
        key={need.good}
        good={goodOf(need)}
        need={need}
        choice={choices.get(need.good)}
        done={!!marks.done[need.good]}
        onDone={() => mark('done', need.good)}
        onOpen={() => setOpenGood(need.good)}
      />
    );
  }

  if (noMenu) return <NoMenuCard />;

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <div className="flex items-center gap-3">
        <Link
          href="/nutricion/menu"
          aria-label="Volver a tu menú"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-surface-muted text-text"
        >
          <ArrowLeft aria-hidden="true" className="h-5 w-5" />
        </Link>
        <h1 className="min-w-0 text-3xl font-extrabold text-text">Lista del súper</h1>
      </div>

      <div className="flex items-center rounded-md bg-surface-muted">
        <button
          type="button"
          aria-label="Empezar un día antes"
          disabled={start <= now}
          onClick={() => setChosen(addDays(start, -1))}
          className={ARROW}
        >
          <ChevronLeft aria-hidden="true" className="h-5 w-5" />
        </button>
        <p aria-live="polite" className="min-h-12 min-w-0 flex-1 content-center text-center text-sm font-semibold text-text">
          {now ? periodText(start) : '\u00a0'}
        </p>
        <button
          type="button"
          aria-label="Empezar un día después"
          disabled={!now || start >= addDays(now, 6)}
          onClick={() => setChosen(addDays(start, 1))}
          className={ARROW}
        >
          <ChevronRight aria-hidden="true" className="h-5 w-5" />
        </button>
      </div>

      {failed ? (
        <div className={`${CARD} flex flex-col gap-3`}>
          <p role="alert" className="text-base text-text">No se pudo cargar tu lista. Revisa tu conexión.</p>
          <button type="button" onClick={() => void load()} className={PRIMARY}>
            Reintentar
          </button>
        </div>
      ) : !data || !shop ? (
        <div role="status" className="flex flex-col gap-4">
          <span className="sr-only">Cargando tu lista…</span>
          <div className="h-64 animate-pulse rounded-lg bg-surface-muted" />
          <div className="h-80 animate-pulse rounded-lg bg-surface-muted" />
        </div>
      ) : !plan ? (
        <div className={`${CARD} flex flex-col gap-3`}>
          <p className="text-base text-text">Primero arma tu plan: de tu menú sale la lista</p>
          <Link href="/nutricion/plan" className={PRIMARY}>
            Armar mi plan
          </Link>
        </div>
      ) : (
        <>
          <BasketSummary
            plan={shop}
            prefs={data.prefs}
            selected={selected}
            note={noteFor()}
            today={now}
            onSelect={setSelected}
          />

          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setReading(true)} className={HALF}>
              <Camera aria-hidden="true" className="h-5 w-5 shrink-0" />
              Actualizar precios
            </button>
            <button type="button" onClick={() => setChoosing(true)} className={HALF}>
              Mis tiendas
            </button>
          </div>

          {shopNeeds.length === 0 && (
            <p className={`${CARD} text-base text-text`}>Ya tienes todo lo de esta semana.</p>
          )}

          {groups.map(([title, items]) =>
            items.length === 0 ? null : (
              <section key={title ?? 'lista'} aria-label={title ?? 'Lista'} className={CARD}>
                {title && <h2 className="break-words text-lg font-bold text-text">{title}</h2>}
                {aisles(items)}
              </section>
            ),
          )}

          {unpriced.length > 0 && (
            <section aria-label="Sin precio" className={CARD}>
              <h2 className="text-lg font-bold text-text">Sin precio</h2>
              <ul className="divide-y divide-border">{unpriced.map(row)}</ul>
            </section>
          )}

          {have.length > 0 && (
            <details className={`group ${CARD} py-1`}>
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 text-base font-semibold text-text">
                Ya lo tengo ({have.length})
                <ChevronDown aria-hidden="true" className="h-5 w-5 text-muted group-open:rotate-180" />
              </summary>
              <ul className="divide-y divide-border">
                {have.map((need) => (
                  <li key={need.good} className="flex items-center justify-between gap-3 py-1">
                    <span className="min-w-0 break-words text-base text-text">{goodOf(need).name}</span>
                    <button
                      type="button"
                      aria-label={`Regresar ${goodOf(need).name} a la lista`}
                      onClick={() => mark('have', need.good)}
                      className="min-h-11 shrink-0 px-2 text-sm font-semibold text-accent"
                    >
                      Regresar
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}

          {tips.length > 0 && (
            <section aria-label="Compras que rinden" className={CARD}>
              <h2 className="text-lg font-bold text-text">Compras que rinden</h2>
              <ul className="flex flex-col gap-2 pt-2">
                {tips.map(({ offer, weeks, savesPerKg }) => {
                  const perKg = (offer.price * 1000) / offer.grams;
                  return (
                    <li key={offer.good} className="numeric text-base text-text">
                      {GOOD_BY_ID.get(offer.good)!.name} en {placeName(offer.store)}: {offerName(offer)}. Te dura unas{' '}
                      {weeks} semanas y sale {num((savesPerKg / (perKg + savesPerKg)) * 100, 0)} % más barato.
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <Link href="/nutricion/cocina" className={`${SECONDARY} flex items-center justify-center`}>
            Cocina de la semana
          </Link>

          {(anyMark || cleared) && (
            <button
              type="button"
              onClick={() => {
                keepMarks(cleared ?? NO_MARKS);
                setCleared(cleared ? null : marks);
              }}
              className={SECONDARY}
            >
              {cleared ? 'Deshacer: volver a marcar' : 'Desmarcar todo'}
            </button>
          )}

          <div className="text-sm text-muted">
            <p>No incluye sal, ajo, cebolla ni especias.</p>
            <p className="pt-2">
              Precios: PROFECO, Quién es Quién en los Precios (CC BY 4.0), y los que tú anotas. Se actualizan solos cada
              semana y son aproximados.
            </p>
            <p className="pt-2">Las fotos son de referencia y las hizo una IA: la marca y el empaque cambian.</p>
            <a
              href="https://qqp.profeco.gob.mx/"
              target="_blank"
              rel="noreferrer"
              className="flex min-h-11 w-fit items-center font-semibold text-accent"
            >
              qqp.profeco.gob.mx
            </a>
          </div>

          {openNeed && (
            <GoodSheet
              key={openNeed.good}
              good={goodOf(openNeed)}
              need={openNeed}
              offers={allOffers.filter((o) => o.good === openNeed.good)}
              mine={data.prices.filter((p) => p.good === openNeed.good)}
              stores={STORE_ORDER.filter((s) => data.prefs.stores.includes(s))}
              today={now}
              onClose={() => setOpenGood(null)}
              onHave={() => {
                if (!marks.have[openNeed.good]) mark('have', openNeed.good);
                setOpenGood(null);
              }}
              onSaved={(price) =>
                setData((prev) => prev && { ...prev, prices: [price, ...prev.prices.filter((p) => p.id !== price.id)] })
              }
              onDeleted={(id) =>
                setData((prev) => prev && { ...prev, prices: prev.prices.filter((p) => p.id !== id) })
              }
            />
          )}

          {choosing && (
            <StorePrefsSheet
              prefs={data.prefs}
              onClose={() => setChoosing(false)}
              onSaved={(prefs) => {
                setChoosing(false);
                setSelected(null);
                setData((prev) => prev && { ...prev, prefs });
                // Si se guardó, ya hay señal: se trae también lo demás.
                if (data.saved) void load();
              }}
            />
          )}
        </>
      )}

      {/* También sin plan: los precios que lea se quedan guardados para cuando lo arme. */}
      {data && reading && (
        <TicketReader
          stores={STORE_ORDER.filter((s) => data.prefs.stores.includes(s))}
          today={now}
          start={handed ? [handed] : undefined}
          onClose={() => {
            setReading(false);
            setHanded(null);
          }}
          onSaved={(saved) =>
            setData((prev) => {
              const added = new Set(saved.map((p) => p.id));
              return prev && { ...prev, prices: [...saved, ...prev.prices.filter((p) => !added.has(p.id))] };
            })
          }
        />
      )}
    </main>
  );
}
