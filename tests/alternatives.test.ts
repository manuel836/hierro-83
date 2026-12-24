/** Alternativas cuando falta el equipo o no gusta el ejercicio. */
import { describe, expect, test } from 'vitest';
import { alternativesTo } from '../lib/exercises/alternatives';
import type { ExerciseRow } from '../lib/exercises/search';

const row = (
  id: string,
  equipment: string[],
  extra: Partial<ExerciseRow> = {},
): ExerciseRow => ({
  id,
  user_id: null,
  name: id,
  muscle_groups: ['pecho'],
  equipment,
  unilateral: false,
  category: 'strength',
  mechanic: 'compound',
  primary_muscles: ['pectoralis_major'],
  ...extra,
});

const bench = row('press', ['barra', 'banco']);
const ids = (list: ReturnType<typeof alternativesTo>) =>
  list.map((a) => a.exercise.id);

describe('alternativesTo', () => {
  test('exige compartir músculo y ordena por cuántos comparte', () => {
    const both = row('dos', ['polea'], {
      primary_muscles: ['pectoralis_major', 'triceps_brachii'],
    });
    const original = {
      ...bench,
      primary_muscles: ['pectoralis_major', 'triceps_brachii'],
    };
    const leg = row('pierna', ['máquina'], {
      primary_muscles: ['quadriceps'],
    });
    expect(
      ids(alternativesTo(original, [row('uno', ['polea']), leg, both])),
    ).toEqual(['dos', 'uno']);
  });

  test('prefiere otro equipo y la misma mecánica; el banco no cuenta', () => {
    const library = [
      row('a-barra', ['barra']),
      row('b-aislado', ['polea'], { mechanic: 'isolation' }),
      row('c-mancuernas', ['mancuernas', 'banco']),
    ];
    expect(ids(alternativesTo(bench, library))).toEqual([
      'c-mancuernas',
      'b-aislado',
      'a-barra',
    ]);
  });

  test('si falta el equipo no propone el mismo; si no gusta, sí', () => {
    const library = [row('cerrado', ['banco', 'barra'])];
    expect(alternativesTo(bench, library)).toEqual([]);
    expect(
      ids(alternativesTo(bench, library, { reason: 'dislike' })),
    ).toEqual(['cerrado']);
  });

  test('deja fuera el original, los excluidos y lo que no es fuerza', () => {
    const library = [
      bench,
      row('ya', ['polea']),
      row('estira', ['suelo'], { category: 'stretching' }),
      row('libre', ['mancuernas']),
    ];
    expect(ids(alternativesTo(bench, library, { exclude: ['ya'] }))).toEqual([
      'libre',
    ]);
  });

  test('respeta el límite y explica con qué se hace', () => {
    const library = Array.from({ length: 9 }, (_, i) =>
      row(`m${i}`, ['máquina']),
    );
    const found = alternativesTo(bench, library);
    expect(found).toHaveLength(6);
    expect(found[0].why).toBe('Mismo músculo, en máquina');
    expect(alternativesTo(bench, [row('x', [])])[0].why).toBe(
      'Mismo músculo, sin equipo',
    );
  });

  test('sin músculos detallados compara por grupo', () => {
    const own = row('propio', [], {
      primary_muscles: undefined,
      category: undefined,
    });
    expect(ids(alternativesTo(own, [row('a', ['polea'])]))).toEqual(['a']);
  });

  test('a igualdad, la dificultad parecida va primero', () => {
    const original = { ...bench, difficulty: 'beginner' as const };
    const library = [
      { ...row('a', ['polea']), difficulty: 'advanced' as const },
      { ...row('b', ['polea']), difficulty: 'beginner' as const },
    ];
    expect(ids(alternativesTo(original, library))).toEqual(['b', 'a']);
  });
});
