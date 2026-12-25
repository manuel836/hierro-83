/** Qué ejercicios se pueden analizar en video, por su nombre. Puro. */
import type { Lift, PullStyle } from './types';

/**
 * Las palabras que puede llevar el levantamiento de competencia. Con cualquier otra (pausa,
 * frontal, mancuernas, rumano…) es una variante: compararla con él engañaría.
 */
const WORDS: Record<Lift, { must: RegExp; can: string }> = {
  squat: {
    must: /sentadilla|squat/,
    can: 'sentadilla squat back trasera libre completa profunda low high bar baja alta',
  },
  bench: { must: /banca|bench|press plano/, can: 'press banca bench plano plana' },
  deadlift: { must: /peso muerto|deadlift/, can: 'peso muerto deadlift convencional conventional sumo' },
};
const ANYWHERE = 'con de en barra barbell competencia powerlifting';

/** null: ese ejercicio no se analiza. `style`: solo si el nombre lo dice. */
export function techniqueLift(name: string): { lift: Lift; style: PullStyle | null } | null {
  const plain = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const words: string[] = plain.match(/[\p{L}\d]+/gu) ?? [];
  for (const lift of Object.keys(WORDS) as Lift[]) {
    const { must, can } = WORDS[lift];
    const allowed = `${can} ${ANYWHERE}`.split(' ');
    if (!must.test(plain) || !words.every((word) => allowed.includes(word))) continue;
    if (words.includes('sumo')) return { lift, style: 'sumo' };
    return { lift, style: /convencional|conventional/.test(plain) ? 'conventional' : null };
  }
  return null;
}
