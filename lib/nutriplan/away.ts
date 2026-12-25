/**
 * A qué se parece lo que se comió fuera, para quien no lo quiere escribir. Son
 * alimentos de la biblioteca con sus porciones: las calorías salen de ahí.
 * Al agregar uno, corre scripts/build-menu-values.mjs.
 */
import type { Diet, SlotId } from './types';

/** Poco, normal o mucho. */
export type AwaySize = 0 | 1 | 2;

type Amounts = readonly [number, number, number];

interface AwayItem {
  slug: string;
  /** Lo que pesa una unidad. */
  grams: number;
  one: string;
  many: string;
  /** Cuántas en poco, normal y mucho. */
  amounts: Amounts;
}

export interface AwayOption {
  id: string;
  title: string;
  when: readonly ('breakfast' | 'main' | 'snack')[];
  /** La dieta más estricta en la que cabe. */
  diet: Diet;
  items: readonly AwayItem[];
}

const food = (slug: string, grams: number, one: string, many: string) =>
  (...amounts: Amounts): AwayItem => ({ slug, grams, one, many, amounts });

const soda = food('refresco-cola', 370, 'refresco', 'refrescos');
const water = food('agua-fresca', 248, 'vaso de agua fresca', 'vasos de agua fresca');
const coffee = food('cafe-leche', 248, 'café con leche', 'cafés con leche');
const tortilla = food('tortilla-maiz-comercial', 24, 'tortilla', 'tortillas');
const rice = food('arroz-rojo', 116, 'taza de arroz', 'tazas de arroz');
const beans = food('frijol-refrito-restaurante', 148, 'taza de frijoles', 'tazas de frijoles');
const guacamole = food('guacamole', 15, 'cucharada de guacamole', 'cucharadas de guacamole');

const ALWAYS = ['breakfast', 'main', 'snack'] as const;

