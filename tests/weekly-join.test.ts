/** El árbitro de la revisión única: ni una contradicción entre entreno y comida. */
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { EVIDENCE } from '../lib/planner/evidence';
import type { NutriSuggestion } from '../lib/nutriplan/types';
import type { Suggestion } from '../lib/planner/types';
import { isDecidable, joinReviews, MOST, orderOf, type JoinInput } from '../lib/weekly/join';

const FROM = 2200;
const reason = { title: 'Porqué', text: 'Texto.', evidence: [] };
const train = {
  deload: { id: 'deload', kind: 'deload', title: 'Semana de descarga', reason },
  sets: { id: 'sets:espalda', kind: 'sets', group: 'espalda', delta: 2, title: 'Suma 2 series', reason },
  more: { id: 'sets:isquiotibiales', kind: 'sets', group: 'isquiotibiales', delta: 1, title: 'Suma 1 serie', reason },
  fewer: { id: 'sets:pecho', kind: 'sets', group: 'pecho', delta: -2, title: 'Quita 2 series', reason },
  max: { id: 'max:squat', kind: 'max', lift: 'squat', fromKg: 140, toKg: 142.5, title: 'Sube', reason },
  lower: { id: 'max:deadlift', kind: 'max', lift: 'deadlift', fromKg: 180, toKg: 171, title: 'Baja', reason },
  load: { id: 'load:row', kind: 'load', slug: 'row', percent: 2.5, title: 'Sube 2.5 %', reason },
  lighter: { id: 'load:curl', kind: 'load', slug: 'curl', percent: -5, title: 'Baja 5 %', reason },
  swap: { id: 'swap:x', kind: 'swap', slug: 'x', toSlug: 'y', toName: 'Y', title: 'Cambia X', reason },
  pain: { id: 'keep:pain:knee', kind: 'keep', title: 'Cuida tu rodilla', reason },
  consult: { id: 'consult', kind: 'consult', title: 'Consulta', reason },
  days: { id: 'days', kind: 'days', daysPerWeek: 3, title: 'Menos días', reason },
  time: { id: 'keep:time', kind: 'keep', title: 'El tiempo', reason },
  keep: { id: 'keep', kind: 'keep', title: 'Sigue igual', reason },
} satisfies Record<string, Suggestion>;
const eat = {
  cut: { id: 'calories', kind: 'calories', fromKcal: FROM, toKcal: 2050, maintenance: 2500, title: 'Baja', reason },
  raise: { id: 'calories', kind: 'calories', fromKcal: FROM, toKcal: 2350, maintenance: 2500, title: 'Sube', reason },
  resume: { id: 'resume', kind: 'resume', toKcal: 2000, title: 'Vuelve', reason },
  break: { id: 'break', kind: 'break', weeks: 1, toKcal: 2600, title: 'Descansa', reason },
  pace: { id: 'pace', kind: 'pace', pace: 'slow', fromKcal: FROM, toKcal: 2350, title: 'Más lento', reason },
  reached: { id: 'maintain', kind: 'maintain', toKcal: 2100, title: 'Mantente', reason },
  stop: { id: 'stop', kind: 'maintain', toKcal: 2600, title: 'Pausa la dieta', reason, required: true },
  silent: { id: 'tracking', kind: 'tracking', tracking: 'portions', title: 'Deja de contar', reason },
  consult: { id: 'consult', kind: 'consult', title: 'Consulta', reason },
  protein: { id: 'protein', kind: 'tip', title: 'Sube tu proteína', reason },
  data: { id: 'data', kind: 'tip', title: 'Faltan datos', reason },
  meals: { id: 'meals', kind: 'meals', meals: 4, hungry: 'night', title: 'Cuatro comidas', reason },
  keep: { id: 'keep', kind: 'keep', title: 'Sigue igual', reason },
} satisfies Record<string, NutriSuggestion>;

const calm = { light: false, more: false, taper: false };
const nothing = { consult: false, less: false };
function join(
  training: Suggestion[] | null,
  food: NutriSuggestion[] | null,
  over: Partial<Pick<JoinInput, 'answers' | 'coming' | 'lately'>> & { knowsMeet?: boolean; deficit?: boolean } = {},
) {
  const { answers = { energy: 'good' }, coming = calm, lately = nothing, knowsMeet = false, deficit = false } = over;
  return joinReviews({
    answers,
    training,
    nutrition: food && { suggestions: food, deficit, knowsMeet },
    coming,
    lately,
  });
}
const ids = (list: { id: string }[]) => list.map((s) => s.id);

