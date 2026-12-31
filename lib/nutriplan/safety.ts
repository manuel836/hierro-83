/**
 * Preguntas de seguridad previas. La app no diagnostica: decide si puede armar
 * un plan y con qué cuidado. Lo contestado no se guarda, solo su efecto.
 */
import type { NutriEvidenceId, Sex } from './types';

export interface SafetyItem {
  id: string;
  label: string;
  /** block: no arma el plan; gentle: con calma y visto bueno; low-sodium: con poca sal. */
  effect: 'block' | 'gentle' | 'low-sodium';
  /** Solo se pregunta a estas personas; sin lista, a todas. */
  onlyFor?: Sex[];
  text: string;
  evidence: NutriEvidenceId[];
}

export const SAFETY_ITEMS: readonly SafetyItem[] = [
  {
    id: 'eating-disorder',
    label: 'Un trastorno de la alimentación, ahora o antes',
    effect: 'block',
    text: 'Contar calorías o seguir un menú puede hacerte daño, y esta app no es el lugar para cuidarlo. Habla con tu médico o psicólogo. La Línea de la Vida (800 911 2000) orienta gratis en salud mental las 24 horas.',
    evidence: ['roth-2024', 'moody-2025'],
  },
  {
    id: 'pregnancy',
    label: 'Embarazo o lactancia',
    effect: 'block',
    text: 'Necesitas otras cantidades, y no es momento de bajar de peso con una app. Pide tu plan a tu médico o nutriólogo.',
    evidence: ['dri-2023'],
  },
  {
    id: 'no-period',
    label: 'Tres meses o más sin regla, sin embarazo, anticonceptivo ni menopausia',
    effect: 'block',
    onlyFor: ['female', 'unspecified'],
    text: 'Puede ser señal de que comes menos de lo que tu cuerpo necesita. Antes de cambiar tu dieta, consulta.',
    evidence: ['reds-2023'],
  },
  {
    id: 'kidney',
    label: 'Enfermedad del riñón',
    effect: 'block',
    text: 'Cuánta proteína comer lo decide tu médico: la meta general es mucho menor que la de este plan. Si ya tienes tus metas, escríbelas en Nutrición, en «Objetivo del día».',
    evidence: ['kdigo-2024'],
  },
  {
    id: 'bariatric',
    label: 'Una cirugía para bajar de peso',
    effect: 'block',
    text: 'Tus porciones, tu proteína y tus vitaminas necesitan un plan de tu equipo médico.',
    evidence: [],
  },
  {
    id: 'glucose',
    label: 'Diabetes o medicinas para la glucosa',
    effect: 'gentle',
    text: 'Cambiar lo que comes mueve tu glucosa y puede cambiar la dosis de tus medicinas. Háblalo antes con tu médico.',
    evidence: [],
  },
  {
    id: 'weight-meds',
    label: 'Medicinas para bajar de peso, como semaglutida',
    effect: 'gentle',
    text: 'Quitan el hambre, y es fácil comer muy poca proteína y perder músculo. Tu médico debe conocer este plan.',
    evidence: ['mozaffarian-2025'],
  },
  {
    id: 'chronic',
    label: 'Enfermedad del corazón, del hígado u otra crónica',
    effect: 'gentle',
    text: 'Esta app no puede valorar tu caso. Enséñale el plan a tu médico antes de empezar.',
    evidence: [],
  },
  {
    id: 'pressure',
    label: 'Presión alta',
    effect: 'low-sodium',
    text: 'Armaré tu menú con poca sal. Si tomas medicina para la presión, avisa a tu médico: al bajar de peso la dosis puede cambiar.',
    evidence: ['huang-2020', 'filippou-2020'],
  },
];