export const AWAY: readonly AwayOption[] = [
  {
    id: 'chilaquiles',
    title: 'Chilaquiles y café con leche',
    when: ['breakfast'],
    diet: 'vegetarian',
    items: [food('chilaquiles', 255, 'plato de chilaquiles', 'platos de chilaquiles')(0.5, 1, 1.5), coffee(1, 1, 1)],
  },
  {
    id: 'huevos',
    title: 'Huevos con frijoles y tortillas',
    when: ['breakfast'],
    diet: 'vegetarian',
    items: [food('huevo-mexicana', 75, 'huevo', 'huevos')(1, 2, 3), beans(0.5, 0.5, 1), tortilla(2, 3, 5), coffee(1, 1, 1)],
  },
  {
    id: 'tamal',
    title: 'Tamal y atole',
    when: ['breakfast'],
    diet: 'omnivore',
    items: [food('tamal-pollo', 140, 'tamal', 'tamales')(1, 1, 2), food('atole', 248, 'vaso de atole', 'vasos de atole')(0, 1, 1)],
  },
  {
    id: 'pan',
    title: 'Pan dulce y café con leche',
    when: ['breakfast', 'snack'],
    diet: 'vegetarian',
    items: [food('pan-dulce', 70, 'pan dulce', 'panes dulces')(0.5, 1, 2), coffee(1, 1, 1)],
  },
  {
    id: 'hot-cakes',
    title: 'Hot cakes con miel',
    when: ['breakfast'],
    diet: 'vegetarian',
    items: [
      food('hot-cake', 38, 'hot cake', 'hot cakes')(2, 3, 5),
      food('jarabe-maple', 20, 'cucharada de miel', 'cucharadas de miel')(1, 2, 3),
      coffee(1, 1, 1),
    ],
  },
  {
    id: 'avena',
    title: 'Avena con plátano',
    when: ['breakfast'],
    diet: 'vegan',
    items: [food('avena-cocida', 234, 'taza de avena', 'tazas de avena')(1, 1.5, 2), food('platano', 118, 'plátano', 'plátanos')(0.5, 1, 1)],
  },
  {
    id: 'papas',
    title: 'Papas de bolsa y refresco',
    when: ['snack'],
    diet: 'vegan',
    items: [food('papas-bolsa', 57, 'bolsa de papas', 'bolsas de papas')(0.5, 1, 1.5), soda(1, 1, 1)],
  },
  {
    id: 'elote',
    title: 'Elote en vaso',
    when: ['snack'],
    diet: 'vegetarian',
    items: [
      food('elote-mantequilla', 170, 'vaso de elote', 'vasos de elote')(0.5, 1, 2),
      food('mayonesa', 13.8, 'cucharada de mayonesa', 'cucharadas de mayonesa')(0.5, 1, 2),
    ],
  },
  {
    id: 'pastel',
    title: 'Pastel',
    when: ['snack'],
    diet: 'vegetarian',
    items: [food('pastel-chocolate', 115, 'rebanada de pastel', 'rebanadas de pastel')(0.5, 1, 2)],
  },
  {
    id: 'helado',
    title: 'Helado',
    when: ['snack'],
    diet: 'vegetarian',
    items: [food('cono-helado', 125, 'cono de helado', 'conos de helado')(0.5, 1, 2)],
  },
  {
    id: 'frappe',
    title: 'Frappé',
    when: ['snack'],
    diet: 'vegetarian',
    items: [food('frappe', 372, 'vaso de frappé', 'vasos de frappé')(0.5, 1, 1.5)],
  },
  {
    id: 'fruta',
    title: 'Vaso de fruta',
    when: ['snack'],
    diet: 'vegan',
    items: [food('mango', 160, 'vaso de fruta', 'vasos de fruta')(0.5, 1, 2)],
  },
  {
    id: 'tacos',
    title: 'Tacos y refresco',
    when: ALWAYS,
    diet: 'omnivore',
    items: [food('taco-carne', 75, 'taco de carne', 'tacos de carne')(2, 4, 6), soda(1, 1, 1)],
  },
  {
    id: 'corrida',
    title: 'Comida corrida',
    when: ['main'],
    diet: 'omnivore',
    items: [
      food('sopa-fideo', 245, 'plato de sopa', 'platos de sopa')(1, 1, 1),
      rice(0.5, 0.5, 1),
      food('res-guisada', 255, 'taza de guisado', 'tazas de guisado')(0.5, 1, 1.5),
      tortilla(2, 3, 5),
      water(1, 1, 2),
    ],
  },
  {
    id: 'hamburguesa',
    title: 'Hamburguesa con papas y refresco',
    when: ['main'],
    diet: 'omnivore',
    items: [
      food('hamburguesa-queso', 165, 'hamburguesa', 'hamburguesas')(1, 1, 2),
      food('papas-fritas', 117, 'orden de papas', 'órdenes de papas')(0, 1, 1),
      soda(1, 1, 1),
    ],
  },
  {
    id: 'torta',
    title: 'Torta y refresco',
    when: ALWAYS,
    diet: 'omnivore',
    items: [food('torta-jamon', 240, 'torta', 'tortas')(0.5, 1, 1.5), soda(1, 1, 1)],
  },
  {
    id: 'pizza',
    title: 'Pizza y refresco',
    when: ['main'],
    diet: 'vegetarian',
    items: [food('pizza-queso-restaurante', 119, 'rebanada de pizza', 'rebanadas de pizza')(2, 3, 5), soda(1, 1, 1)],
  },
  {
    id: 'pollo',
    title: 'Pollo rostizado',
    when: ['main'],
    diet: 'omnivore',
    items: [food('pollo-rostizado-piel', 150, 'cuarto de pollo', 'cuartos de pollo')(1, 1, 2), rice(0, 0.5, 1), tortilla(2, 4, 6), soda(0, 1, 1)],
  },
  {
    id: 'asada',
    title: 'Carne asada',
    when: ['main'],
    diet: 'omnivore',
    items: [
      food('res-arrachera-inside-asada', 120, 'bistec', 'bisteces')(1, 2, 3),
      beans(0.5, 0.5, 1),
      guacamole(2, 2, 4),
      tortilla(2, 4, 6),
      soda(1, 1, 1),
    ],
  },
  {
    id: 'coctel',
    title: 'Coctel de camarón con tostadas',
    when: ['main'],
    diet: 'pescatarian',
    items: [
      food('coctel-camaron', 250, 'taza de coctel', 'tazas de coctel')(1, 1.5, 2),
      food('tostada-maiz', 12.3, 'tostada', 'tostadas')(2, 3, 5),
      soda(1, 1, 1),
    ],
  },
  {
    id: 'quesadillas',
    title: 'Quesadillas y agua fresca',
    when: ['main'],
    diet: 'vegetarian',
    items: [food('quesadilla-verdura', 70, 'quesadilla', 'quesadillas')(2, 3, 5), water(1, 1, 1)],
  },
  {
    id: 'tacos-frijol',
    title: 'Tacos de frijol y agua fresca',
    when: ALWAYS,
    diet: 'vegan',
    items: [food('taco-frijol', 75, 'taco de frijol', 'tacos de frijol')(2, 4, 6), guacamole(2, 2, 4), water(1, 1, 1)],
  },
  {
    id: 'ensalada',
    title: 'Ensalada con pollo',
    when: ['main'],
    diet: 'omnivore',
    items: [
      food('pollo-pechuga-sin-piel-asada', 120, 'pechuga de pollo', 'pechugas de pollo')(0.5, 1, 1.5),
      food('lechuga-romana', 35, 'taza de lechuga', 'tazas de lechuga')(2, 3, 4),
      food('aceite-oliva', 14, 'cucharada de aderezo', 'cucharadas de aderezo')(1, 1, 2),
    ],
  },
  {
    id: 'fiesta',
    title: 'Fiesta o bufet',
    when: ['main'],
    diet: 'omnivore',
    items: [
      food('carnitas', 135, 'taza de carne', 'tazas de carne')(0.5, 1, 1.5),
      rice(0.5, 1, 1),
      beans(0.5, 0.5, 1),
      tortilla(2, 4, 6),
      soda(1, 1, 2),
      food('tres-leches', 200, 'rebanada de pastel', 'rebanadas de pastel')(0.5, 1, 1),
    ],
  },
];

