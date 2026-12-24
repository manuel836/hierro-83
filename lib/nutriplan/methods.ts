/** Reseñas de las formas de comer que se pueden elegir, y a quién no se le ofrecen. */
import type { EatingMethod, NutriAnswers, NutriEvidenceId } from './types';

export const METHODS: Record<
  EatingMethod,
  { name: string; pitch: string; bestFor: string; evidence: NutriEvidenceId[] }
> = {
  flexible: {
    name: 'Flexible',
    pitch: 'Comes de todo mientras llegues a tus calorías y a tu proteína. En personas que entrenan pesas bajó lo mismo que un menú rígido. Es la recomendada.',
    bestFor: 'Casi cualquiera, y siempre para empezar.',
    evidence: ['conlin-2021', 'issn-diets-2026'],
  },
  structured: {
    name: 'Menú fijo',
    pitch: 'Repites un menú decidido de antemano. En mujeres con sobrepeso, seguir menús con lista de compras bajó 12 kg en seis meses, contra 8 kg sin ellos.',
    bestFor: 'Quien no quiere pensar cada día qué comer.',
    evidence: ['wing-1996'],
  },
  mexican: {
    name: 'Mexicana de siempre',
    pitch: 'Tortilla de maíz, frijol, verduras y salsa como base. En mujeres de origen mexicano mejoró un poco la respuesta a la insulina frente a la dieta común de Estados Unidos.',
    bestFor: 'Quien quiere comer como en casa.',
    evidence: ['santiago-2016', 'li-2014'],
  },
  mediterranean: {
    name: 'Mediterránea',
    pitch: 'Más pescado, aceite de oliva, leguminosas y nueces. En ensayos largos hubo menos infartos y derrames; para bajar de peso rinde parecido a las demás.',
    bestFor: 'Quien piensa en su corazón a largo plazo.',
    evidence: ['sebastian-2024', 'ge-2020'],
  },
  dash: {
    name: 'Para cuidar la presión (DASH)',
    pitch: 'Mucha fruta, verdura, leguminosas y lácteos con poca grasa, y poca sal. En promedio baja la presión unos 3 puntos.',
    bestFor: 'Quien tiene la presión alta o casos en su familia.',
    evidence: ['filippou-2020', 'huang-2020'],
  },
  'high-carb': {
    name: 'Alta en carbohidrato',
    pitch: 'Más arroz, avena, tortilla y fruta, y menos grasa. No da más músculo, pero puede ayudarte a rendir en sesiones de más de 45 minutos.',
    bestFor: 'Quien entrena largo, con muchas series o dos veces al día.',
    evidence: ['henselmans-2026', 'henselmans-2022', 'king-2022'],
  },
  'low-carb': {
    name: 'Baja en carbohidrato',
    pitch: 'Hasta unos 130 g de carbohidrato al día y más grasa. Para bajar de peso rinde parecido a una dieta baja en grasa: se elige por gusto.',
    bestFor: 'Quien queda satisfecho con huevo, carne, aguacate y queso.',
    evidence: ['issn-diets-2026', 'ge-2020'],
  },
  'time-restricted': {
    name: 'Horario de 8 a 10 horas',
    pitch: 'Comes todo dentro de una ventana de 8 a 10 horas. Con las mismas calorías no baja más que otros horarios, y quien entrena pesas conserva su músculo.',
    bestFor: 'Quien no tiene hambre temprano o de noche.',
    evidence: ['issn-diets-2026', 'ali-2026', 'verdi-2026'],
  },
  keto: {
    name: 'Cetogénica',
    pitch: 'Menos de 50 g de carbohidrato al día. Sí baja de peso, pero tiende a costar algo de músculo y no ayuda a levantar más.',
    bestFor: 'Quien ya la conoce y se siente bien con ella. Para fuerza no la recomiendo.',
    evidence: ['koerich-2023', 'issn-diets-2026'],
  },
};

export const METHOD_ORDER: readonly EatingMethod[] = [
  'flexible',
  'structured',
  'mexican',
  'mediterranean',
  'dash',
  'high-carb',
  'low-carb',
  'time-restricted',
  'keto',
];

/** Por qué no se ofrece una forma de comer a esta persona; null si se puede. */
export function methodBlock(
  method: EatingMethod,
  answers: Pick<NutriAnswers, 'diet' | 'gentle'>,
): string | null {
  const strict = method === 'keto' || method === 'low-carb' || method === 'time-restricted';
  if (strict && answers.gentle) {
    return 'Por lo que contestaste de tu salud, esta necesita seguimiento de un profesional.';
  }
  if (method === 'keto' && (answers.diet === 'vegetarian' || answers.diet === 'vegan')) {
    return 'Sin carne ni pescado no alcanzaría tu proteína con tan poco carbohidrato.';
  }
  if (method === 'low-carb' && answers.diet === 'vegan') {
    return 'Las leguminosas y la soya traen carbohidrato: no alcanzaría tu proteína.';
  }
  return null;
}
