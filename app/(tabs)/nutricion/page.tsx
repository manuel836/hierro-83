'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Camera, ChevronLeft, ChevronRight, PenLine, Plus, Trash2, X } from 'lucide-react';
import { flushSync } from 'react-dom';
import AskLink from '../../../components/ai/AskLink';
import FoodWriter from '../../../components/ai/FoodWriter';
import FoodSearch from '../../../components/FoodSearch';
import MacroBar from '../../../components/MacroBar';
import PlanCard from '../../../components/nutriplan/PlanCard';
import PortionGuide from '../../../components/nutriplan/PortionGuide';
import SavedMeals from '../../../components/SavedMeals';
import TargetsEditor from '../../../components/TargetsEditor';
import CopyNote from '../../../components/session/CopyNote';
import Sheet from '../../../components/Sheet';
import { takeHanded, type Handed } from '../../../lib/ai/handoff';
import { gramsFor, type FoodRow } from '../../../lib/foods/search';
import type { NutritionTarget, TargetsByDay } from '../../../lib/foods/store';
import type { FoodLogDetail, WeekSummary } from '../../../lib/nutrition/store';
import { isPortions, rememberPortions } from '../../../lib/nutriplan/portions';
import { dropView, keepView, NUTRITION_VIEW, readView, Refused, SLOW_MS, viewOwner } from '../../../lib/offline/view';
import type { NutriPlanView } from '../../../lib/nutriplan/store';
import type { MenuMeal } from '../../../lib/nutriplan/types';
import { count, macros, num } from '../../../lib/format';
import { dayStatus, type MacroTotals } from '../../../lib/nutrition/totals';
import type { Meal } from '../../../lib/validation/nutrition';
import type { AppliesTo, FoodCreateInput, FoodPatchInput } from '../../../lib/validation/food';
import { dateParam, toLocalDate } from '../../../lib/stats/calendar';
import type { WeekBrief } from '../../../lib/weekly/types';

const MEAL_ORDER: Meal[] = [
  'desayuno',
  'comida',
  'pre-entreno',
  'cena',
  'snack',
  'otro',
];

const MEAL_LABELS: Record<Meal, string> = {
  desayuno: 'Desayuno',
  comida: 'Comida',
  'pre-entreno': 'Pre-entreno',
  cena: 'Cena',
  snack: 'Snack',
  otro: 'Otro',
};

const TARGET_LABELS: Record<AppliesTo, string> = {
  default: 'Normal',
  training: 'Entreno',
  rest: 'Descanso',
};

const UNDO_MS = 6000;

const CARD = 'rounded-lg border border-border bg-surface p-4';
const PRIMARY =
  'flex h-14 w-full items-center justify-center gap-2 rounded-md bg-accent px-5 text-base font-semibold text-on-accent';
/** Dos en la misma fila: a 320 px solo caben con letra chica. */
const HALF =
  'flex min-h-12 min-w-0 items-center justify-center gap-2 rounded-md bg-surface-muted px-2 text-center text-sm font-semibold text-text';
const ICON_BUTTON = 'flex h-12 w-12 shrink-0 items-center justify-center rounded-md';

const PANEL_TABS = [
  ['buscar', 'Buscar'],
  ['escribir', 'Escribir'],
  ['comidas', 'Mis comidas'],
  ['copiar', 'Copiar'],
] as const;
type PanelTab = (typeof PANEL_TABS)[number][0];

const FALLBACK: NutritionTarget = { kcal: 2600, proteinG: 200, carbsG: 270, fatG: 80 };

/** Fecha de hoy en America/Mexico_City, formato YYYY-MM-DD. */
function todayLocal(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City',
  }).format(new Date());
}

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

interface DayResponse {
  date: string;
  logs: FoodLogDetail[];
  totals: MacroTotals;
  dayType?: AppliesTo;
}

interface TargetsResponse {
  targets?: TargetsByDay;
  target?: NutritionTarget;
}

/** Lo que se pinta al abrir mientras llega lo de ahora. Solo el día de hoy, y con su plan. */
interface SavedDay {
  day: DayResponse;
  goals: TargetsResponse;
  plan: NutriPlanView | null;
  review: WeekBrief | null;
}
const NO_SIGNAL = 'Sin señal no se puede añadir comida.';

function savedDay(date: string): SavedDay | null {
  const saved = date === todayLocal() ? readView<SavedDay>(NUTRITION_VIEW) : null;
  if (saved?.day?.date !== date || !saved.goals) return null;
  // Si cambió a porciones después, lo guardado enseñaría calorías.
  return (saved.plan?.answers.tracking === 'portions') === isPortions() ? saved : null;
}

