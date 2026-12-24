/**
 * Generador de rutinas: invariantes sobre todas las combinaciones de
 * respuestas y casos calculados a mano. Sin red.
 */
import { describe, expect, test } from 'vitest';
import { MUSCLE_GROUPS, type MuscleGroup } from '../lib/exercises/muscles';
import {
  EVIDENCE,
  METHODS,
  SPLITS,
  STATIONS,
  alternativesFor,
  buildPlan,
  liftOf,
  tierOf,
} from '../lib/planner/plan';
import { findExercise, POOL } from '../lib/planner/pool';
import { requirementsFor, targetsFor } from '../lib/planner/hypertrophy';
import { schedule } from '../lib/planner/powerlifting';
import type { PlannerAnswers } from '../lib/planner/types';
import type { ProgramDayPlan } from '../lib/programs/catalog';

/** Slugs de la biblioteca que el generador puede usar. */
const SLUGS = new Set(
  `bench-press paused-bench-press spoto-press close-grip-bench-press floor-press
  chest-press-machine db-bench-press dumbbell-floor-press push-up incline-push-ups
  diamond-push-ups incline-bench-press incline-db-press
  smith-machine-incline-bench-press decline-push-up machine-chest-fly cable-fly
  db-fly lat-pulldown v-bar-lat-pulldown assisted-pull-ups pull-up chin-ups
  negative-pull-ups barbell-row pendlay-row seated-cable-row
  chest-supported-machine-row chest-supported-db-row single-arm-db-row inverted-row
  machine-shoulder-press seated-db-press seated-barbell-overhead-press pike-push-ups
  lateral-raise cable-lateral-raise plate-loaded-lateral-raise bodyweight-lateral-raise
  rear-delt-fly machine-reverse-fly face-pull barbell-curl ez-bar-curl bicep-curl
  incline-db-curl cable-curl machine-preacher-curl hammer-curl tricep-pushdown
  v-bar-tricep-pushdown overhead-tricep-extension dumbbell-tricep-extension
  machine-triceps-extension barbell-overhead-extension bench-dips squat pause-squat
  front-squat barbell-box-squat hack-squat leg-press smith-machine-squat
  db-goblet-squat bodyweight-squat bulgarian-split-squat reverse-lunge
  barbell-reverse-lunge split-squat bodyweight-reverse-lunge leg-extension
  reverse-nordic-curl deadlift deficit-deadlift pause-deadlift sumo-deadlift
  hex-bar-deadlift romanian-deadlift dumbbell-romanian-deadlift
  single-leg-romanian-deadlift smith-machine-rdl bodyweight-good-morning leg-curl
  seated-leg-curl hip-thrust smith-machine-hip-thrust dumbbell-hip-thrust
  single-leg-hip-thrust glute-bridge hip-abduction side-lying-hip-abduction
  hip-adduction side-lying-hip-adduction standing-calf-raise seated-calf-raise
  barbell-calf-raise dumbbell-calf-raise single-leg-calf-raise bodyweight-calf-raise
  cable-crunch machine-seated-crunch crunches reverse-crunches back-extension
  wrist-curl barbell-wrist-curl db-reverse-wrist-curl dips machine-bicep-curl
  machine-back-extension`.split(/\s+/),
);

const LARGE: MuscleGroup[] = ['pecho', 'espalda', 'hombros', 'glúteos', 'cuádriceps', 'isquiotibiales'];
const START = '2026-12-28';
const maxes = { squat: 160, 'bench-press': 120, deadlift: 170 };

const answers = (over: Partial<PlannerAnswers> = {}): PlannerAnswers => ({
  goal: 'hypertrophy',
  experience: 'intermediate',
  daysPerWeek: 4,
  minutes: 60,
  equipment: 'gym',
  age: '18-39',
  recovery: 'good',
  currentVolume: null,
  priorities: [],
  soreAreas: [],
  excluded: [],
  unavailable: [],
  missingStations: [],
  favorites: [],
  weekdays: [],
  split: 'auto',
  method: 'auto',
  reps: 'mixed',
  tools: 'mixed',
  supersets: true,
  phase: 'surplus',
  otherSport: 'none',
  volumePreference: 'normal',
  ...over,
});

type PL = NonNullable<PlannerAnswers['powerlifting']>;
const meet = (over: Partial<PlannerAnswers> = {}, pl: Partial<PL> = {}) =>
  answers({
    goal: 'powerlifting',
    minutes: 75,
    powerlifting: {
      maxes,
      focus: null,
      stickingPoint: null,
      deadliftStyle: 'conventional',
      meetDate: null,
      ...pl,
    },
    ...over,
  });

const build = (a: PlannerAnswers) => buildPlan(a, { startDate: START, roundTo: 2.5 });

