/** Las fuentes de docs/evidencia-cocina.md, y por qué se hace cada cosa. */
import type { Study } from '../../components/planner/ReasonList';

export const KITCHEN_EVIDENCE: Record<string, Study> = {
  fsis: {
    cite: 'Departamento de Agricultura de Estados Unidos (FSIS)',
    title: 'Leftovers and Food Safety',
    level: 'A',
    url: 'https://www.fsis.usda.gov/food-safety/safe-food-handling-and-preparation/food-safety-basics/leftovers-and-food-safety',
  },
  'fss-rice': {
    cite: 'Food Standards Scotland',
    title: 'Rice: how to cook, cool and store it safely',
    level: 'A',
    url: 'https://www.foodstandards.gov.scot/consumers/food-safety/at-home/rice',
  },
  unl: {
    cite: 'Extensión de la Universidad de Nebraska-Lincoln',
    title: 'Freezing Rice and Pasta',
    level: 'C',
    url: 'https://food.unl.edu/article/freezing-rice-and-pasta/',
  },
  'unl-leftovers': {
    cite: 'Extensión de la Universidad de Nebraska-Lincoln',
    title: 'Leftover Food Safety',
    level: 'C',
    url: 'https://food.unl.edu/article/leftover-food-safety/',
  },
  nchfp: {
    cite: 'National Center for Home Food Preservation, Universidad de Georgia',
    title: 'Foods That Do Not Freeze Well',
    level: 'C',
    url: 'https://nchfp.uga.edu/how/freeze/freeze-general-information/foods-that-do-not-freeze-well/',
  },
  'nom-251': {
    cite: 'NOM-251-SSA1-2009, Secretaría de Salud',
    title: 'Prácticas de higiene para el proceso de alimentos, bebidas o suplementos alimenticios',
    level: 'A',
    url: 'https://dof.gob.mx/nota_detalle_popup.php?codigo=5133449',
  },
  fda: {
    cite: 'Administración de Alimentos y Medicamentos de Estados Unidos (FDA)',
    title: 'Natural Toxins in Food',
    level: 'A',
    url: 'https://www.fda.gov/food/chemical-contaminants-metals-pesticides-food/natural-toxins-food',
  },
  'ducrot-2017': {
    cite: 'Ducrot et al., 2017: 40,554 adultos',
    title: 'Meal planning is associated with food variety, diet quality and body weight status in a large sample of French adults',
    level: 'C',
    doi: '10.1186/s12966-017-0461-7',
  },
};

export const KITCHEN_REASONS: { title: string; text: string; evidence: string[] }[] = [
  {
    title: 'Tres días en el refri y lo demás congelado',
    text: 'Lo cocido aguanta de 3 a 4 días en el refri; usamos 3 para ir a la segura. Congelado conserva su sabor meses, y ya descongelado aguanta lo mismo que recién hecho.',
    evidence: ['fsis', 'unl-leftovers'],
  },
  {
    title: 'El arroz se congela antes',
    text: 'Puede guardar esporas que aguantan el hervor. Unas guías dan 3 o 4 días en el refri y otra, 24 horas. Usamos la más estricta: al refri solo lo de ese día, y lo demás congelado.',
    evidence: ['fss-rice', 'unl'],
  },
  {
    title: 'La papa, a media semana',
    text: 'Cocida y congelada queda aguada. Por eso la de los últimos días se cuece después.',
    evidence: ['nchfp'],
  },
  {
    title: 'El frijol se remoja y hierve',
    text: 'Crudo trae una toxina que se quita con 5 horas de remojo y al menos 30 minutos de hervor en agua limpia. La olla de cocción lenta no basta.',
    evidence: ['fda'],
  },
  {
    title: 'La carne, por temperatura',
    text: 'Al centro: 63\u00a0°C la res y el pescado, 68\u00a0°C el cerdo y la carne molida, 74\u00a0°C las aves y todo lo que recalientes. El color engaña: un termómetro de cocina es lo seguro.',
    evidence: ['nom-251'],
  },
  {
    title: '¿Sirve planear?',
    text: 'Quien planea sus comidas come más variado y tiene menos obesidad, pero eso no prueba que planear sea la causa. No encontramos estudios sobre cocinar una vez por semana.',
    evidence: ['ducrot-2017'],
  },
  {
    title: 'Los tiempos son aproximados',
    text: 'Contamos con cuatro hornillas y una sola persona. Tu lumbre y tus ollas mandan.',
    evidence: [],
  },
];