describe('lo que se estorba', () => {
  test('sin nada que se estorbe, pasa todo tal cual', () => {
    const out = join([train.max, train.fewer], [eat.cut, eat.data]);
    expect(out.training).toEqual([train.fewer, train.max]);
    expect(out.nutrition).toEqual([eat.cut, eat.data]);
  });

  test('con algo que consultar no se sube nada, y el entreno no dice qué fue', () => {
    const out = join([train.max, train.load, train.sets, train.fewer], [eat.consult, eat.stop]);
    expect(ids(out.training)).toEqual(['sets:pecho', 'keep:hold']);
    expect(out.training[1].reason.text).toMatch(/^Hay algo que conviene consultar/);
    expect(ids(out.nutrition)).toEqual(['consult', 'stop']);
    // Sin nada que subir no hace falta explicarlo.
    expect(ids(join([train.keep], [eat.consult]).training)).toEqual(['keep']);
  });

  test('en semana de descarga no se bajan las calorías', () => {
    const out = join([train.deload], [eat.cut, eat.data]);
    expect(ids(out.training)).toEqual(['deload']);
    expect(out.nutrition).toMatchObject([{ id: 'keep:hold', kind: 'keep', title: 'Come igual por ahora' }, eat.data]);
    // Tampoco si el programa ya la trae ligera, o si la descarga la aceptó antes.
    expect(ids(join([train.keep], [eat.cut], { coming: { ...calm, light: true } }).nutrition)).toEqual(['keep:hold']);
    expect(ids(join(null, [eat.cut], { coming: { ...calm, light: true } }).nutrition)).toEqual(['keep:hold']);
  });

  test('ni se vuelve a la dieta: el descanso sigue una semana', () => {
    const [held] = join([train.deload], [eat.resume]).nutrition;
    expect(held).toMatchObject({ id: 'keep:hold', title: 'Sigue en tu descanso' });
    expect(held.reason.text).toMatch(/^Tocaba volver a tu dieta/);
  });

  test('cerca de competir tampoco, salvo que su plan ya lo cuente', () => {
    const coming = { ...calm, taper: true };
    expect(join([train.keep], [eat.cut], { coming }).nutrition[0].reason.title).toBe('Vienen tus pesos más altos');
    expect(join([train.keep], [eat.cut], { coming, knowsMeet: true }).nutrition).toEqual([eat.cut]);
    // Pero una descarga manda aunque el plan cuente la competencia.
    expect(ids(join([train.deload], [eat.cut], { coming, knowsMeet: true }).nutrition)).toEqual(['keep:hold']);
  });

  test('la semana que baja la comida no se suman series', () => {
    const out = join([train.sets, train.more, train.fewer], [eat.cut]);
    expect(ids(out.training)).toEqual(['sets:pecho', 'keep:hold']);
    expect(out.training[1].reason.text).toMatch(/^Ibas a sumar series de espalda e isquiotibiales\. Con menos comida/);
    expect(ids(join([train.sets], [eat.resume]).training)).toEqual(['keep:hold']);
    // Llegar a su peso y mantenerlo no es recortar.
    expect(ids(join([train.sets], [eat.reached]).training)).toEqual(['sets:espalda']);
  });

  test('lo que dejó la última revisión de comida cuenta aunque ahora solo toque el entreno', () => {
    const ill = join([train.max, train.sets, train.fewer], null, { lately: { consult: true, less: false } });
    expect(ids(ill.training)).toEqual(['sets:pecho', 'keep:hold']);
    expect(ill.training[1].reason.title).toBe('Primero, consultar');
    const less = join([train.max, train.sets], null, { lately: { consult: false, less: true } });
    expect(ids(less.training)).toEqual(['max:squat', 'keep:hold']);
    expect(less.training[1].reason.title).toBe('Esta semana comes menos');
  });

  test('si esta semana ya suma series, la comida espera', () => {
    const [held] = join(null, [eat.cut], { coming: { ...calm, more: true } }).nutrition;
    expect(held).toMatchObject({ id: 'keep:hold', reason: { title: 'Esta semana sumas series' } });
    expect(join(null, [eat.raise], { coming: { ...calm, more: true } }).nutrition).toEqual([eat.raise]);
  });

  test('con la proteína corta, primero la proteína', () => {
    const out = join([train.sets], [eat.protein]);
    expect(out.training[0].reason.title).toBe('Primero, tu proteína');
    expect(ids(out.nutrition)).toEqual(['protein']);
  });

  test('en déficit se pueden sumar series, avisando que se avanza más lento', () => {
    const [sets] = join([train.sets], [eat.keep], { deficit: true }).training;
    expect(sets).toMatchObject({ id: 'sets:espalda', delta: 2 });
    expect(sets.reason.text).toMatch(/avanzar más lento es normal\.$/);
    expect(join([train.sets], [eat.keep]).training).toEqual([train.sets]);
  });

  test('descargar y comer más se cuentan juntos', () => {
    for (const one of [eat.raise, eat.pace, eat.break]) {
      expect(join([train.deload], [one]).nutrition[0].reason.text).toMatch(/Va junto con tu semana de descarga/);
      expect(join([train.keep], [one]).nutrition).toEqual([one]);
    }
  });

  test('durmiendo mal y con hambre no se come menos ni se suman series', () => {
    const answers = { energy: 'good' as const, sleep: 'poor' as const, hunger: 'high' as const };
    const out = join([train.sets, train.more, train.max], [eat.cut], { answers });
    expect(ids(out.training)).toEqual(['keep:sleep', 'max:squat']);
    expect(out.training[0].reason.text).toMatch(/Sumar series de espalda e isquiotibiales puede esperar\.$/);
    expect(out.nutrition[0]).toMatchObject({ id: 'keep:hold', reason: { title: 'Primero, dormir', evidence: ['wang-2018', 'nedeltcheva-2010'] } });
    // Comer más sí, y quien tiene que dar el peso sigue con su plan.
    expect(join([train.keep], [eat.raise], { answers }).nutrition).toEqual([eat.raise]);
    expect(join([train.keep], [eat.cut], { answers, knowsMeet: true }).nutrition).toEqual([eat.cut]);
    // En semana ligera el motivo es ese.
    const light = join([train.keep], [eat.cut], { answers, coming: { ...calm, light: true } });
    expect(light.nutrition[0].reason.title).toBe('Es semana de recuperarte');
  });

  test('durmiendo mal y con cansancio o hambre, primero el sueño', () => {
    const asleep = (answers: JoinInput['answers'], training: Suggestion[] = [train.keep]) =>
      ids(join(training, [eat.keep], { answers }).training);
    expect(asleep({ energy: 'poor', sleep: 'poor' })).toEqual(['keep:sleep', 'keep']);
    expect(asleep({ energy: 'good', sleep: 'poor', hunger: 'high' })).toEqual(['keep:sleep', 'keep']);
    expect(asleep({ energy: 'good', sleep: 'poor' })).toEqual(['keep']);
    expect(asleep({ energy: 'poor', sleep: 'fair' })).toEqual(['keep']);
    // La descarga ya lo dice.
    expect(asleep({ energy: 'poor', sleep: 'poor' }, [train.deload])).toEqual(['deload']);
  });
});