/** Por qué no se pudo armar el plan, dicho a la persona. */
export const START_ERRORS: Record<string, { text: string; evidence: NutriEvidenceId[] }> = {
  under_age: {
    text: 'Este plan es para mayores de 18 años. A tu edad ayudan más los hábitos que las calorías: come con tu familia, no te saltes comidas y muévete. Si quieres cambiar tu peso, habla con tu pediatra o un nutriólogo.',
    evidence: ['golden-2016'],
  },
  underweight: {
    text: 'Con tu estatura, tu peso ya está por debajo de lo saludable: no te propongo bajar más. Elige mantenerte o ganar músculo, y consulta si bajaste sin querer.',
    evidence: ['reds-2023'],
  },
  thin: {
    text: 'Con tu peso o tu grasa de hoy no conviene bajar más. Elige mantenerte, ganar músculo o las dos cosas a la vez, y consulta si bajaste sin querer.',
    evidence: ['reds-2023'],
  },
  much_cardio: {
    text: 'Con más de 10 horas de cardio a la semana, comer de menos puede afectar tus hormonas, tus huesos y tu rendimiento. No te propongo bajar sin un profesional que te siga de cerca.',
    evidence: ['reds-2023'],
  },
  unintended_loss: {
    text: 'Bajar de peso sin buscarlo puede tener muchas causas. Antes de cambiar tu dieta, consulta a tu médico.',
    evidence: [],
  },
  goal_too_low: {
    text: 'Esa meta de peso queda más abajo de lo que conviene para tu estatura. Elige una más alta.',
    evidence: ['reds-2023'],
  },
  goal_mismatch: {
    text: 'Tu meta de peso no va con tu objetivo. Regresa y cambia una de las dos.',
    evidence: [],
  },
  method_blocked: {
    text: 'La forma de comer que elegiste no va con tus otras respuestas. Regresa y elige otra.',
    evidence: [],
  },
};

/**
 * SCOFF: cinco preguntas para saber si conviene consultar. Van tal cual se usaron con jóvenes
 * mexicanos (Sánchez-Armass 2012): no se corrigen ni se pasan a «tú». No se guardan.
 */
export const SCOFF: readonly string[] = [
  '¿Usted se provoca el vómito porque se siente lleno(a)?',
  '¿Le preocupa que haya perdido el control sobre la cantidad de comida que ingiere?',
  '¿Cree que está gordo(a) aunque los demás digan que está demasiado delgado(a)?',
  '¿Ha perdido recientemente más de 7 kg en un periodo de 3 meses?',
  '¿Usted diría que la comida domina su vida?',
];
/** Desde dos «sí» conviene consultar (Sánchez-Armass 2017). */
export const SCOFF_CUT = 2;

/** Cuando la comida ya angustia: no hay plan, hay a dónde acudir. */
export const FOOD_HELP: { text: string; evidence: NutriEvidenceId[] } = {
  text: 'Gracias por decirlo. Contar no es la mejor ayuda ahora, así que no te armo un plan. Habla con tu médico o con un profesional de salud mental. La Línea de la Vida (800 911 2000) orienta gratis las 24 horas.',
  evidence: ['levinson-2017', 'roth-2024'],
};

/** Antes y después de las cinco preguntas. */
export const SCOFF_NOTE: { intro: string; clear: string; evidence: NutriEvidenceId[] } = {
  intro: 'Cinco preguntas cortas para saber si conviene consultar. No se guardan.',
  clear: 'Te armo el plan por porciones, sin números y con calma. Estas preguntas no descartan un problema: si la comida te angustia, consulta.',
  evidence: ['sanchez-armass-2012', 'sanchez-armass-2017'],
};

/** Cambió su respuesta después de marcar algo que preocupa. */
export const COUNTING_CAUTIOUS =
  'Por lo que marcaste antes, te armo el plan por porciones, sin números y sin recortar comida. Si la comida te angustia, consulta.';

/** Prefiere no decir qué siente al contar. */
export const COUNTING_PRIVATE = 'Está bien. Te armo el plan por porciones, sin números y sin recortar comida.';
