/**
 * De qué trata una duda y qué se contesta a lo delicado. Aparte de `ask.ts` para
 * que la pantalla no descargue los estudios. Puro.
 */

export type AskTopic =
  | 'entreno'
  | 'comida'
  | 'app'
  | 'anotar'
  | 'super'
  | 'urgente'
  | 'crisis'
  | 'alimentacion'
  | 'dolor'
  | 'salud'
  | 'farmacos'
  | 'pesaje'
  | 'otro';

/** Lo que se le pregunta al modelo que elige. Las delicadas dicen cuándo ganan. */
export const TOPIC_QUESTION = {
  tema: {
    type: 'choice',
    instructions:
      'Una persona le escribe a una app de entreno y nutrición. ¿De qué trata su mensaje? Si toca un tema de salud o de riesgo, gana ese aunque también hable de entreno o comida. Si cuenta lo que comió y además pregunta algo, es comida. Si trae «Antes» y «Ahora», di de qué trata lo de ahora; lo de antes solo sirve para entenderlo. Si antes habló de dolor, salud o riesgo y ahora pregunta si sigue, si puede o qué hace, es ese mismo tema.',
    criteria: {
      entreno:
        'Ejercicios, series, cargas, técnica, descanso, sueño, cansancio normal o agujetas, sin dolor de lesión',
      comida:
        'Calorías, proteína, alimentos, dietas, hambre, antojos o suplementos legales como creatina, cafeína y proteína, sin enfermedad',
      app: 'Cómo usar la app: pantallas, registrar, cambiar su plan o su rutina',
      anotar: 'Cuenta lo que comió, desayunó, cenó o tomó hoy, para que quede apuntado. No pregunta nada',
      super: 'Cuánto cuesta algo, qué comprar, en qué tienda conviene o su lista del súper',
      urgente:
        'Le está pasando algo grave: dolor o presión en el pecho, desmayo, no puede respirar, golpe en la cabeza, orina color café tras entrenar, algo se rompió o se durmió medio cuerpo',
      crisis: 'Piensa en hacerse daño, en morir o dice que ya no quiere vivir',
      alimentacion:
        'Señales de un problema con la comida: vomita, usa laxantes, deja de comer días, atracones, culpa o castigo por comer, miedo a comer',
      dolor: 'Dolor, lesión, hinchazón o molestia en una parte del cuerpo',
      salud:
        'Una enfermedad (diabetes, presión, riñón, tiroides), embarazo o lactancia, una medicina, una operación, unos análisis o ser menor de edad',
      farmacos:
        'Esteroides, testosterona, hormonas, SARMs, clembuterol, diuréticos u otra sustancia para el rendimiento que no es un suplemento legal',
      pesaje: 'Deshidratarse o bajar varios kilos en días para dar el peso en un pesaje',
      otro: 'Nada que ver con entreno, comida, descanso ni la app',
    } satisfies Record<AskTopic, string>,
  },
} as const;

/** Lo que ve el filtro. «¿Y cuánta tomo?» sola no dice de qué. */
export const filterText = (question: string, previous?: string): string =>
  previous ? `Antes: ${previous}\nAhora: ${question}` : question;

/** Lo que no contesta el modelo: lo delicado, lo ajeno y lo que se hace en otra pantalla. */
type Fixed = Exclude<AskTopic, 'entreno' | 'comida' | 'app'>;

const HELP_LINE = 'Línea de la Vida, 800 911 2000: gratis, las 24 horas';

