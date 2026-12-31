'use client';

import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import CookStage from '../../../../components/kitchen/CookStage';
import PlanStage from '../../../../components/kitchen/PlanStage';
import { CARD } from '../../../../components/kitchen/styles';
import NoMenuCard, { knownNoMenu, rememberMenu } from '../../../../components/nutriplan/NoMenuCard';
import { PRIMARY } from '../../../../components/technique/styles';
import { useToday } from '../../../../components/useToday';
import { useWithCopy } from '../../../../components/useWithCopy';
import { cookFewer } from '../../../../lib/kitchen/fewer';
import { lastDay, loadKitchen, saveKitchen, type KitchenState } from '../../../../lib/kitchen/phone';
import { KITCHEN_DAYS, planKitchen } from '../../../../lib/kitchen/plan';
import { cookingDay, dayName, nextSunday } from '../../../../lib/kitchen/text';
import { weekContexts } from '../../../../lib/market/week';
import { buildDayMenu } from '../../../../lib/nutriplan/menu';
import { addSwap, loadDay, saveDay, type DayState, type DayStorage } from '../../../../lib/nutriplan/menu-day';
import type { NutriPlanView } from '../../../../lib/nutriplan/store';
import { addDays } from '../../../../lib/stats/calendar';

const ARROW = 'flex h-14 w-11 shrink-0 items-center justify-center text-text disabled:opacity-50';
/** Se puede planear hasta el mismo día de la semana que entra. */
const DAYS_AHEAD = 7;

