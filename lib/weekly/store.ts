/**
 * La revisión de la semana contra la base: junta la rutina a la medida y el plan de comida.
 * Cada parte se guarda en su tabla y se aplica entera o nada; si una falla, la otra queda
 * hecha y la siguiente lectura enseña lo que falta. RLS: cada quien lo suyo.
 */
import { driftOf, heavyCardio, lastWeek, type CardioLog } from '../cardio/cardio';
import { listCardioSince } from '../cardio/store';
import type { DbClient } from '../db/client';
import { NutritionError } from '../nutrition/errors';
import { reviewNutrition } from '../nutriplan/review';
import {
  decideNutriReview,
  nutriWeekData,
  openNutriReview,
  saveNutriReview,
  type OpenNutriReview,
} from '../nutriplan/store';
import {
  comingWeek,
  daysOf,
  decideReview,
  openReview,
  proposeReview,
  readTrends,
  reportedPain,
  saveReview,
  type OpenReview,
} from '../planner/store';
import { changesOf } from '../planner/trends';
import { activeOf, listRows, type ProgramInfo } from '../programs/store';
import { seenOf } from '../reviews';
import { ApiError } from '../sessions/store';
import { addDays, daysBetween, toLocalDate } from '../stats/calendar';
import { LIFT_SLUGS } from '../stats/powerlifting';
import { listTechnique } from '../technique/store';
import type { WeekDecideInput, WeekSubmitInput } from '../validation/weekly';
import { weekSleep } from '../wellbeing/rest';
import { getSleepLogs, getWaterDays, readWaterGoal } from '../wellbeing/store';
import { usualWater } from '../wellbeing/water';
import { missing, questionsFor, toNutrition, toTraining } from './ask';
import { EVERY_DAYS, isOpen, joinStatus, nutritionState, WAIT_DAYS } from './due';
import { factLines, foodOf, strengthOf, videosOf, waterOf } from './facts';
import { cuts, joinReviews, orderOf, type JoinInput } from './join';
import type { Half, ReviewStatus, WeekBrief, WeekFacts, WeekReview } from './types';

type OpenFood = OpenNutriReview &
  ReturnType<typeof nutritionState> & { saved?: OpenNutriReview['reviews'][number] };

/** Las dos partes, toque o no revisarlas; null la que no tiene. */
interface Halves {
  today: string;
  training: OpenReview | null;
  nutrition: OpenFood | null;
  /** Las dos por decidir, pero no se contestaron juntas: nadie comprobó que no se estorben. */
  apart: boolean;
}

function halvesOf(today: string, training: OpenReview | null, food: OpenNutriReview | null): Halves {
  const due = !!training && isOpen(training.status);
  // Una rutina sin semanas por revisar ya no marca el paso.
  const pace = training && (due || training.more) && {
    due,
    lastDay: training.done.map((s) => s.date).sort().at(-1) ?? null,
  };
  const state =
    food && nutritionState(food.plan.startedOn, food.reviews, pace || null, today);
  const nutrition = food &&
    state && { ...food, ...state, saved: food.reviews.find((r) => r.week === state.week) };
  const pair = training?.saved?.answers.pair;
  return {
    today,
    training,
    nutrition,
    apart:
      training?.status === 'suggestions' &&
      nutrition?.status === 'suggestions' &&
      (!pair || pair !== nutrition.saved?.answers.pair),
  };
}

async function loadHalves(client: DbClient, userId: string, now: Date): Promise<Halves> {
  const [training, food] = await Promise.all([
    listRows(client, userId).then((rows) => openReview(client, userId, activeOf(rows), now)),
    openNutriReview(client, userId),
  ]);
  return halvesOf(toLocalDate(now), training, food);
}

/** En qué va, y de qué partes: las abiertas o, si todo está decidido, las decididas. */
function briefOf({ training, nutrition, apart }: Halves): WeekBrief {
  const parts = [
    { area: 'training' as const, status: training?.status ?? 'none' },
    { area: 'nutrition' as const, status: nutrition?.status ?? 'none' },
  ];
  const status = apart ? 'questions' : joinStatus(parts.map((part) => part.status));
  const shown = (one: ReviewStatus) => (isOpen(status) ? isOpen(one) : one === 'done');
  return { status, areas: parts.filter((part) => shown(part.status)).map(({ area }) => area) };
}

/**
 * Para los avisos de Hoy, Nutrición y la rutina: la parte que falle no sale y la pantalla
 * sigue. `silent` es null si no se pudo saber.
 */
