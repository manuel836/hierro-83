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

/** Lo que se dice al preguntar si contar calorías le ha hecho daño. */
export const COUNTING_NOTE: { text: string; evidence: NutriEvidenceId[] } = {
  text: 'En los estudios, registrar lo que comes no causó por sí solo problemas con la comida, pero quien ya batalla con ella suele registrar más. Si te angustia, te armo el plan sin números.',
  evidence: ['roth-2024', 'moody-2025'],
};