/** En modo privado, hasta leer `localStorage` puede fallar. */
function storage(): DayStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Cocina de la semana: cuánto cocer, en qué orden y qué lleva cada recipiente. */
export default function KitchenPage() {
  const today = useToday();
  const { status, body, copy, retry } = useWithCopy<{ plan: NutriPlanView | null }>('/api/nutrition/plan');
  /** Lo que ya se sabía en este teléfono; la respuesta del servidor manda. */
  const [without, setWithout] = useState(false);
  const fresh = status === 'ready' && !copy;
  const said = Boolean(body?.plan?.answers.noMenu);
  const noMenu = said || (!fresh && without);
  const plan = noMenu ? null : (body?.plan ?? null);
  /** null: todavía no se lee del teléfono. */
  const [kept, setKept] = useState<KitchenState | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  /** Los días del menú antes de cambiarlos, para «Deshacer». */
  const [before, setBefore] = useState<Map<string, DayState> | null>(null);

  useEffect(() => setWithout(knownNoMenu()), []);

  useEffect(() => {
    if (!fresh && !said) return;
    rememberMenu(said);
    setWithout(said);
  }, [fresh, said]);

  useEffect(() => {
    if (today) setKept(loadKitchen(storage(), today));
  }, [today]);

  function keep(next: KitchenState) {
    saveKitchen(storage(), next);
    setKept(next);
  }

  const started = kept?.started ?? null;
  const cooked = started?.kitchen.day;
  // La que ya empezó, aunque sea de hace días, y luego de hoy en adelante.
  const days = [
    ...(cooked && cooked < today ? [cooked] : []),
    ...(today ? Array.from({ length: DAYS_AHEAD + 1 }, (_, i) => addDays(today, i)) : []),
  ];
  const day = chosen && days.includes(chosen) ? chosen : (cooked ?? (today && nextSunday(today)));
  const at = days.indexOf(day);

  const gear = kept?.gear;
  const planned = useMemo(() => {
    if (!plan || !gear || !day || day === cooked) return null;
    const contexts = weekContexts(plan, day, storage());
    return {
      kitchen: planKitchen(contexts.map(buildDayMenu), day, gear, plan.answers.tracking === 'portions'),
      fewer: cookFewer(contexts, gear),
    };
    // `before` cambia al cambiar o deshacer el menú: hay que volver a leerlo.
  }, [plan, gear, day, cooked, before]);

  function choose(next: string) {
    setChosen(next);
    setBefore(null);
  }

  function cookLess() {
    const box = storage();
    // Con dos cambios seguidos, «Deshacer» regresa a como estaba antes del primero.
    const saved = new Map(before);
    for (const { date, slot, from, to } of planned!.fewer!.swaps) {
      const state = loadDay(box, date);
      if (!saved.has(date)) saved.set(date, state);
      saveDay(box, date, addSwap(state, slot, from, to));
    }
    setBefore(saved);
  }

  function undo() {
    before!.forEach((state, date) => saveDay(storage(), date, state));
    setBefore(null);
  }

  function toggle(id: string) {
    const { [id]: since, ...rest } = started!.done;
    keep({ ...kept!, started: { ...started!, done: since ? rest : { ...rest, [id]: Date.now() } } });
  }

  if (noMenu) return <NoMenuCard />;

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <div className="flex items-center gap-3">
        <Link
          href="/nutricion"
          aria-label="Volver a nutrición"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-surface-muted text-text"
        >
          <ArrowLeft aria-hidden="true" className="h-5 w-5" />
        </Link>
        <h1 className="min-w-0 text-3xl font-extrabold text-text">Cocina de la semana</h1>
      </div>

      <div className="flex items-center rounded-md bg-surface-muted">
        <button type="button" aria-label="Cocinar antes" disabled={at <= 0} onClick={() => choose(days[at - 1])} className={ARROW}>
          <ChevronLeft aria-hidden="true" className="h-5 w-5" />
        </button>
        <div aria-live="polite" className="min-h-14 min-w-0 flex-1 content-center text-center">
          <p className="text-base font-semibold text-text">{day ? cookingDay(day, today) : '\u00a0'}</p>
          <p className="text-sm text-muted">
            {day ? `para comer hasta el ${dayName(lastDay(day)).toLowerCase()}` : '\u00a0'}
          </p>
        </div>
        <button
          type="button"
          aria-label="Cocinar después"
          disabled={at < 0 || at === days.length - 1}
          onClick={() => choose(days[at + 1])}
          className={ARROW}
        >
          <ChevronRight aria-hidden="true" className="h-5 w-5" />
        </button>
      </div>

      {/* Lo empezado puede ser de un plan anterior: espera a saber cuál es el de ahora. */}
      {started && day === cooked && status !== 'loading' ? (
        <CookStage
          started={started}
          today={today}
          onToggle={toggle}
          onDiscard={() => keep({ ...kept!, started: null })}
          onNext={() => {
            choose(addDays(day, KITCHEN_DAYS));
            window.scrollTo(0, 0);
          }}
        />
      ) : planned && gear ? (
        <>
          {copy && <p className="text-sm text-muted">Sin conexión: sale de tu último plan guardado.</p>}
          <PlanStage
            kitchen={planned.kitchen}
            fewer={planned.fewer}
            gear={gear}
            today={today}
            changed={before !== null}
            stocked={cooked && day <= lastDay(cooked) ? lastDay(cooked) : null}
            onGear={(next) => keep({ ...kept!, gear: next })}
            onFewer={cookLess}
            onUndo={undo}
            onStart={() => {
              keep({ ...kept!, started: { kitchen: planned.kitchen, done: {} } });
              window.scrollTo(0, 0);
            }}
          />
        </>
      ) : status === 'signed-out' ? (
        <section className={`${CARD} flex flex-col gap-4`}>
          <p className="text-base text-text">Entra para ver tu menú: de ahí sale qué cocinar.</p>
          <Link href="/entrar" className={PRIMARY}>
            Entrar con mi correo
          </Link>
        </section>
      ) : status === 'error' ? (
        <section role="alert" className={`${CARD} flex flex-col gap-4`}>
          <p className="text-base text-text">No se pudo cargar tu plan. Revisa tu conexión.</p>
          <button type="button" onClick={() => void retry()} className={PRIMARY}>
            Reintentar
          </button>
        </section>
      ) : status === 'ready' && !plan ? (
        <section className={`${CARD} flex flex-col gap-4`}>
          <p className="text-base text-text">Primero arma tu plan: de tu menú sale qué cocinar.</p>
          <Link href="/nutricion/plan" className={PRIMARY}>
            Armar mi plan
          </Link>
        </section>
      ) : (
        <div role="status" className="flex flex-col gap-4">
          <span className="sr-only">Cargando…</span>
          <div className="h-80 animate-pulse rounded-lg bg-surface-muted" />
          <div className="h-96 animate-pulse rounded-lg bg-surface-muted" />
        </div>
      )}
    </main>
  );
}