export async function briefWeek(
  client: DbClient,
  userId: string,
  program: ProgramInfo | null,
  now: Date = new Date(),
): Promise<{ review: WeekBrief; silent: boolean | null }> {
  const [training, food] = await Promise.all([
    openReview(client, userId, program, now).catch(() => null),
    openNutriReview(client, userId).catch(() => undefined),
  ]);
  return {
    review: briefOf(halvesOf(toLocalDate(now), training, food ?? null)),
    silent: food === undefined ? null : food?.plan.answers.tracking === 'portions',
  };
}

const partOf = <T extends { reason: unknown }>(
  id: string,
  { week, saved }: { week: number | null; saved?: { suggestions: T[]; accepted: string[] } },
): Half => ({
  id,
  week: week!,
  accepted: saved?.accepted ?? [],
  seen: seenOf(saved?.suggestions ?? []),
});

/** Lo guardado, sin lo que hace falta para preguntar. */
function viewOf(halves: Halves): WeekReview {
  const brief = briefOf(halves);
  const ours = brief.areas.includes('training') ? halves.training : null;
  const food = brief.areas.includes('nutrition') ? halves.nutrition : null;
  return {
    ...brief,
    training: ours && partOf(ours.program.id, ours),
    nutrition: food && partOf(food.plan.id, food),
    suggestions:
      brief.status === 'questions'
        ? []
        : orderOf({
            training: ours?.saved?.suggestions ?? [],
            nutrition: food?.saved?.suggestions ?? [],
          }),
    cardio: null,
    ask: [],
    reported: [],
    facts: [],
    periods: halves.nutrition !== null && halves.nutrition.plan.answers.sex !== 'male',
    silent: halves.nutrition?.plan.answers.tracking === 'portions',
    next: { routine: halves.training?.more ?? false, date: halves.nutrition?.next ?? null },
  };
}

/** Lo que dejó la última revisión de comida: al entreno le toca respetarlo hasta la siguiente. */
function latelyOf({ nutrition, today }: Halves): JoinInput['lately'] {
  const last = nutrition?.reviews.filter((r) => r.answered).at(-1);
  const ago = last ? daysBetween(last.on, today) : Infinity;
  return {
    consult: ago < EVERY_DAYS + WAIT_DAYS && last!.suggestions.some((s) => s.kind === 'consult'),
    less: ago < EVERY_DAYS && last!.suggestions.some((s) => cuts(s) && last!.accepted.includes(s.id)),
  };
}

/** Una revisión reciente pidió consultar: aunque esta semana diga que nada, no se le sugiere llenarse de agua. */
const consultLately = ({ nutrition, today }: Halves): boolean =>
  !!nutrition?.reviews.some(
    (r) => r.answered && daysBetween(r.on, today) < 2 * EVERY_DAYS + WAIT_DAYS && r.suggestions.some((s) => s.kind === 'consult'),
  );

/** El consejo de agua ya guardado se quita si después dijo que su médico cuida sus líquidos, o si no se sabe. */
async function withoutWater(client: DbClient, userId: string, view: WeekReview): Promise<WeekReview> {
  const isWater = ({ area, suggestion }: WeekReview['suggestions'][number]) => area === 'nutrition' && suggestion.id === 'water';
  if (!view.suggestions.some(isWater)) return view;
  const goal = await readWaterGoal(client, userId, toLocalDate(new Date())).then((read) => read.goal, () => null);
  if (goal && goal.baseMl !== null && goal.source !== 'doctor') return view;
  return { ...view, suggestions: view.suggestions.filter((one) => !isWater(one)) };
}

/** Sueño y agua anotados. Un extra: si no se pueden leer, la revisión sale igual. */
async function restOf(client: DbClient, userId: string, today: string) {
  const [sleep, water] = await Promise.all([
    getSleepLogs(client, userId, addDays(today, -6), today)
      .then((nights) => weekSleep(nights, today))
      .catch(() => null),
    // Días ya cerrados: el agua de hoy va a medias y bajaría el promedio.
    Promise.all([
      getWaterDays(client, userId, addDays(today, -7), addDays(today, -1)),
      readWaterGoal(client, userId, today),
    ])
      .then(([days, { goal, plan, answers }]) =>
        // Con la cantidad de su médico tampoco se le aconseja tomar más.
        waterOf(days, goal.source === 'doctor' ? null : usualWater(goal, (plan ?? answers?.basics)?.trainingDays ?? 0)),
      )
      .catch(() => null),
  ]);
  return { sleep, water };
}