export const AWAY_SLUGS: ReadonlySet<string> = new Set(AWAY.flatMap((o) => o.items.map((i) => i.slug)));

const STRICT: Record<Diet, number> = { omnivore: 0, pescatarian: 1, vegetarian: 2, vegan: 3 };

/** Las opciones de esa comida que caben en su forma de comer. */
export function awayFor(slot: SlotId, diet: Diet): AwayOption[] {
  const kind = slot === 'desayuno' ? 'breakfast' : slot === 'comida' || slot === 'cena' ? 'main' : 'snack';
  return AWAY.filter((o) => o.when.includes(kind) && STRICT[o.diet] >= STRICT[diet]);
}

/** Lo que se manda al diario. */
export const awayItems = ({ items }: AwayOption, size: AwaySize): { slug: string; grams: number }[] =>
  items.flatMap(({ slug, grams, amounts }) =>
    amounts[size] > 0 ? [{ slug, grams: Math.round(grams * amounts[size] * 10) / 10 }] : [],
  );

/** «4 tacos de carne, 1 refresco». */
export const awayText = ({ items }: AwayOption, size: AwaySize): string =>
  items
    .filter(({ amounts }) => amounts[size] > 0)
    .map(({ one, many, amounts }) => {
      const n = amounts[size];
      const whole = Math.floor(n);
      return `${[whole || '', n > whole ? '1/2' : ''].filter(Boolean).join(' ')} ${n > 1 ? many : one}`;
    })
    .join(', ');