/** En modo privado, hasta leer `localStorage` puede fallar. */
function phone(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Media de los últimos 7 días con registro. Si no carga, se puede reintentar. */
function WeeklySummary({ date, version }: { date: string; version: number }) {
  const [week, setWeek] = useState<WeekSummary | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setFailed(false);
    fetch(`/api/nutrition/summary?date=${date}`)
      .then(async (res) => {
        const body = (await res.json()) as WeekSummary;
        if (!res.ok || typeof body.daysCounted !== 'number') throw new Error('summary_failed');
        if (active) setWeek(body);
      })
      .catch(() => {
        if (!active) return;
        setWeek(null);
        setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [date, version, retry]);

  return (
    <section aria-label="Promedio reciente" className={`${CARD} flex flex-col gap-2`}>
      <h2 className="text-lg font-bold text-text">Promedio reciente</h2>
      {failed ? (
        <>
          <p className="text-sm text-muted">No se pudo calcular el promedio.</p>
          <button
            type="button"
            onClick={() => setRetry((n) => n + 1)}
            className="h-12 rounded-md bg-surface-muted px-4 text-sm font-semibold text-text"
          >
            Reintentar
          </button>
        </>
      ) : week === null ? (
        <p className="text-sm text-muted">Calculando…</p>
      ) : week.daysCounted === 0 ? (
        <p className="text-sm text-muted">Todavía no hay días con registro.</p>
      ) : (
        <>
          <p className="text-base text-text">
            {num(week.mean.kcal, 0)} kcal · P {num(week.mean.proteinG, 0)} g al día
          </p>
          <p className="text-sm text-muted">
            {week.daysCounted === 1
              ? 'De tu último día con registro.'
              : `De tus últimos ${week.daysCounted} días con registro.`}
          </p>
        </>
      )}
    </section>
  );
}

/**
 * Página de nutrición — diario por comida (S14, T6; F02).
 * MacroBar con totales frente al objetivo del tipo de día y diario
 * agrupado por comida; añadir, corregir y objetivos van en paneles. Un
 * día sin registros dice "Sin registros hoy", nunca 0 kcal como estado.
 * La corrección de porción recalcula los macros en el servidor (PATCH).
 */
export default function NutricionPage() {
  const [date, setDate] = useState(todayLocal);
  const [logs, setLogs] = useState<FoodLogDetail[]>([]);
  const [totals, setTotals] = useState<MacroTotals>({
    kcal: 0,
    proteinG: 0,
    carbsG: 0,
    fatG: 0,
  });
  const [targets, setTargets] = useState<TargetsByDay>({
    default: FALLBACK,
    training: FALLBACK,
    rest: FALLBACK,
  });
  const [suggested, setSuggested] = useState<AppliesTo>('default');
  /** Elección manual del objetivo, por fecha. */
  const [chosen, setChosen] = useState<Record<string, AppliesTo>>({});
  const [foods, setFoods] = useState<FoodRow[]>([]);
  const [meal, setMeal] = useState<Meal>('desayuno');
  const [favorites, setFavorites] = useState<string[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [usual, setUsual] = useState<Record<string, number>>({});
  /** Plan de alimentación a la medida; null si no hay. */
  const [plan, setPlan] = useState<NutriPlanView | null>(null);
  const [review, setReview] = useState<WeekBrief | null>(null);
  /** Ya se supo si hay plan: antes de eso no se sabe si quiere ver números. */
  const [planKnown, setPlanKnown] = useState(false);
  const [loading, setLoading] = useState(true);
  /** Ya cargó una vez. */
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);
  /** Se ve lo guardado porque lo de ahora no llega. */
  const [old, setOld] = useState(false);
  const [actionError, setActionError] = useState('');
  const [editing, setEditing] = useState<Record<string, string>>({});
  /** Registro cuya corrección no es una cantidad válida. */
  const [badServings, setBadServings] = useState('');
  const [deleted, setDeleted] = useState<Array<{ id: string; name: string }>>([]);
  const [showTargets, setShowTargets] = useState(false);
  const [adding, setAdding] = useState(false);
  const [panelTab, setPanelTab] = useState<PanelTab>('buscar');
  const [goalOpen, setGoalOpen] = useState(false);
  /** FoodWriter se monta al abrir su pestaña, para no pedir el permiso antes. */
  const [writerUsed, setWriterUsed] = useState(false);
  /** Lo que FoodWriter entiende solo: una foto de aquí, o lo que mandó otra pantalla. */
  const [given, setGiven] = useState<Pick<Handed, 'photo' | 'text'> | null>(null);
  const [labelPhoto, setLabelPhoto] = useState<File | null>(null);
  const handed = useRef<Handed | null>(null);
  const lastGiven = useRef(given);
  lastGiven.current = given;
  const searchPane = useRef<HTMLDivElement>(null);
  /** Registro abierto en el panel de corrección. */
  const [openLog, setOpenLog] = useState('');
  const [version, setVersion] = useState(0);
  const latest = useRef(date);
  /** clientIds de intentos que fallaron, por registro repetible. */
  const failed = useRef(new Map<string, string[]>());
  const undoTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const wasToday = useRef(true);
  latest.current = date;
  const knownPlan = useRef(false);
  const addingNow = useRef(false);
  addingNow.current = adding;
  /** Lo que se lee al llegar una foto, que puede tardar más que un repintado. */
  const onScreen = useRef({ plan, foods });
  onScreen.current = { plan, foods };

  const turn = useRef(0);
  /** La petición más nueva que ya contestó: una vieja que llega tarde no la pisa. */
  const newest = useRef(0);
  /** El día que se está viendo de lo guardado. */
  const fromPhone = useRef('');
  const foodsKnown = useRef(false);

  const showDay = useCallback(({ day, goals, plan, review }: Omit<SavedDay, 'plan'> & { plan?: SavedDay['plan'] }) => {
    const single = goals.target ?? FALLBACK;
    setLogs(day.logs ?? []);
    setTotals(day.totals);
    setSuggested(goals.targets ? (day.dayType ?? 'default') : 'default');
    setTargets(goals.targets ?? { default: single, training: single, rest: single });
    setReview(review);
    // Si esta vez no llegó, se conserva el que había.
    if (plan === undefined) return;
    knownPlan.current = true;
    setPlanKnown(true);
    setPlan(plan);
  }, []);

  const load = useCallback(async (day: string, silent = false) => {
    const mine = ++turn.current;
    const owner = viewOwner();
    setError(false);
    if (!silent) {
      const saved = savedDay(day);
      if (saved) showDay(saved);
      fromPhone.current = saved ? day : '';
      setOld(false);
      setLoading(!saved);
    }
    const slow = setTimeout(() => {
      if (fromPhone.current === day && latest.current === day) setOld(true);
    }, SLOW_MS);
    try {
      const [dayRes, foodsRes, targetRes, planBody, reviewBody] = await Promise.all([
        fetch(`/api/nutrition/${day}`),
        fetch('/api/foods'),
        fetch('/api/nutrition/targets'),
        // El plan es un extra: si falla, el diario se muestra igual.
        fetch('/api/nutrition/plan')
          .then(async (res) =>
            res.ok ? ((await res.json()) as { plan: NutriPlanView | null }) : null,
          )
          .catch(() => null),
        fetch('/api/review?brief')
          .then(async (res) => (res.ok ? ((await res.json()) as { review: WeekBrief }) : null))
          .catch(() => null),
      ]);
      if (!dayRes.ok || !foodsRes.ok || !targetRes.ok) {
        const refused = [dayRes, foodsRes, targetRes].some((res) => !res.ok && res.status < 500);
        throw refused ? new Refused() : new Error('nutrition_load_failed');
      }
      const dayBody = (await dayRes.json()) as DayResponse;
      const foodsBody = (await foodsRes.json()) as {
        foods: FoodRow[];
        favoriteIds?: string[];
        recentIds?: string[];
        usual?: Record<string, number>;
      };
      const goals = (await targetRes.json()) as TargetsResponse;
      if (latest.current !== day || mine < newest.current) return;
      // Quien va por porciones no debe ver calorías solo porque su plan no cargó.
      if (!planBody && !knownPlan.current && isPortions()) throw new Error('plan_load_failed');
      newest.current = mine;
      fromPhone.current = '';
      setOld(false);
      const review = reviewBody?.review ?? null;
      showDay({ day: dayBody, goals, review, plan: planBody ? (planBody.plan ?? null) : undefined });
      setFoods(foodsBody.foods ?? []);
      setFavorites(foodsBody.favoriteIds ?? []);
      setRecentIds(foodsBody.recentIds ?? []);
      setUsual(foodsBody.usual ?? {});
      if (planBody) {
        rememberPortions(planBody.plan?.answers.tracking === 'portions');
        const view: SavedDay = { day: { ...dayBody, date: day }, goals, plan: planBody.plan ?? null, review };
        if (day === todayLocal()) keepView(NUTRITION_VIEW, view, owner);
      }
      foodsKnown.current = true;
      setLoaded(true);
    } catch (reason) {
      if (latest.current !== day || mine < newest.current) return;
      if (fromPhone.current === day && !(reason instanceof Refused)) {
        setOld(true);
        // La hoja que pidió abrir no puede: sin esto se abriría sola mucho después. Lo que mandó otra pantalla sí espera.
        if (addingNow.current && !foodsKnown.current && !handed.current) {
          setAdding(false);
          setGiven(null);
          setWriterUsed(false);
          setActionError(NO_SIGNAL);
        }
      } else setError(true);
    } finally {
      clearTimeout(slow);
      if (latest.current === day) setLoading(false);
    }
  }, [showDay]);

  // «Ver diario», desde el menú de otro día.
  useLayoutEffect(() => {
    const day = dateParam(new URLSearchParams(window.location.search).get('fecha'));
    if (day) setDate(day);
  }, []);

  // Antes de pintar: así no parpadea el esqueleto.
  useLayoutEffect(() => {
    wasToday.current = date === todayLocal();
    setActionError('');
    setAdding(false);
    setGoalOpen(false);
    setOpenLog('');
    void load(date);
  }, [date, load]);

  useEffect(() => {
    if (!old) return;
    const again = () => void load(latest.current);
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, [old, load]);

  // Va después de lo de arriba, que cierra la hoja. En una referencia, porque solo se entrega una vez.
  useEffect(() => {
    handed.current ??= takeHanded('comida');
    if (!handed.current) return;
    setGiven(handed.current);
    setWriterUsed(true);
    setPanelTab('escribir');
    setAdding(true);
  }, []);

  // La app puede volver al frente al día siguiente sin recargarse.
  useEffect(() => {
    function onVisible() {
      if (document.visibilityState === 'visible' && wasToday.current) setDate(todayLocal());
    }
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  const refresh = useCallback(async () => {
    // Algo cambió: si la recarga falla, lo de antes no se vuelve a enseñar.
    dropView(NUTRITION_VIEW);
    setVersion((v) => v + 1);
    await load(latest.current, true);
  }, [load]);

  const targetType = chosen[date] ?? suggested;
  const target = targets[targetType];
  const status = dayStatus(totals, target);

  const grouped = useMemo(() => {
    const map = new Map<Meal, FoodLogDetail[]>();
    for (const log of logs) {
      const list = map.get(log.meal) ?? [];
      list.push(log);
      map.set(log.meal, list);
    }
    return MEAL_ORDER.filter((m) => map.has(m)).map((m) => ({
      meal: m,
      logs: map.get(m) ?? [],
    }));
  }, [logs]);

  /**
   * Envía un cambio; avisa si falla y devuelve la respuesta si salió bien.
   * La respuesta con el error `expected` también se devuelve, sin avisar.
   */
  async function send(
    url: string,
    method: string,
    body?: object,
    expected?: string,
  ): Promise<Response | null> {
    setActionError('');
    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (res.ok) return res;
      if (expected && ((await res.clone().json()) as { error?: string }).error === expected) {
        return res;
      }
    } catch {
      // Sin conexión: mismo aviso que un error del servidor.
    }
    setActionError('No se pudo guardar el cambio. Inténtalo otra vez.');
    return null;
  }

  async function handleSelect(food: FoodRow, servings: number) {
    // Solo un intento ya fallido presta su clientId; uno en curso es otro registro.
    const key = `${date}:${meal}:${food.id}:${servings}`;
    let clientId = failed.current.get(key)?.shift() ?? crypto.randomUUID();
    const post = (expected?: string) =>
      send(
        '/api/nutrition/log',
        'POST',
        { foodId: food.id, logDate: date, meal, servings, clientId },
        expected,
      );
    let res = await post('log_deleted');
    if (res && !res.ok) {
      clientId = crypto.randomUUID();
      res = await post();
    }
    if (!res) {
      failed.current.set(key, [...(failed.current.get(key) ?? []), clientId]);
      return;
    }
    await refresh();
  }

  async function handleWritten(
    items: { foodId: string; servings: number }[],
    requestId: string,
  ): Promise<boolean> {
    const before = lastGiven.current;
    const res = await send('/api/nutrition/logs', 'POST', { logDate: date, meal, items, requestId });
    if (!res) {
      // FoodWriter ya avisa. Si cerró la hoja, el aviso de la página es el único que ve.
      if (addingNow.current) setActionError('');
      return false;
    }
    // Si mientras tanto tomó otra foto, la hoja ya es de esa.
    if (lastGiven.current === before) setAdding(false);
    void refresh();
    return true;
  }

  /** El diario de este día, recién leído; null si no se pudo. */
  async function readDay(): Promise<Pick<DayResponse, 'dayType' | 'logs'> | null> {
    try {
      const res = await fetch(`/api/nutrition/${date}`);
      if (!res.ok) return null;
      const { logs = [], dayType } = (await res.json()) as DayResponse;
      return { logs, dayType };
    } catch {
      return null;
    }
  }

  /** La comida del menú de este día que se parece a lo de la foto. El armado de menús se carga hasta aquí. */
  async function findPlanned(items: { foodId: string; grams: number }[]): Promise<MenuMeal | null> {
    const [{ pendingMeals }, { plannedAs }, day] = await Promise.all([
      import('../../../lib/nutriplan/today'),
      import('../../../lib/nutriplan/planned'),
      // Con un diario viejo ofrecería lo que ya anotó en otra pantalla.
      readDay(),
    ]);
    if (!day) return null;
    const { plan, foods } = onScreen.current;
    // Los alimentos propios no vienen en ningún menú, pero cuentan como algo de más.
    const seen = items.flatMap(({ foodId, grams }) => {
      const food = foods.find((one) => one.id === foodId);
      return food ? [{ slug: (food.user_id === null && food.slug) || `propio-${food.id}`, kcal: (food.kcal * grams) / Number(food.serving_g) }] : [];
    });
    const context = { today: toLocalDate(new Date()), suggested: day.dayType ?? 'default' };
    return plannedAs(seen, await pendingMeals(plan, date, phone(), day.logs, context));
  }

  async function savePlanned(meal: MenuMeal) {
    const before = lastGiven.current;
    const { registerPlanned } = await import('../../../lib/nutriplan/today');
    const result = await registerPlanned(plan!, date, meal, phone(), {
      read: async () => (await readDay())?.logs ?? null,
      post: fetch,
    });
    if (result === 'saved') {
      if (lastGiven.current === before) setAdding(false);
      void refresh();
    }
    return result;
  }

  function searchFor(text: string) {
    flushSync(() => setPanelTab('buscar'));
    const input = searchPane.current?.querySelector<HTMLInputElement>('input[type="search"]');
    if (!input) return;
    // FoodSearch no recibe texto inicial: se escribe como si lo tecleara la persona.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
  }

  async function handleCreate(input: FoodCreateInput): Promise<FoodRow | null> {
    const res = await send('/api/foods', 'POST', input);
    if (!res) return null;
    const { food } = (await res.json()) as { food: FoodRow };
    await refresh();
    return food;
  }

  async function handleUpdate(id: string, input: FoodPatchInput): Promise<FoodRow | null> {
    const res = await send(`/api/foods/${id}`, 'PATCH', input);
    if (!res) return null;
    const { food } = (await res.json()) as { food: FoodRow };
    await refresh();
    return food;
  }

  async function handleHide(id: string, hidden: boolean): Promise<boolean> {
    const res = await send(`/api/foods/${id}${hidden ? '' : '/restore'}`, hidden ? 'DELETE' : 'POST');
    if (!res) return false;
    await refresh();
    return true;
  }

  async function handlePatch(logId: string) {
    if (editing[logId] === undefined) return;
    const servings = Number(editing[logId]);
    if (!(servings >= 0.01 && servings <= 100)) {
      setBadServings(logId);
      return;
    }
    setBadServings('');
    if (!(await send(`/api/nutrition/log/${logId}`, 'PATCH', { servings }))) return;
    setOpenLog('');
    setEditing((prev) => {
      const next = { ...prev };
      delete next[logId];
      return next;
    });
    await refresh();
  }

  async function handleDelete(log: FoodLogDetail) {
    if (!(await send(`/api/nutrition/log/${log.id}`, 'DELETE'))) return;
    setOpenLog('');
    setDeleted((prev) => [...prev, { id: log.id, name: log.foodName }]);
    undoTimers.current.set(
      log.id,
      setTimeout(() => setDeleted((prev) => prev.filter((d) => d.id !== log.id)), UNDO_MS),
    );
    await refresh();
  }

  async function handleUndo(logId: string) {
    // Sin temporizador, el aviso sigue ahí si la restauración falla.
    clearTimeout(undoTimers.current.get(logId));
    if (!(await send(`/api/nutrition/log/${logId}/restore`, 'POST'))) return;
    setDeleted((prev) => prev.filter((d) => d.id !== logId));
    await refresh();
  }

  async function toggleFavorite(foodId: string) {
    const was = favorites.includes(foodId);
    const flip = (on: boolean) =>
      setFavorites((prev) =>
        on ? [...prev.filter((id) => id !== foodId), foodId] : prev.filter((id) => id !== foodId),
      );
    flip(!was);
    if (!(await send(`/api/foods/${foodId}/favorite`, was ? 'DELETE' : 'POST'))) flip(was);
  }

  function gramsLabel(log: FoodLogDetail): string {
    return log.servingG ? ` · ${num(gramsFor(log.servings, log.servingG))} g` : '';
  }

  const isToday = date === todayLocal();
  const dateLabel = new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(new Date(`${date}T12:00:00Z`));
  const targetNote = chosen[date]
    ? 'Elegido por ti.'
    : suggested === 'training'
      ? 'Hay un entreno terminado.'
      : suggested === 'rest'
        ? 'Día sin entreno.'
        : '';
  const logOpen = logs.find((l) => l.id === openLog);
  const panelOpen = (adding && loaded) || goalOpen || Boolean(logOpen);
  const errorText = actionError && (
    <p role="alert" className="text-sm text-danger">
      {actionError}
    </p>
  );

  const portionsOnly = plan?.answers.tracking === 'portions';

  /** Los alimentos no se guardan en el teléfono: sin ellos la hoja no abre. */
  const locked = old && !loaded;

  function showTab(tab: PanelTab) {
    if (tab === 'escribir') setWriterUsed(true);
    setPanelTab(tab);
  }

  function openAdd(target?: Meal, tab: PanelTab = 'buscar') {
    if (locked) {
      setActionError(NO_SIGNAL);
      return;
    }
    if (target) setMeal(target);
    showTab(tab);
    setActionError('');
    setAdding(true);
  }

  function takePhoto(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const photo = input.files?.[0];
    // Vacío, para poder elegir la misma foto otra vez.
    input.value = '';
    if (!photo) return;
    if (!locked) setGiven({ photo });
    openAdd(undefined, 'escribir');
  }

  const diary = (
    <div className={`${CARD} flex flex-col divide-y divide-border py-1`}>
      {MEAL_ORDER.map((m) => {
        const mealLogs = grouped.find((g) => g.meal === m)?.logs ?? [];
        if (m === 'otro' && mealLogs.length === 0) return null;
        return (
          <section key={m} aria-label={MEAL_LABELS[m]} className="py-1">
            <div className="flex items-center gap-2">
              <h2 className="min-w-0 flex-1 text-base font-bold text-text">{MEAL_LABELS[m]}</h2>
              {mealLogs.length > 0 && (
                <span className="text-sm tabular-nums text-muted">
                  {num(mealLogs.reduce((sum, l) => sum + l.kcal, 0), 0)} kcal
                </span>
              )}
              <button
                type="button"
                aria-label={`Añadir a ${MEAL_LABELS[m].toLowerCase()}`}
                onClick={() => openAdd(m)}
                className={`${ICON_BUTTON} -mr-2 text-accent`}
              >
                <Plus aria-hidden="true" className="h-5 w-5" />
              </button>
            </div>
            {mealLogs.length > 0 && (
              <ul className="flex flex-col">
                {mealLogs.map((log) => (
                  <li key={log.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setBadServings('');
                        setActionError('');
                        setEditing((prev) => {
                          const next = { ...prev };
                          delete next[log.id];
                          return next;
                        });
                        setOpenLog(log.id);
                      }}
                      className="flex min-h-[3.5rem] w-full items-center gap-3 py-1 text-left"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-base text-text">{log.foodName}</span>
                        <span className="block break-words text-sm text-muted">
                          {count(log.servings, 'porción', 'porciones')}
                          {gramsLabel(log)} · {macros(log)}
                        </span>
                      </span>
                      <span className="numeric shrink-0 text-base text-text">{num(log.kcal, 0)} kcal</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 bg-bg p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-3xl font-extrabold text-text">Nutrición</h1>
        <div className="flex items-center rounded-md bg-surface-muted">
          <button
            type="button"
            aria-label="Día anterior"
            onClick={() => setDate((d) => shiftDate(d, -1))}
            className="flex h-12 w-11 shrink-0 items-center justify-center text-text"
          >
            <ChevronLeft aria-hidden="true" className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setDate(todayLocal())}
            className="h-12 min-w-[4.5rem] px-1 text-sm font-semibold text-text"
          >
            <span className="inline-block first-letter:uppercase">{isToday ? 'Hoy' : dateLabel}</span>
            {!isToday && <span className="sr-only">, volver a hoy</span>}
          </button>
          <button
            type="button"
            aria-label="Día siguiente"
            onClick={() => setDate((d) => shiftDate(d, 1))}
            className="flex h-12 w-11 shrink-0 items-center justify-center text-text"
          >
            <ChevronRight aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
      </div>

      {loading ? (
        <div role="status" className="flex flex-col gap-4">
          <span className="sr-only">Cargando diario…</span>
          <div className="h-56 animate-pulse rounded-lg bg-surface-muted" />
          <div className="h-14 animate-pulse rounded-md bg-surface-muted" />
          <div className="h-[5.25rem] animate-pulse rounded-lg bg-surface-muted" />
          <div className="h-64 animate-pulse rounded-lg bg-surface-muted" />
        </div>
      ) : error ? (
        <div className={`${CARD} flex flex-col gap-3`}>
          <p className="text-base text-text">No se pudo cargar el diario.</p>
          {errorText}
          <button type="button" onClick={() => void load(date)} className={PRIMARY}>
            Reintentar
          </button>
        </div>
      ) : (
        <>
          {old && (
            <div className="flex flex-col gap-2">
              <CopyNote />
              <button type="button" onClick={() => void load(date)} className={HALF}>
                Reintentar
              </button>
            </div>
          )}
          {portionsOnly ? (
            <PortionGuide target={target} method={plan.answers.method} isToday={isToday} />
          ) : (
            <MacroBar
              totals={totals}
              target={target}
              status={status}
              isToday={isToday}
              targetLabel={TARGET_LABELS[targetType]}
              onTargetPress={() => setGoalOpen(true)}
              onlyProtein={plan?.answers.tracking === 'protein'}
            />
          )}

          <button type="button" onClick={() => openAdd()} className={PRIMARY}>
            <Plus aria-hidden="true" className="h-5 w-5" />
            Añadir comida
          </button>

          <div className="grid grid-cols-2 gap-2">
            <label
              className={`${HALF} cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent`}
            >
              <Camera aria-hidden="true" className="h-5 w-5 shrink-0" />
              Foto del plato
              <input type="file" accept="image/*" onChange={takePhoto} className="sr-only" />
            </label>
            <button type="button" onClick={() => openAdd(undefined, 'escribir')} className={HALF}>
              <PenLine aria-hidden="true" className="h-5 w-5 shrink-0" />
              Escribirlo
            </button>
          </div>

          <PlanCard plan={plan} review={review} />
          <AskLink from="comida" />

          {portionsOnly ? (
            <details>
              <summary className="flex min-h-12 cursor-pointer items-center justify-center rounded-md bg-surface-muted px-4 text-sm font-semibold text-text">
                Mi diario con números
              </summary>
              <div className="pt-4">{diary}</div>
            </details>
          ) : (
            <>
              {diary}
              <WeeklySummary date={date} version={version} />
            </>
          )}

          <Sheet
            open={goalOpen}
            label="Objetivo del día"
            onClose={() => {
              setGoalOpen(false);
              setShowTargets(false);
            }}
          >
            <div role="group" aria-label="Tipo de día" className="grid shrink-0 grid-cols-3 gap-2">
              {(Object.keys(TARGET_LABELS) as AppliesTo[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={targetType === key}
                  onClick={() => setChosen((prev) => ({ ...prev, [date]: key }))}
                  className={`h-12 rounded-md text-sm font-semibold ${
                    targetType === key ? 'bg-accent-soft text-accent' : 'bg-surface-muted text-text'
                  }`}
                >
                  {TARGET_LABELS[key]}
                </button>
              ))}
            </div>
            {targetNote && <p className="text-sm text-muted">{targetNote}</p>}
            <button
              type="button"
              aria-expanded={showTargets}
              // Con las de antes se guardarían encima de las de ahora.
              disabled={!loaded}
              onClick={() => setShowTargets((v) => !v)}
              className="h-12 shrink-0 text-sm font-semibold text-accent"
            >
              {showTargets ? 'Cerrar objetivos' : 'Editar objetivos'}
            </button>
            {showTargets && goalOpen && (
              <TargetsEditor
                targets={targets}
                labels={TARGET_LABELS}
                initial={targetType}
                onSaved={() => void refresh()}
              />
            )}
          </Sheet>

          {logOpen && (
            <Sheet open label={logOpen.foodName} onClose={() => setOpenLog('')}>
              <p className="text-sm text-muted">
                {num(logOpen.kcal, 0)} kcal{gramsLabel(logOpen)} · {macros(logOpen)}
              </p>
              <label className="flex flex-col gap-2">
                <span className="text-sm font-semibold text-text">Porciones</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min={0.25}
                  step={0.25}
                  value={editing[logOpen.id] ?? logOpen.servings}
                  onChange={(e) => {
                    setBadServings('');
                    setEditing((prev) => ({ ...prev, [logOpen.id]: e.target.value }));
                  }}
                  aria-label={`Porciones de ${logOpen.foodName}`}
                  className="h-12 w-full rounded-md border border-border-input bg-surface px-3 text-base text-text"
                />
              </label>
              {badServings === logOpen.id && (
                <p role="alert" className="text-sm text-danger">
                  Escribe una cantidad entre 0.01 y 100.
                </p>
              )}
              {errorText}
              <button type="button" onClick={() => void handlePatch(logOpen.id)} className={`${PRIMARY} shrink-0`}>
                Corregir
              </button>
              <button
                type="button"
                aria-label={`Borrar ${logOpen.foodName}`}
                onClick={() => void handleDelete(logOpen)}
                className="flex h-12 shrink-0 items-center justify-center gap-2 text-sm font-semibold text-danger"
              >
                <Trash2 aria-hidden="true" className="h-5 w-5" />
                Borrar
              </button>
            </Sheet>
          )}
        </>
      )}

      {/* Fuera de la carga: cambiar de día no debe tirar una revisión a medias. */}
      {loaded && (
        <Sheet open={adding} label="Añadir alimento" onClose={() => setAdding(false)} tall>
          <div role="tablist" aria-label="Formas de añadir" className="grid shrink-0 grid-cols-[auto_auto_auto_auto] gap-1 rounded-md bg-surface-muted p-1">
            {PANEL_TABS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={panelTab === id}
                onClick={() => showTab(id)}
                className={`h-11 whitespace-nowrap rounded-md px-1 text-sm font-semibold ${
                  panelTab === id ? 'bg-surface text-accent' : 'text-muted'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {panelTab !== 'copiar' && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Comida del día">
              {MEAL_ORDER.filter((m) => m !== 'otro' || meal === 'otro').map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMeal(m)}
                  aria-pressed={meal === m}
                  className={`h-11 rounded-full px-3.5 text-sm font-semibold ${
                    meal === m ? 'bg-accent text-on-accent' : 'bg-surface-muted text-text'
                  }`}
                >
                  {MEAL_LABELS[m]}
                </button>
              ))}
            </div>
          )}
          {errorText}
          <div ref={searchPane} className={panelTab === 'buscar' ? '' : 'hidden'}>
            <FoodSearch
              foods={foods}
              recentIds={recentIds}
              favoriteIds={favorites}
              labelPhoto={labelPhoto}
              onSelect={(food, servings) => {
                setAdding(false);
                void handleSelect(food, servings);
              }}
              onCreate={handleCreate}
              onUpdate={handleUpdate}
              onHide={handleHide}
              noNumbers={portionsOnly || !planKnown}
              onToggleFavorite={(id) => void toggleFavorite(id)}
            />
          </div>
          {writerUsed && (
            <div className={panelTab === 'escribir' ? '' : 'hidden'}>
              <FoodWriter
                foods={foods}
                usual={usual}
                recentIds={recentIds}
                noNumbers={portionsOnly || !planKnown}
                destination={`${date}:${meal}`}
                given={given}
                onSave={handleWritten}
                planned={{ date, find: findPlanned, save: savePlanned }}
                onSearch={searchFor}
                onLabel={(photo) => {
                  setLabelPhoto(photo);
                  setPanelTab('buscar');
                }}
              />
            </div>
          )}
          <div className={panelTab === 'comidas' || panelTab === 'copiar' ? '' : 'hidden'}>
            <SavedMeals
              key={date}
              view={panelTab === 'copiar' ? 'copy' : 'meals'}
              date={date}
              meal={meal}
              mealLabels={MEAL_LABELS}
              loggedMeals={grouped.map((g) => g.meal)}
              onLogged={() => void refresh()}
            />
          </div>
        </Sheet>
      )}

      {adding && !loaded && !loading && !old && !error && (
        <p role="status" className="fixed inset-x-4 bottom-24 z-10 mx-auto max-w-md rounded-lg border border-border-input bg-surface p-3 text-center text-sm text-text shadow-lg">
          Abriendo…
        </p>
      )}
      {(deleted.length > 0 || (actionError && !panelOpen && !error)) && (
        <div className="fixed inset-x-0 bottom-24 z-10 mx-auto flex max-w-md flex-col gap-2 px-4">
          {!panelOpen && !error && actionError && (
            <div className="rounded-lg border border-danger bg-surface p-3 shadow-lg">{errorText}</div>
          )}
          {deleted.map((d) => (
            <div
              key={d.id}
              role="status"
              className="flex items-center justify-between gap-2 rounded-lg border border-border-input bg-surface p-3 shadow-lg"
            >
              <span className="min-w-0 break-words text-sm text-text">Borrado: {d.name}</span>
              <button
                type="button"
                onClick={() => void handleUndo(d.id)}
                className="h-12 shrink-0 rounded-md bg-accent px-4 text-sm font-semibold text-on-accent"
              >
                Deshacer
              </button>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