/** Las 4 semanas que mira `driftOf`; incluyen la que se cuenta. Un extra: sin ellas la revisión sale igual. */
const cardioOf = (client: DbClient, userId: string, today: string): Promise<CardioLog[]> =>
  listCardioSince(client, userId, addDays(today, -28)).catch(() => []);

/** Si lo anotado ya no se parece a lo que dice su plan de comida. */
function driftFor({ nutrition, today }: Halves, logs: CardioLog[]): WeekReview['cardio'] {
  if (!nutrition) return null;
  const { id: planId, answers, startedOn, state } = nutrition.plan;
  const drift = driftOf(logs, answers.cardio, startedOn, today);
  // Medido o dicho por la persona, su gasto ya incluye el cardio; con tantas horas aún cambia que no convenga recortar.
  if (!drift || (state.source !== 'formula' && drift.level !== 'extreme')) return null;
  return { ...drift, planId };
}

/** Lo que ya se sabe de la semana: sirve para preguntar menos y para proponer. */
async function gather(client: DbClient, userId: string, halves: Halves, cardio: Promise<CardioLog[]>) {
  const { today, training, nutrition } = halves;
  /** La semana de entreno que se revisa; null si solo toca la comida. */
  const week = training && isOpen(training.status) ? training.week : null;
  const foodWeek = nutrition && isOpen(nutrition.status) ? nutrition.week : null;
  const [trends, food, log, { sleep, water }, logs] = await Promise.all([
    training ? readTrends(client, userId, training) : [],
    nutrition && foodWeek !== null
      ? nutriWeekData(client, userId, nutrition, foodWeek, today)
      : null,
    // Un extra: si fallan sus videos, la revisión sale igual.
    week === null ? [] : listTechnique(client, userId).catch(() => []),
    restOf(client, userId, today),
    cardio,
  ]);

  const trained = (training?.done ?? []).filter((s) =>
    week === null ? s.date > addDays(today, -7) : s.week >= week,
  );
  const known =
    trained.length > 0 ? strengthOf(trends, Math.min(...trained.map((s) => s.week))) : null;
  const strength =
    known ?? (nutrition?.plan.answers.trainingDays === 0 ? ('no-training' as const) : null);
  const videos =
    training && week !== null
      ? videosOf(log, trained.map((s) => s.date).sort()[0], training.config.trainingMax)
      : null;
  return {
    trends,
    food,
    strength,
    sleep: sleep?.how ?? null,
    water,
    slower: (videos?.slower ?? []).map((lift) => LIFT_SLUGS[lift]),
    coming: training ? comingWeek(training) : { light: false, more: false, taper: false },
    lately: food ? { consult: false, less: false } : latelyOf(halves),
    ask: questionsFor({
      training: week !== null,
      nutrition: food && { weighs: food.weights.length > 0 },
      strength,
      sleep: sleep?.how ?? null,
    }),
    facts: factLines(
      {
        training:
          training && week !== null
            ? { ...daysOf(training, week), ...changesOf(trends, week) }
            : null,
        ...(food ? foodOf(food) : { food: null, weight: null }),
        videos,
        sleep,
        water,
        cardio: lastWeek(logs, today),
      },
      nutrition?.plan.answers.tracking === 'portions',
    ),
  };
}

export async function getWeek(
  client: DbClient,
  userId: string,
  now: Date = new Date(),
): Promise<WeekReview> {
  const halves = await loadHalves(client, userId, now);
  const view = viewOf(halves);
  const asks = view.status === 'questions';
  const logs = asks || halves.nutrition ? cardioOf(client, userId, halves.today) : Promise.resolve([]);
  if (!asks) return withoutWater(client, userId, { ...view, cardio: driftFor(halves, await logs) });
  const [{ ask, facts }, reported, cardio] = await Promise.all([
    gather(client, userId, halves, logs),
    view.training && halves.training ? reportedPain(client, halves.training) : [],
    logs.then((read) => driftFor(halves, read)),
  ]);
  return { ...view, ask, facts, reported, cardio };
}

const changed = () => new ApiError(409, 'review_changed');
type Sent = { id: string; week: number } | null;
const matches = (sent: Sent, part: Half | null) =>
  sent === null ? part === null : sent.id === part?.id && sent.week === part.week;

