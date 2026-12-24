/** Lógica de la pantalla del entreno: relleno de la serie, saltos y avance. */
import { describe, expect, test } from 'vitest';
import {
  exerciseProgress,
  prefillSet,
  sessionProgress,
  stepValue,
  weightStep,
  type PrefillInput,
} from '../lib/sessions/planned';

const base: PrefillInput = {
  target: { repMin: 8, repMax: 12, rir: 2 },
  today: [],
  previous: [],
  lastSet: null,
  equipment: ['barra'],
  bodyweight: false,
};

const done = (
  weight_kg: number,
  reps: number,
  extra: Partial<PrefillInput['today'][number]> = {},
) => ({ weight_kg, reps, is_warmup: false, side: 'both' as const, ...extra });

describe('prefillSet', () => {
  test('en descarga no progresa: mismo peso y las repeticiones previstas', () => {
    const planned = [{ reps: 6, repsMax: 10, weightKg: null, rir: 4, deload: true }];
    const previous = [{ weightKg: 60, reps: 10, rir: 4 }];
    const expected = {
      weightKg: 60,
      reps: 6,
      rir: 4,
      reason: 'Semana de descarga: mismo peso, menos repeticiones',
    };
    expect(prefillSet({ ...base, planned, previous })).toEqual(expected);
    expect(
      prefillSet({ ...base, planned: [planned[0], planned[0]], previous, today: [done(70, 9)] }),
    ).toEqual(expected);
  });

  test('la serie prevista con peso manda sobre lo hecho hoy', () => {
    const result = prefillSet({
      ...base,
      planned: [
        { reps: 5, weightKg: 80 },
        { reps: 3, weightKg: 90, rir: 1, amrap: true },
      ],
      today: [done(70, 5)],
    });
    expect(result).toMatchObject({ weightKg: 90, reps: 3, rir: 1 });
    expect(result.reason).toBe('Haz 3 o más: todas las repeticiones buenas que puedas.');
  });

  test('prevista sin peso: sugiere con las series de la vez anterior', () => {
    const result = prefillSet({
      ...base,
      planned: [{ reps: 8, repsMax: 10, weightKg: null, rir: 2 }],
      previous: [{ weightKg: 60, reps: 10, rir: 3 }],
    });
    expect(result).toMatchObject({ weightKg: 62.5, reps: 8, rir: 2 });
  });

  test('las series iguales siguen a la anterior y no vuelven al mínimo', () => {
    const planned = [
      { reps: 8, repsMax: 12, weightKg: null, rir: 2 },
      { reps: 8, repsMax: 12, weightKg: null, rir: 2 },
      { reps: 15, weightKg: null, rir: 1 },
    ];
    const reps = (today: PrefillInput['today']) =>
      prefillSet({ ...base, planned, today }).reps;
    expect(reps([done(60, 11)])).toBe(11);
    expect(reps([done(60, 6)])).toBe(8);
    // La tercera es distinta: manda lo previsto.
    expect(reps([done(60, 11), done(60, 11)])).toBe(15);
  });

  test('prevista sin peso y sin historial: explica cómo elegirlo', () => {
    const result = prefillSet({
      ...base,
      planned: [{ reps: 10, weightKg: null, rir: 3 }],
    });
    expect(result).toEqual({
      weightKg: null,
      reps: 10,
      rir: 3,
      reason:
        'Elige un peso con el que llegues a 10 reps dejando 3 en reserva',
    });
  });

  test('sigue el peso de hoy, sin contar calentamiento ni dropsets', () => {
    const result = prefillSet({
      ...base,
      today: [
        done(40, 10, { is_warmup: true }),
        done(62.5, 9),
        done(45, 12, { set_type: 'drop' }),
      ],
      previous: [{ weightKg: 60, reps: 10, rir: 2 }],
    });
    expect(result).toMatchObject({ weightKg: 62.5, reps: 9, rir: 2 });
  });

  test('sin rango usa la última vez y no inventa RIR', () => {
    expect(
      prefillSet({ ...base, target: {}, lastSet: { weightKg: 0, reps: 7 } }),
    ).toMatchObject({ weightKg: 0, reps: 7, rir: null });
  });

  test('sin nada no rellena peso', () => {
    expect(prefillSet({ ...base, target: {} })).toEqual({
      weightKg: null,
      reps: null,
      rir: null,
      reason: null,
    });
    expect(prefillSet({ ...base, bodyweight: true }).reason).toBeNull();
  });
});

describe('botones de peso y reps', () => {
  test('salto según el equipo', () => {
    expect(weightStep(['mancuernas'])).toBe(1);
    expect(weightStep(['barra'])).toBe(2.5);
    expect(weightStep(['máquina'])).toBe(2.5);
  });

  test('nunca baja de 0 ni arrastra decimales', () => {
    expect(stepValue('', 2.5)).toBe('2.5');
    expect(stepValue('1', -2.5)).toBe('0');
    expect(stepValue('0.1', 0.2)).toBe('0.3');
  });
});

describe('avance', () => {
  const set = (side: 'both' | 'left' | 'right', is_warmup = false) => ({
    exercise_id: 'a',
    side,
    is_warmup,
  });

  test('el calentamiento no cuenta', () => {
    expect(
      exerciseProgress({ exercise_id: 'a', target_sets: 2 }, [
        set('both', true),
        set('both'),
      ]),
    ).toEqual({ done: 1, target: 2, complete: false });
  });

  test('unilateral: un par es una serie', () => {
    const exercise = { exercise_id: 'a', target_sets: 1, unilateral: true };
    expect(exerciseProgress(exercise, [set('left')]).complete).toBe(false);
    expect(
      exerciseProgress(exercise, [set('left'), set('right')]).complete,
    ).toBe(true);
  });

  test('las series de más no inflan el total', () => {
    expect(
      sessionProgress(
        [
          { exercise_id: 'a', target_sets: 1 },
          { exercise_id: 'b', planned_sets: [{ reps: 5, weightKg: null }] },
          { exercise_id: 'c' },
        ],
        [set('both'), set('both'), { ...set('both'), exercise_id: 'c' }],
      ),
    ).toEqual({ done: 2, total: 3 });
  });
});