describe('cuántas y en qué orden', () => {
  test('la salud va primero y «sigue igual», al final', () => {
    const out = join([train.keep, train.max, train.swap], [eat.data, eat.silent, eat.consult]);
    expect(orderOf(out).map((one) => one.suggestion.id)).toEqual(['consult', 'swap:x', 'tracking', 'keep:hold', 'data', 'keep']);
  });

  test('hasta seis: sobra lo menos importante y cada parte conserva lo suyo', () => {
    const many = [train.lower, train.lighter, train.fewer, train.days, train.max, train.load];
    const out = join(many, [eat.data, eat.meals]);
    expect(out.training.length + out.nutrition.length).toBe(MOST);
    expect(ids(out.nutrition)).toEqual(['meals']);
    expect(ids(out.training)).not.toContain('load:row');
  });

  test('lo de una molestia sale completo aunque pase de seis, y la comida no se queda sin nada', () => {
    const swaps = Array.from({ length: 8 }, (_, i) => ({ ...train.swap, id: `swap:${i}` }));
    const out = join([...swaps, train.max], [eat.data, eat.cut]);
    expect(ids(out.training)).toEqual(ids(swaps));
    expect(ids(out.nutrition)).toEqual(['calories']);
  });

  test('solo se eligen los cambios; consejos, consultas y «rehacer la rutina» se leen', () => {
    const all = orderOf({ training: Object.values(train), nutrition: Object.values(eat) });
    const read = all.filter((one) => !isDecidable(one)).map((one) => one.suggestion.kind);
    expect(new Set(read)).toEqual(new Set(['consult', 'keep', 'tip', 'days']));
  });

  test('los estudios que cita existen', () => {
    const cited = [
      ...join([train.sets], [eat.cut]).training,
      ...join([train.keep], null, { answers: { energy: 'poor', sleep: 'poor' } }).training,
    ].flatMap((s) => s.reason.evidence);
    expect(cited).toEqual(['dejong-2025', 'craven-2022']);
    for (const id of cited) expect(EVIDENCE[id].doi).toMatch(/^10\./);
  });
});