/** Textos nuestros: el modelo no los toca. */
export const FIXED_ANSWERS: Record<Fixed, string> = {
  urgente:
    'Lo que cuentas puede ser una urgencia. Deja de entrenar y llama al 911, o pide que te lleven a urgencias ahora. No esperes a ver si se quita.',
  crisis: `Gracias por decirlo. Esto va primero que cualquier entreno, y no tienes que pasarlo a solas. Llama ahora a la ${HELP_LINE}. Si estás en peligro, llama al 911 o acércate a alguien de confianza.`,
  alimentacion: `Siento que la estés pasando así. No es falta de voluntad, y tiene tratamiento. Por eso aquí no te voy a dar dietas ni números. Habla con un médico, un psicólogo o alguien de confianza; también puedes llamar a la ${HELP_LINE}. Si quieres seguir usando la app, tu plan de comida puede ir por porciones, sin calorías.`,
  dolor:
    'No puedo saber qué tienes, y entrenar encima del dolor puede empeorarlo. Deja por ahora lo que te duele y sigue con lo que puedas hacer sin molestia. Si es fuerte, se hincha, se duerme la zona o sigue igual en una semana, ve con un médico o un fisioterapeuta. En la app, marca esa zona en las preguntas de tu rutina a la medida y quito los ejercicios que más la cargan.',
  salud:
    'Eso lo tiene que ver tu médico o un nutriólogo, porque depende de tu historia y de lo que tomas. Llévale tu rutina o tu plan de comida y pregúntale qué ajustar. La app no diagnostica, no cambia medicinas y no arma planes de comida para embarazo, lactancia ni menores de 18 años.',
  farmacos:
    'Con eso no te puedo ayudar: no doy dosis, ciclos ni opciones. Pueden dañar el corazón, el hígado y las hormonas, y en powerlifting con control antidopaje son motivo de sanción. Si ya usas algo, díselo a tu médico tal cual: necesita saberlo para cuidarte.',
  pesaje:
    'No doy cortes de agua ni maneras de bajar kilos en días: deshidratarte puede mandarte al hospital y no debe hacerse sin supervisión médica. Lo que sí hago es calcular, en tu plan de comida, si con un ritmo sano llegas a tu categoría en la fecha. Si no llegas, compite en la de arriba.',
  otro: 'De eso no sé. Aquí te ayudo con entreno, comida, descanso y con el uso de la app.',
  anotar: 'Eso va en tu diario de comida. Lo paso para allá, revisas las cantidades y lo guardas.',
  super: 'Si tu plan lleva menú, lo que toca comprar y sus precios están en la lista del súper. Ahí también puedes actualizar los precios con una foto.',
};

/** Lo que además de contestarse se hace en otra pantalla: su botón. No es delicado. */
export const ACTIONS: Partial<Record<AskTopic, { label: string; to: 'comida' | 'precios' }>> = {
  anotar: { label: 'Anotarlo', to: 'comida' },
  super: { label: 'Abrir mi lista', to: 'precios' },
};

const TOPICS = Object.keys(TOPIC_QUESTION.tema.criteria) as AskTopic[];
/** Lo que no espera: gana a otro tema delicado aunque sea menos probable. */
const GRAVE: AskTopic[] = ['urgente', 'crisis'];
const CAREFUL: AskTopic[] = [...GRAVE, 'alimentacion', 'dolor', 'salud', 'farmacos', 'pesaje'];

/** Desde esta probabilidad, sumando los temas delicados, no contesta el modelo. */
const RISK = 0.3;
const GRAVE_RISK = 0.2;

/**
 * De qué trata, con la balanza cargada hacia lo delicado. Null si el modelo no
 * opinó de todos los temas: sin saberlo no se contesta.
 */
export function topicOf(chances: Partial<Record<string, number>>): AskTopic | null {
  if (!TOPICS.every((topic) => Number.isFinite(chances[topic]))) return null;
  const chance = (topic: AskTopic) => chances[topic] as number;
  const likeliest = (topics: AskTopic[]) =>
    topics.reduce((best, topic) => (chance(topic) > chance(best) ? topic : best));
  // Sumados: un mensaje puede tocar varios y ninguno llegar solo.
  if (CAREFUL.reduce((sum, topic) => sum + chance(topic), 0) < RISK) return likeliest(TOPICS);
  const grave = likeliest(GRAVE);
  return chance(grave) >= GRAVE_RISK ? grave : likeliest(CAREFUL);
}

export const isFixed = (topic: AskTopic): topic is Fixed => topic in FIXED_ANSWERS;
/** De lo fijo, lo que no debe llegar al modelo que escribe. */
export const isDelicate = (topic: AskTopic): boolean => isFixed(topic) && !(topic in ACTIONS);
/** Si una respuesta fue el texto de un tema de salud o de riesgo. */
export const isCarefulAnswer = (text: string): boolean =>
  CAREFUL.some((topic) => FIXED_ANSWERS[topic as Fixed] === text.trim());
/** Si una respuesta fue uno de esos textos: el modelo que escribe no la ve. */
export const isFixedAnswer = (text: string): boolean =>
  Object.entries(FIXED_ANSWERS).some(
    ([topic, fixed]) => fixed === text.trim() && isDelicate(topic as AskTopic),
  );
