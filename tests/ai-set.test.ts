/** La segunda mirada: las frases son de la app y el resumen solo pasa si no inventa. */
import { describe, expect, test } from 'vitest';
import { canLook, readSet, setAsk, shotLabels } from '../lib/ai/set';

const reps = [
  { cm: 61.6, up: 0.512, stick: 40 },
  { cm: 60, up: 0.4, stick: null },
];
/** Las repeticiones de las que se mandaron imágenes. */
const SEEN = [1, 2];
const reply = (puntos: object[], resumen = 'Recorriste 62 cm en la 1. Sube parejo.') => JSON.stringify({ puntos, resumen });
const point = (id: string, estado: string, rep: number | null = null) => ({ id, estado, rep });

describe('lo que dice la app', () => {
  test('lo que hay que mejorar va con su repetición; lo no comprobado que está bien se calla', () => {
    const look = readSet(reply([point('arriba', 'bien'), point('talones', 'mejorar', 2), point('rodillas', 'bien')]), 'squat', reps, SEEN)!;
    expect(look.notes).toEqual([
      { tone: 'warn', text: 'En la 2 se te levantan los talones abajo.' },
      { tone: 'good', text: 'Terminas extendido arriba.' },
    ]);
    expect(look.summary).toBe('Recorriste 62 cm en la 1. Sube parejo.');
  });

  test('lo que no se ve y lo que no contestó se juntan en una frase', () => {
    const look = readSet(reply([point('arriba', 'no_se_ve')]), 'deadlift', reps, SEEN)!;
    expect(look.notes).toEqual([
      { tone: 'unseen', text: 'No se alcanza a ver si terminas extendido arriba, tus brazos ni si te echas hacia atrás.' },
    ]);
  });

  test('una repetición que no existe no se dice', () => {
    const look = readSet(reply([point('arriba', 'mejorar', 7)]), 'squat', reps, SEEN)!;
    expect(look.notes[0]).toEqual({ tone: 'warn', text: 'No terminas de extender cadera y rodillas arriba.' });
  });

  test('una repetición de la que no vio imágenes tampoco', () => {
    const look = readSet(reply([point('talones', 'mejorar', 2)]), 'squat', reps, [1])!;
    expect(look.notes[0].text).toBe('Se te levantan los talones abajo.');
  });

  test('si de un punto dice bien y mal, vale la queja', () => {
    const look = readSet(reply([point('arriba', 'bien', 1), point('arriba', 'mejorar', 2)]), 'deadlift', reps, SEEN)!;
    expect(look.notes[0]).toEqual({ tone: 'warn', text: 'En la 2 no terminas de extender cadera y rodillas arriba.' });
    expect(look.notes.some(({ tone }) => tone === 'good')).toBe(false);
  });

  test.each([
    'La velocidad bajó de 0.51 a 0.40 m/s y te frenaste al 40 %. En la próxima serie, empuja el piso.',
    'Recorriste 60-62 cm en las 2 repeticiones; subiste a 0,51 m/s en la primera.',
  ])('un resumen que copia las medidas se enseña: %s', (resumen) => {
    expect(readSet(reply([], resumen), 'squat', reps, SEEN)!.summary).toBe(resumen);
  });

  test.each([
    ['inventa un número', 'Bajaste 75 cm.'],
    ['habla de la espalda y la salud', 'Evita redondear la espalda baja para cuidar tu salud.'],
    ['habla de molestias', 'Puede haber molestias en las rodillas.'],
    ['receta kilos con letra', 'Baja diez kilos la próxima.'],
    ['receta segundos', 'Pausa 2 segundos abajo.'],
    ['receta series', 'Haz 2 series más.'],
    ['habla de dolor', 'Si sientes dolor, baja el peso.'],
    ['habla de la columna', 'Cuida tu columna.'],
  ])('si el resumen %s, se quita', (_, resumen) => {
    expect(readSet(reply([], resumen), 'squat', reps, SEEN)!.summary).toBeNull();
  });

  test.each(['{"puntos":', 'No sé.', 'null', '{"resumen":"x"}'])('%s no sirve', (text) => {
    expect(readSet(text, 'squat', reps, SEEN)).toBeNull();
  });

  test('con ```json se lee igual', () => {
    expect(readSet(`\`\`\`json\n${reply([point('arriba', 'bien')])}\n\`\`\``, 'squat', reps, SEEN)).not.toBeNull();
  });
});

test('en banca no se mira', () => {
  expect([canLook('squat'), canLook('deadlift'), canLook('bench')]).toEqual([true, true, false]);
});

test('se le mandan las medidas redondeadas y el rótulo de cada imagen', () => {
  expect(setAsk(reps)).toContain('1: recorrido 62 cm, subida 0.51 m/s, se frena al 40 % de la subida\n2: recorrido 60 cm, subida 0.40 m/s');
  expect(shotLabels([{ rep: 2, moment: 'top' }])).toContain('1. Repetición 2, arriba, al terminar');
});