describe('en miles de semanas inventadas', () => {
  const level = fc.constantFrom('good' as const, 'fair' as const, 'poor' as const);
  /** Como los motores: una calificación de calorías a lo más, sin ids repetidos. */
  const food = fc
    .tuple(
      fc.option(fc.constantFrom(eat.cut, eat.raise, eat.resume, eat.break, eat.pace, eat.reached, eat.stop)),
      fc.subarray<NutriSuggestion>([eat.consult, eat.silent, eat.protein, eat.data, eat.meals, eat.keep]),
    )
    .map(([move, rest]) => [...(move ? [move] : []), ...rest])
    // Con algo que consultar, el motor nunca propone comer menos.
    .filter((list) => !(list.includes(eat.consult) && list.some((s) => s === eat.cut || s === eat.resume)));
  const raising = (s: Suggestion) =>
    (s.kind === 'max' && s.toKg > s.fromKg) || (s.kind === 'load' && s.percent > 0) || (s.kind === 'sets' && s.delta > 0);
  const routine = fc
    .shuffledSubarray<Suggestion>(Object.values(train), { minLength: 1, maxLength: 9 })
    // Tampoco junta una descarga con una subida (tests/propiedades.test.ts).
    .map((list) => (list.includes(train.deload) ? list.filter((s) => !raising(s)) : list));
  const week = fc.record({
    training: fc.option(routine),
    food: fc.option(food.filter((list) => list.length > 0)),
    answers: fc.record({ energy: level, sleep: level, hunger: fc.constantFrom('low' as const, 'ok' as const, 'high' as const) }),
    coming: fc.record({ light: fc.boolean(), more: fc.boolean(), taper: fc.boolean() }),
    lately: fc.record({ consult: fc.boolean(), less: fc.boolean() }),
    knowsMeet: fc.boolean(),
    deficit: fc.boolean(),
  });

  test('ninguna contradicción y nada de salud se pierde', async () => {
    await fc.assert(
      fc.property(week, ({ training, food: wanted, ...over }) => {
        const out = join(training, wanted, over);
        const less = out.nutrition.some((s) => (s.kind === 'calories' || s.kind === 'resume') && s.toKcal < FROM);
        if (over.lately.consult) expect(out.training.filter(raising)).toEqual([]);
        if (over.coming.more && !over.knowsMeet) expect(less).toBe(false);
        const light = over.coming.light || out.training.some((s) => s.kind === 'deload');

        // Salud: todo lo que entró, sale.
        const health = [
          ...(training ?? []).filter((s) => ['consult', 'swap'].includes(s.kind) || s.id === 'keep:pain:knee'),
          ...(wanted ?? []).filter(
            (s) => ['consult', 'stop'].includes(s.id) || (s.id === 'tracking' && wanted!.includes(eat.consult)),
          ),
        ];
        const shown = [...out.training, ...out.nutrition];
        for (const s of health) expect(shown).toContain(s);

        if (out.nutrition.some((s) => s.kind === 'consult')) expect(out.training.filter(raising)).toEqual([]);
        if (light || (over.coming.taper && !over.knowsMeet)) expect(less).toBe(false);
        const sleepless = over.answers.sleep === 'poor' && (over.answers.energy === 'poor' || over.answers.hunger === 'high');
        if (sleepless && !over.knowsMeet && training) expect(less).toBe(false);
        if (less || over.lately.less || wanted?.includes(eat.protein) || sleepless) {
          expect(out.training.filter((s) => s.kind === 'sets' && s.delta > 0)).toEqual([]);
        }

        // Cada parte dice algo, sin repetirse, y entre las dos no pasan de seis.
        expect(out.training.length > 0).toBe(training !== null);
        expect(out.nutrition.length > 0).toBe(wanted !== null);
        for (const list of [out.training, out.nutrition]) expect(new Set(ids(list)).size).toBe(list.length);
        expect(shown.length).toBeLessThanOrEqual(Math.max(MOST, health.length + 2));

        // Lo que explica una espera habla de algo que sí se ve.
        const held = out.training.find((s) => s.id === 'keep:hold');
        if (held?.title === 'Las mismas series por ahora' && held.reason.title === 'Esta semana comes menos') {
          expect(less || over.lately.less).toBe(true);
        }
      }),
      { numRuns: 5000 },
    );
  });

  test('una parte sola queda igual que sin la otra', async () => {
    await fc.assert(
      fc.property(week, ({ training, coming, deficit }) => {
        const list = (training ?? [train.keep]).slice(0, MOST);
        const out = join(list, null, { coming, deficit });
        expect(new Set(out.training)).toEqual(new Set(list));
        expect(out.nutrition).toEqual([]);
      }),
      { numRuns: 500 },
    );
  });
});