/** Espera a las dos aunque una falle: ninguna se queda a medias al contestar. */
async function both<A, B>(a: Promise<A> | null, b: Promise<B> | null): Promise<[A | null, B | null]> {
  const [first, second] = await Promise.allSettled([a, b]);
  for (const one of [first, second]) {
    if (one.status === 'fulfilled') continue;
    const { reason } = one;
    throw reason instanceof NutritionError ? new ApiError(reason.status, reason.code) : reason;
  }
  return [
    (first as PromiseFulfilledResult<A | null>).value,
    (second as PromiseFulfilledResult<B | null>).value,
  ];
}

/** Sin meta, por su médico, no hay consejo de agua. */
const withGoal = (water: WeekFacts['water']) =>
  water && water.goalMl !== null ? { ...water, goalMl: water.goalMl } : null;

/** Guarda las respuestas y propone. Contestar otra vez antes de decidir sustituye lo anterior. */
export async function submitWeek(
  client: DbClient,
  userId: string,
  { answers: said, ...sent }: WeekSubmitInput,
  now: Date = new Date(),
): Promise<WeekReview> {
  const halves = await loadHalves(client, userId, now);
  const view = viewOf(halves);
  if (!isOpen(view.status) || !matches(sent.training, view.training) || !matches(sent.nutrition, view.nutrition)) {
    throw changed();
  }
  const logs = cardioOf(client, userId, halves.today);
  const known = await gather(client, userId, halves, logs);
  // Ya se sabe menos que cuando se preguntó, p. ej. si borró una serie.
  if (missing(known.ask, said).length > 0) throw changed();
  // Las noches que anotó mandan sobre lo que recuerde.
  const answers = { ...said, sleep: known.sleep ?? said.sleep };

  const training = view.training && halves.training;
  const nutrition = view.nutrition && halves.nutrition;
  const { food } = known;
  const forTraining = toTraining(answers);
  const forFood = toNutrition(answers, known.strength);
  // Su plan puede decir menos cardio del que anota: aun así, con más de 10 horas no se le recorta.
  const heavy = heavyCardio(await logs, halves.today);
  const joined = joinReviews({
    answers,
    training:
      training &&
      proposeReview(training, { answers: forTraining, trends: known.trends, slower: known.slower }),
    nutrition: food && {
      suggestions: reviewNutrition({ ...food, ...(heavy && { answers: { ...food.answers, noCut: true } }), current: forFood, water: consultLately(halves) ? null : withGoal(known.water) }),
      deficit: food.targets.default.kcal <= food.state.maintenance - 100,
      knowsMeet: food.answers.meet !== null && food.answers.meet.date >= halves.today,
    },
    coming: known.coming,
    lately: known.lately,
  });
  // Solo se deciden juntas las que salieron juntas: si una no se guarda, se vuelve a preguntar.
  const mark = { pair: crypto.randomUUID(), on: halves.today };

  const [, kept] = await both(
    training &&
      saveReview(client, userId, training, {
        answers: { ...forTraining, ...mark },
        suggestions: joined.training,
      }),
    nutrition &&
      food &&
      saveNutriReview(client, userId, nutrition, food, {
        answers: { ...forFood, ...mark },
        suggestions: joined.nutrition,
      }),
  );
  return {
    ...view,
    status: 'suggestions',
    cardio: driftFor(halves, await logs),
    // Tal como salieron: lo guardado no dice cuál fue la señal de salud.
    suggestions: orderOf(joined),
    training: view.training && { ...view.training, accepted: [], seen: seenOf(joined.training) },
    nutrition: view.nutrition && kept && { ...view.nutrition, ...kept },
  };
}

/** Aplica solo lo aceptado de cada parte. La que ya estaba decidida no se toca: reintentar es seguro. */
export async function decideWeek(
  client: DbClient,
  userId: string,
  { training, nutrition }: WeekDecideInput,
  now: Date = new Date(),
): Promise<WeekReview> {
  const halves = await loadHalves(client, userId, now);
  const ours = halves.training;
  const eats = halves.nutrition;
  // Algo quedó sin contestar mientras la pantalla estaba abierta: primero, las dos juntas.
  if (briefOf(halves).status === 'questions') throw changed();
  // Una pestaña vieja no aplica en la semana 3 lo que era para la 2.
  if (training && !matches(training, ours && partOf(ours.program.id, ours))) throw changed();
  if (nutrition && !matches(nutrition, eats && partOf(eats.plan.id, eats))) throw changed();
  await both(
    training && ours && decideReview(client, ours, training),
    nutrition &&
      eats &&
      nutriWeekData(client, userId, eats, nutrition.week, halves.today).then((data) =>
        decideNutriReview(client, eats, data, nutrition),
      ),
  );
  return getWeek(client, userId, now);
}