const addDays = (days: number) =>
  new Date(Date.parse(`${START}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Duración recalculada desde la salida: 5 min + 40 s por serie y descanso. */
function seconds(day: ProgramDayPlan): number {
  let total = 300;
  for (const e of day.exercises) {
    const work = findExercise(e.slug)!.unilateral ? 80 : 40;
    total += e.sets.length * (work + e.restS);
    const partner = day.exercises.find((o) => e.notes === `En superserie con ${o.name}.`);
    if (partner) total -= (Math.min(e.sets.length, partner.sets.length) * 90) / 2;
  }
  return total;
}

function dayVolume(day: ProgramDayPlan, group: MuscleGroup): number {
  return day.exercises.reduce((sum, e) => {
    const x = findExercise(e.slug)!;
    const value = x.direct.includes(group) ? 1 : x.indirect.includes(group) ? 0.5 : 0;
    return sum + value * e.sets.length;
  }, 0);
}
const inWeek = (days: ProgramDayPlan[], week: number) => days.filter((d) => d.week === week);
const weekVolume = (days: ProgramDayPlan[], week: number, group: MuscleGroup) =>
  inWeek(days, week).reduce((sum, d) => sum + dayVolume(d, group), 0);
const totalSets = (days: ProgramDayPlan[], week: number) =>
  inWeek(days, week).reduce((s, d) => s + d.exercises.reduce((n, e) => n + e.sets.length, 0), 0);

type Planned = ProgramDayPlan['exercises'][number];
/** Accesorio de powerlifting: sin nota y sin el descanso de lo pesado. */
const isAccessory = (e: Planned) => !e.notes && e.restS !== 180;

/** Principal y variante, multiarticulares, aislamiento y core. */
function rank(a: PlannerAnswers, e: Planned): number {
  const x = findExercise(e.slug)!;
  if (a.goal === 'powerlifting') {
    if (e.restS === 180) return 0;
    if (!isAccessory(e)) return 1;
  }
  if (x.direct.includes('core')) return 4;
  return x.compound ? 2 : 3;
}

/** Series en la semana 2 de los ejercicios que cumplen. */
const setsOf = (days: ProgramDayPlan[], keep: (slug: string) => boolean) =>
  inWeek(days, 2)
    .flatMap((d) => d.exercises)
    .reduce((n, e) => n + (keep(e.slug) ? e.sets.length : 0), 0);

function hypertrophyQuality(a: PlannerAnswers, days: ProgramDayPlan[], warned: string): string[] {
  const out: string[] = [];
  const priority = (g: MuscleGroup) => a.priorities.includes(g);
  // Trabajo directo de hombro lateral, brazos y, si es prioridad, posterior y press.
  for (const r of requirementsFor(a)) {
    const sets = setsOf(days, (slug) => r.counts(findExercise(slug)!));
    if (r.hard && sets < r.min && !warned.includes(r.label)) out.push(`directo ${r.label} ${sets}/${r.min}`);
  }
  for (const g of ['core', 'pantorrillas'] as const) {
    const sets = setsOf(days, (slug) => findExercise(slug)!.direct.includes(g));
    if (!priority(g) && sets > 6) out.push(`${g} directo ${sets}`);
  }
  for (const day of days) {
    for (const e of day.exercises) {
      const top = findExercise(e.slug)!.direct.some(priority) ? 5 : 4;
      if (e.sets.length > top) out.push(`${e.slug} ${e.sets.length} series`);
    }
    const core = day.exercises.filter((e) => findExercise(e.slug)!.direct.includes('core'));
    if (!priority('core') && core.length > 1) out.push('dos de core');
  }
  return out;
}

function powerliftingQuality(
  a: PlannerAnswers,
  days: ProgramDayPlan[],
  warnings: string[],
): string[] {
  const out: string[] = [];
  const phase = (day: ProgramDayPlan) => day.title.split(' · ')[1];
  const plainGym =
    a.equipment === 'gym' &&
    !a.soreAreas.length &&
    !a.excluded.length &&
    !a.unavailable.length &&
    !a.missingStations.length;
  for (const day of days) {
    const where = `S${day.week}D${day.day} ${phase(day)}`;
    const accessories = day.exercises.filter(isAccessory);
    const lifts = day.title.split(' · ')[0].split(' y ').length;
    if (accessories.length > lifts * 3) out.push(`${where} ${accessories.length} accesorios`);
    for (const e of accessories) {
      if (e.sets.length < 2 || e.sets.length > 4) out.push(`${where} ${e.slug} ${e.sets.length}`);
      if (['puesta a punto', 'prueba'].includes(phase(day)) && findExercise(e.slug)!.compound) {
        out.push(`${where} accesorio pesado ${e.slug}`);
      }
    }
    for (const g of MUSCLE_GROUPS) {
      if (dayVolume(day, g) > 11) out.push(`${where} 11 series ${g} ${dayVolume(day, g)}`);
    }
    if (['base', 'fuerza'].includes(phase(day))) {
      const share = seconds(day) / (a.minutes * 60);
      // Con 2–3 días la cobertura mínima de espalda puede usar hasta el último minuto.
      if (a.daysPerWeek >= 4 && a.minutes >= 60 && accessories.length && share > 0.9) {
        out.push(`${where} lleno ${share}`);
      }
      // Un solo levantamiento puede agotar sus 3 accesorios antes del 75 %.
      const saturated = accessories.length === lifts * 3 && accessories.every((e) => e.sets.length === 4);
      // Con 5–6 días el tope de 20 series semanales llena antes que el reloj.
      const room = a.daysPerWeek <= 4;
      // Con un solo levantamiento, 3 accesorios no siempre llegan al 75 %.
      const floor = lifts > 1 ? 0.75 : 0.55;
      if (plainGym && room && a.minutes >= 45 && a.minutes <= 75 && share < floor && !saturated) {
        out.push(`${where} vacío ${share.toFixed(2)}`);
      }
    }
  }
  const strength = days.find((d) => phase(d) === 'fuerza');
  if (strength && a.minutes >= 60 && plainGym) {
    const back = weekVolume(days, strength.week, 'espalda');
    if (back < 10 && !warnings.join(' ').includes('espalda')) out.push(`espalda ${back}`);
  }
  return out;
}

/** Invariantes de cualquier rutina. Devuelve las fallas para verlas juntas. */
function problems(a: PlannerAnswers): string[] {
  const { days, summary } = build(a);
  const out: string[] = [];
  const careful = a.experience === 'new' || a.age === 'under-18';
  const warned = summary.warnings.join(' ');
  for (const day of days) {
    const where = `S${day.week}D${day.day}`;
    if (seconds(day) > a.minutes * 60 * 1.05) out.push(`${where} tiempo ${seconds(day)}`);
    const slugs = day.exercises.map((e) => e.slug);
    if (new Set(slugs).size !== slugs.length) out.push(`${where} repetido`);
    for (const e of day.exercises) {
      const x = findExercise(e.slug);
      if (!SLUGS.has(e.slug) || !x) out.push(`${where} slug ${e.slug}`);
      else if (!x.equipment.includes(a.equipment)) out.push(`${where} equipo ${e.slug}`);
      if (a.excluded.includes(e.slug) || a.unavailable.includes(e.slug)) {
        out.push(`${where} excluido ${e.slug}`);
      }
      if (x?.station?.some((st) => a.missingStations.includes(st))) {
        out.push(`${where} sin equipo ${e.slug}`);
      }
      if (!a.supersets && e.notes?.includes('superserie')) out.push(`${where} superserie`);
      if (!e.sets.length) out.push(`${where} sin series ${e.slug}`);
      for (const set of e.sets) {
        if (a.goal === 'hypertrophy') {
          if (set.weightKg !== null) out.push(`${where} peso en hipertrofia`);
          const floor = careful || a.age === '60-plus' ? 2 : 0;
          if ((set.rir ?? 0) < floor) out.push(`${where} rir ${set.rir}`);
          // Pocas series y muy duras: 0 también en aislamientos libres.
          const stable = ['machine', 'cable'].includes(x!.gear);
          const hard = a.method === 'low-volume-hard';
          if (set.rir === 0 && !(hard ? stable || !x!.compound : stable && !x!.compound)) {
            out.push(`${where} al fallo ${e.slug}`);
          }
        } else if (set.weightKg !== null) {
          const lift = liftOf(e.slug) as keyof typeof maxes | null;
          const top = Math.max(...Object.values(maxes));
          const cap = (lift ? maxes[lift] : top) * (careful ? 0.85 : 1);
          if (set.weightKg < 20 || set.weightKg > Math.max(20, cap)) {
            out.push(`${where} carga ${e.slug} ${set.weightKg}`);
          }
          if (careful && (set.pct ?? 0) > 85) out.push(`${where} pct ${set.pct}`);
          if (careful && set.reps < 3) out.push(`${where} reps ${set.reps}`);
        }
      }
    }
  }
  if (a.goal === 'hypertrophy') {
    if (summary.weeks !== 6 || days.length !== 6 * a.daysPerWeek) out.push('semanas');
    for (const day of days) {
      for (const g of MUSCLE_GROUPS) {
        if (dayVolume(day, g) > 11) out.push(`11 series ${g} ${dayVolume(day, g)}`);
      }
    }
    for (const g of LARGE) {
      const sets = weekVolume(days, 2, g);
      if (sets < 4 && !warned.includes(g)) out.push(`mínimo ${g} ${sets}`);
      const times = inWeek(days, 2).filter((d) => dayVolume(d, g) > 0).length;
      if (times < 2 && !warned.includes(g)) out.push(`frecuencia ${g} ${times}`);
      const listed = summary.muscles.find((m) => m.group === g)?.sets ?? 0;
      if (listed !== sets) out.push(`resumen ${g} ${listed}/${sets}`);
    }
    if (totalSets(days, 1) >= totalSets(days, 2)) out.push('semana 1');
    out.push(...hypertrophyQuality(a, days, warned));
  }
  if (a.goal === 'powerlifting') {
    const normal = summary.weeks >= 4 ? 2 : 1;
    for (const g of ['espalda', 'isquiotibiales', 'tríceps', 'hombros', 'core'] as const) {
      if (weekVolume(days, normal, g) < 4 && !warned.includes(g)) out.push(`cobertura ${g}`);
    }
  }
  if (a.goal === 'powerlifting') out.push(...powerliftingQuality(a, days, summary.warnings));
  for (const day of days) {
    const ranks = day.exercises.map((e) => rank(a, e));
    if (ranks.some((r, i) => i && r < ranks[i - 1])) out.push(`S${day.week}D${day.day} orden ${ranks}`);
  }
  if (!summary.split || !summary.method) out.push('sin división o método');
  if (summary.reasons.filter((r) => r.title === 'Por qué esta metodología').length !== 1) {
    out.push('razón de metodología');
  }
  for (const reason of summary.reasons) {
    if (reason.evidence.some((id) => !EVIDENCE[id])) out.push('evidencia');
  }
  if (a.soreAreas.length && !warned.includes('no es consejo médico')) out.push('aviso médico');
  if (summary.longestSessionMin > a.minutes) out.push('resumen de tiempo');
  return out;
}

const EXPERIENCE = ['new', 'early', 'intermediate', 'advanced'] as const;
const DAYS = [2, 3, 4, 5, 6] as const;
const MINUTES = [30, 45, 60, 75, 90] as const;
const EQUIPMENT = ['gym', 'home-barbell', 'dumbbells', 'bodyweight'] as const;

function combos(): PlannerAnswers[] {
  const out: PlannerAnswers[] = [];
  for (const goal of ['hypertrophy', 'powerlifting'] as const)
    for (const experience of EXPERIENCE)
      for (const daysPerWeek of DAYS)
        for (const minutes of MINUTES)
          for (const equipment of EQUIPMENT) {
            if (goal === 'powerlifting' && (equipment === 'dumbbells' || equipment === 'bodyweight')) continue;
            const base = { experience, daysPerWeek, minutes, equipment };
            out.push(goal === 'hypertrophy' ? answers(base) : meet(base));
          }
  return out;
}

function variations(): PlannerAnswers[] {
  const hypertrophy: Partial<PlannerAnswers>[] = [
    { soreAreas: ['knee'] },
    { soreAreas: ['lower-back', 'shoulder'] },
    { soreAreas: ['shoulder', 'elbow', 'wrist', 'lower-back', 'hip', 'knee'] },
    { priorities: ['pecho', 'espalda', 'glúteos'] },
    { priorities: ['antebrazo', 'lumbar', 'aductores'] },
    { priorities: ['hombros', 'bíceps', 'tríceps'], volumePreference: 'more' },
    { age: '60-plus', recovery: 'poor', volumePreference: 'less' },
    { age: 'under-18', currentVolume: 'none' },
    { currentVolume: '1-4' },
    { currentVolume: '19-plus' },
    { excluded: ['squat', 'leg-press', 'bench-press', 'lat-pulldown', 'romanian-deadlift'] },
  ];
  const powerlifting: Array<[Partial<PlannerAnswers>, Partial<PL>]> = [
    [{}, { focus: 'squat', stickingPoint: 'bottom' }],
    [{}, { focus: 'bench-press', stickingPoint: 'lockout' }],
    [{}, { focus: 'deadlift', stickingPoint: 'middle' }],
    [{}, { stickingPoint: 'bottom' }],
    [{ soreAreas: ['lower-back'] }, {}],
    [{ soreAreas: ['shoulder', 'knee', 'hip'] }, {}],
    [{ excluded: ['squat', 'deadlift', 'barbell-row'] }, {}],
    [{ age: 'under-18' }, { meetDate: addDays(70) }],
    [{ age: '60-plus', recovery: 'poor' }, {}],
    ...[14, 15, 21, 29, 35, 42, 70, 100, 168, 300].map(
      (d): [Partial<PlannerAnswers>, Partial<PL>] => [{}, { meetDate: addDays(d) }],
    ),
  ];
  const out: PlannerAnswers[] = [];
  for (const experience of EXPERIENCE)
    for (const daysPerWeek of DAYS)
      for (const minutes of [30, 60, 90] as const) {
        const base = { experience, daysPerWeek, minutes };
        for (const equipment of EQUIPMENT)
          for (const extra of hypertrophy) out.push(answers({ ...base, equipment, ...extra }));
        for (const equipment of ['gym', 'home-barbell'] as const)
          for (const [over, pl] of powerlifting) out.push(meet({ ...base, equipment, ...over }, pl));
      }
  return out;
}

/** Mezcla determinista de todas las opciones, incluidas las de mucho equipo faltante. */
function mixed(count: number): PlannerAnswers[] {
  let seed = 83;
  const next = (n: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % n;
  };
  const one = <T,>(list: readonly T[]): T => list[next(list.length)];
  const some = <T,>(list: readonly T[], max: number): T[] => [
    ...new Set(Array.from({ length: next(max + 1) }, () => one(list))),
  ];
  const stations = STATIONS.map((s) => s.value);
  const slugs = [...SLUGS];
  return Array.from({ length: count }, () => {
    const daysPerWeek = one(DAYS);
    const goal = one(['hypertrophy', 'powerlifting'] as const);
    const shared: Partial<PlannerAnswers> = {
      experience: one(EXPERIENCE),
      daysPerWeek,
      minutes: one(MINUTES),
      age: one(['under-18', '18-39', '40-59', '60-plus'] as const),
      recovery: one(['good', 'fair', 'poor'] as const),
      currentVolume: one(['none', '1-4', '5-10', '11-18', '19-plus', null] as const),
      priorities: some(MUSCLE_GROUPS, 3),
      soreAreas: some(['shoulder', 'elbow', 'wrist', 'lower-back', 'hip', 'knee'] as const, 2),
      excluded: some(slugs, 6),
      unavailable: some(slugs, 6),
      missingStations: next(5) ? some(stations, 4) : some(stations, 30),
      favorites: some(slugs, 4),
      weekdays: next(2) ? [0, 1, 2, 3, 4, 5, 6].slice(next(2), 7).slice(0, daysPerWeek) : [],
      split: one(Object.keys(SPLITS) as (keyof typeof SPLITS)[]),
      reps: one(['mixed', 'low', 'high'] as const),
      tools: one(['mixed', 'free-weights', 'machines'] as const),
      supersets: next(2) === 0,
      phase: one(['surplus', 'maintenance', 'deficit'] as const),
      otherSport: one(['none', 'light', 'hard'] as const),
      volumePreference: one(['less', 'normal', 'more'] as const),
    };
    if (goal === 'hypertrophy') {
      return answers({
        ...shared,
        equipment: one(EQUIPMENT),
        method: one(['auto', 'balanced', 'high-volume', 'low-volume-hard', 'top-set-backoff'] as const),
      });
    }
    return meet(
      {
        ...shared,
        equipment: one(['gym', 'home-barbell'] as const),
        method: one(['auto', 'undulating', 'block', 'linear', 'rpe-top-set'] as const),
      },
      {
        focus: one(['squat', 'bench-press', 'deadlift', null] as const),
        stickingPoint: one(['bottom', 'middle', 'lockout', null] as const),
        deadliftStyle: one(['conventional', 'sumo'] as const),
        meetDate: next(3) ? null : addDays(14 + next(200)),
      },
    );
  });
}

function failures(list: PlannerAnswers[]): string[] {
  const out: string[] = [];
  for (const a of list) {
    const found = problems(a);
    if (found.length) out.push(`${JSON.stringify(a)} -> ${found.slice(0, 3).join(' | ')}`);
  }
  return out.slice(0, 8);
}

describe('invariantes', () => {
  test('todas las combinaciones de objetivo, experiencia, días, minutos y equipo', () => {
    expect(failures(combos())).toEqual([]);
  }, 60_000);

  test('con molestias, prioridades, exclusiones y fechas', () => {
    expect(failures(variations())).toEqual([]);
  }, 120_000);

  test('métodos y divisiones en todos los días y minutos', () => {
    const list: PlannerAnswers[] = [];
    for (const daysPerWeek of DAYS)
      for (const minutes of MINUTES)
        for (const experience of EXPERIENCE) {
          const base = { daysPerWeek, minutes, experience };
          for (const split of Object.keys(SPLITS) as (keyof typeof SPLITS)[])
            for (const method of ['balanced', 'high-volume', 'low-volume-hard', 'top-set-backoff'] as const)
              list.push(answers({ ...base, split, method }));
          for (const method of ['undulating', 'block', 'linear', 'rpe-top-set'] as const) {
            list.push(meet({ ...base, method }));
            list.push(meet({ ...base, method }, { deadliftStyle: 'sumo', meetDate: addDays(70) }));
          }
        }
    expect(failures(list)).toEqual([]);
  }, 120_000);

  test('mezcla de equipo faltante, favoritos, sumo, días y preferencias', () => {
    expect(failures(mixed(4000))).toEqual([]);
  }, 120_000);

  test('es determinista', () => {
    for (const a of [answers({ priorities: ['pecho'], minutes: 45 }), meet({}, { meetDate: addDays(70) })]) {
      expect(build(a)).toEqual(build(a));
    }
  });

  test('el pool solo usa slugs de la lista, sin repetir', () => {
    expect(POOL.map((e) => e.slug).filter((s) => !SLUGS.has(s))).toEqual([]);
    expect(new Set(POOL.map((e) => e.slug)).size).toBe(POOL.length);
  });
});

describe('casos calculados a mano', () => {
  test('tramos de Pelland', () => {
    expect([3.5, 4, 4.5, 5, 10, 10.5, 18, 18.5, 29, 30].map(tierOf)).toEqual([
      'below-minimum', 'minimum', 'minimum', 'higher', 'higher',
      'intermediate', 'intermediate', 'lower', 'lower', 'lowest',
    ]);
  });

  test('objetivos de series', () => {
    expect(targetsFor(answers({ priorities: ['pecho'] }))).toMatchObject({ pecho: 16, espalda: 12 });
    // 14 + 4 = 18, con más volumen 21.6: tope 20.
    expect(targetsFor(answers({ experience: 'advanced', priorities: ['pecho'], volumePreference: 'more' })).pecho).toBe(20);
    // 10 × 0.8 (recuperación) × 0.9 (edad).
    expect(targetsFor(answers({ experience: 'early', recovery: 'poor', age: '60-plus' })).pecho).toBe(7.2);
    // Hoy hace 1–4: no más de 4 × 1.3.
    expect(targetsFor(answers({ currentVolume: '1-4' })).pecho).toBe(5.2);
    expect(targetsFor(answers({ currentVolume: 'none' })).pecho).toBe(8);
    expect(targetsFor(answers()).antebrazo).toBeUndefined();
    expect(targetsFor(answers({ priorities: ['antebrazo'] })).antebrazo).toBe(16);
  });

  test('RIR por semana en multiarticular y en máquina', () => {
    const { days } = build(answers());
    const rirs = (slug: string) =>
      [1, 2, 3, 4, 5, 6].map(
        (w) => inWeek(days, w).flatMap((d) => d.exercises).find((e) => e.slug === slug)!.sets[0].rir,
      );
    expect(rirs('squat')).toEqual([3, 2, 2, 1, 1, 1]);
    expect(rirs('standing-calf-raise')).toEqual([3, 2, 2, 1, 1, 0]);
  });

  test('prioridad de pecho en 4 días: más series que sin ella', () => {
    const plain = build(answers()).summary;
    const focused = build(answers({ priorities: ['pecho'] })).summary;
    const chest = (s: typeof plain) => s.muscles.find((m) => m.group === 'pecho')!;
    expect(chest(focused).sets).toBeGreaterThan(chest(plain).sets);
    expect(chest(focused)).toMatchObject({ sets: 16, priority: true, tier: 'intermediate' });
  });

  test('cargas de la primera semana y de la prueba', () => {
    const { days, summary } = build(meet());
    const squat = (week: number) =>
      days.find((d) => d.week === week && d.day === 1)!.exercises.find((e) => e.slug === 'squat')!.sets;
    // 70 % de 160 = 112 → 112.5.
    expect(squat(1)[0]).toMatchObject({ reps: 6, weightKg: 112.5, pct: 70 });
    // 90, 95 y 100 % de 160: 144 → 145, 152 → 152.5, 160.
    expect(squat(12).map((s) => [s.reps, s.weightKg])).toEqual([[1, 145], [1, 152.5], [1, 160]]);
    expect(summary.weeks).toBe(12);
    expect(summary.lifts.map((l) => l.sessions)).toEqual([2, 3, 2]);
    expect(summary.lifts.map((l) => l.sets)).toEqual([7, 7, 7]);
  });

  test('sentadilla y peso muerto nunca pesados el mismo día', () => {
    for (const daysPerWeek of DAYS) {
      for (const day of build(meet({ daysPerWeek, experience: 'advanced', minutes: 90 })).days) {
        const heavy = day.exercises.filter((e) => e.restS === 180).map((e) => e.slug);
        expect(heavy.includes('squat') && heavy.includes('deadlift')).toBe(false);
      }
    }
  });

  test('las fases se reparten según las semanas que faltan', () => {
    const phases = (weeks: number) => schedule(weeks, true).map((w) => w.phase);
    expect(phases(2)).toEqual(['taper', 'taper']);
    expect(phases(5)).toEqual(['peak', 'peak', 'peak', 'taper', 'taper']);
    expect(phases(10)).toEqual([
      'base', 'base', 'base', 'strength', 'strength', 'strength', 'peak', 'peak', 'taper', 'taper',
    ]);
  });

  test('puesta a punto: baja el volumen y nada pesado en los últimos 4 días', () => {
    const { days, summary } = build(meet({}, { meetDate: addDays(70) }));
    expect(summary.weeks).toBe(10);
    expect(totalSets(days, 9)).toBeLessThan(totalSets(days, 8));
    expect(totalSets(days, 10)).toBeLessThan(totalSets(days, 9));
    // La competencia es el día 70; la semana 10 empieza el día 63 (sesiones en 63, 64, 66 y 68).
    for (const day of inWeek(days, 10).filter((d) => d.day >= 3)) {
      for (const e of day.exercises) expect(e.sets.every((s) => (s.pct ?? 0) <= 60)).toBe(true);
    }
  });

  test('hombro directo: laterales, y posterior y press si es prioridad', () => {
    const count = (a: PlannerAnswers, pattern: string) =>
      setsOf(build(a).days, (slug) => findExercise(slug)!.pattern === pattern);
    expect(count(answers(), 'lateral-raise')).toBeGreaterThanOrEqual(4);
    expect(count(answers({ minutes: 45 }), 'lateral-raise')).toBeGreaterThanOrEqual(3);
    const shoulders = answers({ priorities: ['hombros'] });
    expect(count(shoulders, 'rear-delt')).toBeGreaterThanOrEqual(3);
    expect(count(shoulders, 'v-press')).toBeGreaterThanOrEqual(3);
    const text = build(answers()).summary.reasons.map((r) => r.text).join(' ');
    expect(text).toContain('trabajo directo');
  });

  test('en el pico los accesorios van a la mitad', () => {
    const { days } = build(meet({ method: 'block' }));
    const sets = (week: number) =>
      inWeek(days, week)
        .flatMap((d) => d.exercises)
        .filter(isAccessory)
        .reduce((n, e) => n + e.sets.length, 0);
    expect(sets(9)).toBeLessThanOrEqual(sets(5) * 0.6);
    expect(sets(9)).toBeGreaterThanOrEqual(sets(5) * 0.4);
  });

  test('métodos de hipertrofia', () => {
    expect(targetsFor(answers({ method: 'high-volume' })).pecho).toBe(15);
    expect(targetsFor(answers({ method: 'low-volume-hard' })).pecho).toBe(7);
    expect(targetsFor(answers({ method: 'low-volume-hard', priorities: ['pecho'] })).pecho).toBe(8);
    expect(build(answers({ method: 'high-volume', experience: 'new' })).summary.method).toBe('Equilibrada');
    const rirs = (a: PlannerAnswers, slug: string) =>
      [1, 6].map(
        (w) => inWeek(build(a).days, w).flatMap((d) => d.exercises).find((e) => e.slug === slug)!.sets.at(-1)!.rir,
      );
    expect(rirs(answers({ method: 'high-volume' }), 'squat')).toEqual([3, 2]);
    expect(rirs(answers({ method: 'low-volume-hard' }), 'squat')).toEqual([1, 1]);
    const top = inWeek(build(answers({ method: 'top-set-backoff' })).days, 2)[0].exercises[0];
    expect(top.sets[0]).toMatchObject({ reps: 5, repsMax: 8, rir: 1 });
    expect(top.sets[1]).toMatchObject({ reps: 8, repsMax: 12 });
    expect(top.notes).toContain('10–15 % menos peso');
  });

  test('métodos de powerlifting', () => {
    const loads = (method: PlannerAnswers['method'], week: number, day = 1) =>
      build(meet({ method }))
        .days.find((d) => d.week === week && d.day === day)!
        .exercises.find((e) => e.slug === 'squat')!
        .sets.map((s) => [s.reps, s.pct]);
    // Ondulada: el día 3 es de volumen en la misma semana.
    expect(loads('undulating', 5)[0]).toEqual([4, 80]);
    expect(loads('undulating', 5, 3)[0]).toEqual([6, 72.5]);
    expect([1, 2, 3].map((w) => loads('linear', w)[0][1])).toEqual([70, 72, 74]);
    expect(loads('rpe-top-set', 5).map((s) => s[1])).toEqual([80, 66, 66, 66]);
    expect(build(meet()).summary.method).toBe(METHODS.undulating.name);
    expect(build(meet({ experience: 'early' })).summary.method).toBe(METHODS.linear.name);
  });

  test('sumo como levantamiento principal', () => {
    expect([liftOf('sumo-deadlift'), liftOf('squat'), liftOf('leg-press')]).toEqual(['deadlift', 'squat', null]);
    const { days, summary } = build(meet({}, { deadliftStyle: 'sumo' }));
    const slugs = days.flatMap((d) => d.exercises.map((e) => e.slug));
    expect(slugs).toContain('sumo-deadlift');
    expect(slugs).not.toContain('deadlift');
    expect(summary.warnings.join(' ')).not.toContain('En lugar de');
  });

  test('favoritos entran cuando se puede', () => {
    const has = (a: PlannerAnswers, slug: string) =>
      build(a).days.some((d) => d.exercises.some((e) => e.slug === slug));
    expect(has(answers({ favorites: ['hack-squat'] }), 'hack-squat')).toBe(true);
    expect(has(answers({ favorites: ['glute-bridge'] }), 'glute-bridge')).toBe(true);
    expect(has(meet({ favorites: ['leg-extension'] }), 'leg-extension')).toBe(true);
    expect(has(answers({ favorites: ['hack-squat'], missingStations: ['hack-squat'] }), 'hack-squat')).toBe(false);
  });

  test('días elegidos: lo repetido no queda seguido si se puede evitar', () => {
    const { days } = build(answers({ weekdays: [0, 1, 3, 4] }));
    expect(inWeek(days, 2).map((d) => d.title.split(' ')[0])).toEqual(['Torso', 'Pierna', 'Torso', 'Pierna']);
    // Lunes, martes, miércoles y sábado: los dos días pegados no comparten músculos.
    const spread = build(answers({ weekdays: [0, 1, 2, 5], split: 'body-part' }));
    expect(inWeek(spread.days, 2)).toHaveLength(4);
  });

  test('división pedida y la más cercana', () => {
    expect(build(answers({ split: 'body-part' })).summary.split).toBe('Un músculo por día');
    const short = build(answers({ split: 'body-part', daysPerWeek: 3 })).summary;
    expect(short.reasons.map((r) => r.text).join(' ')).toContain('no cuadra con 3 días');
    expect(build(answers({ split: 'body-part' })).summary.warnings.join(' ')).toContain('no perjudica');
  });

  test('déficit y deporte intenso', () => {
    expect(targetsFor(answers({ phase: 'deficit', volumePreference: 'more', method: 'high-volume' })).pecho).toBe(12);
    expect(targetsFor(answers({ otherSport: 'hard' })).cuádriceps).toBe(10.2);
  });

  test('alternativas sin el equipo que falta', () => {
    const a = answers({ missingStations: ['cable', 'leg-press'], unavailable: ['tricep-pushdown'] });
    const list = alternativesFor('tricep-pushdown', a);
    expect(list.length).toBeGreaterThan(0);
    expect(list.length).toBeLessThanOrEqual(6);
    for (const e of list) expect(e.station ?? []).not.toContain('cable');
    expect(alternativesFor('leg-press', a, 2)).toHaveLength(2);
    expect(alternativesFor('wrist-curl', answers({ equipment: 'bodyweight' }))).toEqual([]);
  });

  test('errores', () => {
    expect(() => build(meet({ equipment: 'dumbbells' }))).toThrow('no_barbell');
    expect(() => build(meet({}, { meetDate: addDays(13) }))).toThrow('meet_too_soon');
    expect(() => build(meet({}, { meetDate: addDays(14) }))).not.toThrow();
  });

  test('variantes según dónde se atora', () => {
    const slugs = (pl: Partial<PL>) =>
      build(meet({ minutes: 90 }, pl)).days.flatMap((d) => d.exercises.map((e) => e.slug));
    expect(slugs({ focus: 'bench-press', stickingPoint: 'lockout' })).toContain('close-grip-bench-press');
    expect(slugs({ focus: 'squat', stickingPoint: 'bottom' })).toContain('pause-squat');
  });

  test('con la espalda baja molesta cambia sentadilla y peso muerto, y avisa', () => {
    const { days, summary } = build(meet({ soreAreas: ['lower-back'] }));
    const slugs = days.flatMap((d) => d.exercises.map((e) => e.slug));
    expect(slugs).not.toContain('squat');
    expect(slugs).not.toContain('deadlift');
    expect(summary.warnings.join(' ')).toContain('En lugar de sentadilla');
  });

  test('alternativas: mismo patrón y permitidas', () => {
    const list = alternativesFor('squat', answers({ soreAreas: ['lower-back'], excluded: ['leg-press'] }));
    expect(list.map((e) => e.slug)).toContain('hack-squat');
    expect(list[0].pattern).toBe('squat');
    for (const e of list) {
      expect(e.loads).not.toContain('lower-back');
      expect(e.slug).not.toBe('leg-press');
    }
    expect(alternativesFor('no-existe', answers())).toEqual([]);
  });
});

describe('la prioridad se nota', () => {
  const big = ['pecho', 'espalda', 'cuádriceps', 'isquiotibiales'] as const;
  test.each(['none', '1-4', '5-10', '11-18', '19-plus', null] as const)(
    'con volumen actual %s, un músculo que ayuda no le quita series',
    (currentVolume) => {
      const setsOf = (a: PlannerAnswers, g: MuscleGroup) =>
        buildPlan(a, { startDate: '2026-12-28', roundTo: 2.5 }).summary.muscles.find((m) => m.group === g)?.sets ?? 0;
      for (const daysPerWeek of [3, 4, 5] as const) {
        for (const group of big) {
          const plain = answers({ currentVolume, daysPerWeek, minutes: 75 });
          const first = { ...plain, priorities: [group] };
          const got = setsOf(first, group);
          const label = `${group} ${daysPerWeek} días`;
          expect(got, label).toBeGreaterThanOrEqual(setsOf(plain, group));
          expect(got, label).toBeGreaterThanOrEqual(targetsFor(first)[group]! * 0.8);
        }
      }
    },
  );
});
