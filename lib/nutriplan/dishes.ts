/**
 * Platillos: qué alimentos combinan en cada comida. Cada lugar trae varias
 * opciones de lib/nutriplan/pool.ts, así un platillo sirve para distintas
 * dietas y «No lo tengo» siempre ofrece algo que combina.
 */
import type { EatingMethod, FoodRole } from './types';

export type MealKind = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export interface DishSlot {
  role: FoodRole;
  foods: string[];
  /** Se omite si nada de la lista se puede comer o si no cabe. */
  optional?: true;
}

export interface Dish {
  /** Empieza por su familia («tacos», «avena»): en un día no se repite familia. */
  id: string;
  /** Con {protein}, {carb}, {vegetable}, {fruit} y {fat}: el primero de cada tipo. */
  title: string;
  at: MealKind[];
  /** none: sin cocinar; quick: unos 15 minutos; cook: guisar o preparar antes. */
  prep: 'none' | 'quick' | 'cook';
  /** Formas de comer a las que mejor les queda. La cetogénica usa solo los suyos. */
  suits: EatingMethod[];
  slots: DishSlot[];
}

const need = (role: FoodRole, ...foods: string[]): DishSlot => ({ role, foods });
const maybe = (role: FoodRole, ...foods: string[]): DishSlot => ({ role, foods, optional: true });

const ROASTED = [
  'pollo-pechuga-sin-piel-asada',
  'pollo-muslo-sin-piel-asado',
  'res-pulpa-bola-asada',
  'cerdo-filete-horneado',
  'pavo-pechuga-asada',
  'cerdo-chuleta-asada',
  'res-sirloin-magro-asado',
  'tilapia-cocida',
];
const FISH = ['tilapia-cocida', 'salmon-silvestre-cocido', 'huachinango-cocido'];
const GREENS = ['espinaca-cruda', 'lechuga-romana'];
const COOKED_VEG = [
  'calabacita-cocida',
  'brocoli-cocido',
  'ejote-cocido',
  'zanahoria',
  'chayote-cocido',
  'espinaca-cocida',
];
const MEXICAN_VEG = [
  'nopal-cocido',
  'calabacita-cocida',
  'quelite-cenizo-cocido',
  'chayote-cocido',
  'ejote-cocido',
];
const SALSA = ['salsa-verde', 'salsa-roja', 'limon'];
const FRUIT = [
  'platano',
  'papaya',
  'manzana',
  'fresa',
  'mango',
  'guayaba',
  'pina',
  'melon',
  'naranja',
  'mandarina',
  'pera',
  'durazno',
  'uva',
  'kiwi',
  'tuna',
  'sandia',
];
/** Segunda grasa de los platillos cetogénicos: sin ella no alcanzan las calorías altas. */
const MORE_FAT = ['aceite-oliva', 'aguacate-hass', 'aceite-canola', 'nuez-castilla', 'pepita-calabaza'];
const NUTS = [
  'cacahuate-tostado-sin-sal',
  'almendra-tostada',
  'nuez-castilla',
  'pepita-calabaza',
  'pistache',
  'chia',
];

export const DISHES: readonly Dish[] = [
  // ------------------------------------------------------------- Desayunos
  {
    id: 'huevos-frijoles',
    title: 'Huevos con frijoles y tortillas',
    at: ['breakfast', 'dinner'],
    prep: 'quick',
    suits: ['mexican', 'dash'],
    slots: [
      need('protein', 'huevo-entero-crudo'),
      need('protein', 'clara-huevo-cruda'),
      need('carb', 'tortilla-maiz-comercial'),
      need('carb', 'frijol-negro-cocido'),
      need('vegetable', 'jitomate', 'nopal-cocido', 'espinaca-cocida', 'champinon', 'calabacita-cocida'),
      need('fat', 'aceite-canola', 'aguacate-hass', 'aceite-oliva'),
      maybe('extra', ...SALSA),
    ],
  },
  {
    id: 'omelette',
    title: 'Omelette de {vegetable} con {carb}',
    at: ['breakfast', 'dinner'],
    prep: 'quick',
    suits: ['mediterranean', 'flexible'],
    slots: [
      need('protein', 'huevo-entero-crudo'),
      need('protein', 'clara-huevo-cruda', 'jamon-pavo'),
      need('vegetable', 'espinaca-cocida', 'champinon', 'pimiento-rojo', 'calabacita-cocida', 'jitomate'),
      need('carb', 'pan-integral', 'tortilla-maiz-comercial', 'papa-cocida-con-cascara'),
      need('fat', 'aceite-oliva', 'aceite-canola', 'aguacate-hass'),
      maybe('fruit', 'papaya', 'melon', 'naranja', 'fresa', 'pina'),
    ],
  },
  {
    id: 'avena-yogur',
    title: 'Avena con yogur y {fruit}',
    at: ['breakfast'],
    prep: 'none',
    suits: ['high-carb', 'dash', 'flexible', 'structured'],
    slots: [
      need('protein', 'yogur-griego-descremado', 'yogur-griego-bajo-grasa', 'yogur-natural-bajo-grasa'),
      maybe('protein', 'proteina-suero', 'queso-cottage-2'),
      need('carb', 'avena-hojuelas'),
      need('fruit', 'platano', 'fresa', 'manzana', 'papaya', 'mango', 'pera'),
      need('fat', ...NUTS, 'crema-cacahuate'),
    ],
  },
  {
    id: 'avena-soya',
    title: 'Avena con leche de soya y {fruit}',
    at: ['breakfast', 'snack'],
    prep: 'none',
    suits: ['high-carb', 'flexible'],
    slots: [
      need('protein', 'proteina-soya'),
      need('extra', 'leche-soya'),
      need('carb', 'avena-hojuelas'),
      need('fruit', 'platano', 'fresa', 'manzana', 'papaya', 'mango', 'pera'),
      need('fat', ...NUTS, 'crema-cacahuate'),
    ],
  },
  {
    id: 'licuado-avena',
    title: 'Licuado de {fruit} con avena',
    at: ['breakfast', 'snack'],
    prep: 'none',
    suits: ['high-carb', 'flexible', 'structured'],
    slots: [
      need('protein', 'proteina-suero', 'yogur-griego-descremado', 'yogur-griego-bajo-grasa'),
      need('protein', 'leche-descremada'),
      need('carb', 'avena-hojuelas'),
      need('fruit', 'platano', 'fresa', 'mango', 'papaya'),
      need('fat', 'crema-cacahuate', 'almendra-tostada', 'chia', 'nuez-castilla'),
    ],
  },
  {
    id: 'quesadillas',
    title: 'Quesadillas con {protein}',
    at: ['breakfast', 'dinner'],
    prep: 'quick',
    suits: ['mexican', 'flexible'],
    slots: [
      need('protein', 'pollo-pechuga-sin-piel-cocida', 'jamon-pavo', 'pavo-pechuga-asada', 'huevo-entero-crudo'),
      need('fat', 'queso-oaxaca', 'queso-mozzarella-light', 'queso-fresco'),
      need('carb', 'tortilla-maiz-comercial', 'tortilla-harina-integral'),
      need('vegetable', 'champinon', 'espinaca-cocida', 'nopal-cocido', 'jitomate', 'calabacita-cocida'),
      maybe('fat', 'aguacate-hass'),
      maybe('extra', ...SALSA),
    ],
  },
  {
    id: 'molletes',
    title: 'Molletes con frijoles y queso',
    at: ['breakfast', 'dinner'],
    prep: 'quick',
    suits: ['mexican'],
    slots: [
      need('protein', 'jamon-pavo', 'pollo-pechuga-sin-piel-cocida', 'huevo-entero-crudo'),
      need('fat', 'queso-fresco', 'queso-oaxaca', 'queso-mozzarella-light'),
      need('carb', 'bolillo-frances', 'pan-integral'),
      need('carb', 'frijol-negro-cocido'),
      need('vegetable', 'jitomate', 'nopal-cocido'),
      maybe('extra', ...SALSA),
    ],
  },
  {
    id: 'yogur-granola',
    title: '{protein} con {fruit} y {carb}',
    at: ['breakfast', 'snack'],
    prep: 'none',
    suits: ['mediterranean', 'dash', 'flexible', 'high-carb'],
    slots: [
      need('protein', 'yogur-griego-descremado', 'yogur-griego-bajo-grasa', 'queso-cottage-2'),
      need('carb', 'granola-casera', 'avena-hojuelas'),
      need('fruit', 'fresa', 'papaya', 'platano', 'mango', 'manzana', 'kiwi', 'durazno', 'uva'),
      maybe('fat', ...NUTS),
    ],
  },
  {
    id: 'tofu-mexicana',
    title: '{protein} a la mexicana con tortillas',
    at: ['breakfast', 'dinner'],
    prep: 'quick',
    suits: ['mexican', 'dash'],
    slots: [
      need('protein', 'tofu-firme', 'tempeh'),
      need('carb', 'tortilla-maiz-comercial'),
      need('carb', 'frijol-negro-cocido'),
      need('vegetable', 'jitomate', 'nopal-cocido', 'espinaca-cocida', 'champinon', 'quelite-cenizo-cocido'),
      need('fat', 'aceite-canola', 'aguacate-hass', 'aceite-oliva'),
      maybe('extra', ...SALSA),
    ],
  },
  {
    id: 'pan-cottage',
    title: 'Pan con {protein} y {fruit}',
    at: ['breakfast', 'snack'],
    prep: 'none',
    suits: ['mediterranean', 'dash'],
    slots: [
      need('protein', 'queso-cottage-2', 'queso-ricotta', 'yogur-griego-descremado'),
      need('carb', 'pan-integral', 'pan-arabe-integral'),
      need('fruit', 'fresa', 'durazno', 'papaya', 'pina', 'pera', 'manzana', 'melon'),
      need('fat', ...NUTS),
    ],
  },
  {
    id: 'huevos-verdura',
    title: 'Huevos con {vegetable}',
    at: ['breakfast', 'dinner'],
    prep: 'quick',
    suits: ['keto', 'low-carb'],
    slots: [
      need('protein', 'huevo-entero-crudo'),
      need('protein', 'clara-huevo-cruda', 'jamon-pavo', 'pollo-pechuga-sin-piel-cocida'),
      need('vegetable', 'espinaca-cocida', 'nopal-cocido', 'champinon', 'calabacita-cocida', 'pimiento-rojo'),
      need('fat', 'aguacate-hass', 'aceite-oliva', 'aceite-canola'),
      maybe('fat', 'queso-oaxaca', 'queso-fresco', 'queso-mozzarella-light'),
      maybe('extra', ...SALSA),
      maybe('fat', ...MORE_FAT),
    ],
  },

  {
    id: 'yogur-nueces',
    title: '{protein} con {fat}',
    at: ['breakfast', 'snack'],
    prep: 'none',
    suits: ['keto', 'low-carb'],
    slots: [
      need('protein', 'yogur-griego-bajo-grasa', 'yogur-griego-descremado', 'queso-cottage-2'),
      need('fat', ...NUTS),
      maybe('fruit', 'fresa'),
      maybe('fat', ...MORE_FAT),
    ],
  },
  {
    id: 'avena-nueces',
    title: 'Avena con {fruit} y {fat}',
    at: ['breakfast'],
    prep: 'none',
    suits: ['high-carb', 'dash', 'mediterranean'],
    slots: [
      maybe('protein', 'leche-descremada', 'proteina-suero', 'proteina-soya'),
      need('carb', 'avena-hojuelas'),
      need('fruit', 'platano', 'manzana', 'fresa', 'pera', 'mango', 'papaya'),
      need('fat', ...NUTS, 'crema-cacahuate'),
    ],
  },
  {
    id: 'frijoles-tortilla',
    title: 'Frijoles con {vegetable} y tortillas',
    at: ['breakfast', 'lunch', 'dinner'],
    prep: 'quick',
    suits: ['mexican', 'dash'],
    slots: [
      need('protein', 'frijol-negro-cocido'),
      need('carb', 'tortilla-maiz-comercial'),
      need('vegetable', 'nopal-cocido', 'quelite-cenizo-cocido', 'calabacita-cocida', 'jitomate', 'champinon'),
      need('fat', 'aguacate-hass', 'aceite-canola', 'pepita-calabaza'),
      maybe('protein', 'queso-fresco', 'huevo-entero-crudo'),
      maybe('extra', ...SALSA),
    ],
  },

  // ------------------------------------------------------ Comidas y cenas
  {
    id: 'plato-completo',
    title: '{protein} con {carb} y {vegetable}',
    at: ['lunch', 'dinner'],
    prep: 'cook',
    suits: ['flexible', 'high-carb', 'dash', 'structured'],
    slots: [
      need('protein', ...ROASTED),
      need('carb', 'arroz-blanco-cocido', 'papa-cocida-con-cascara', 'arroz-integral-cocido', 'camote-cocido', 'elote-cocido', 'quinoa-cocida', 'pasta-cocida'),
      need('vegetable', ...COOKED_VEG),
      need('fat', 'aceite-oliva', 'aceite-canola', 'aguacate-hass'),
    ],
  },
  {
    id: 'guisado',
    title: '{protein} con {vegetable}, frijoles y tortillas',
    at: ['lunch', 'dinner'],
    prep: 'cook',
    suits: ['mexican', 'dash', 'structured'],
    slots: [
      need('protein', 'res-pulpa-bola-asada', 'pollo-muslo-sin-piel-asado', 'res-chambarete-cocido', 'pollo-pechuga-sin-piel-cocida', 'cerdo-filete-horneado', 'tilapia-cocida', 'huachinango-cocido'),
      need('vegetable', ...MEXICAN_VEG),
      need('carb', 'tortilla-maiz-comercial'),
      need('carb', 'frijol-negro-cocido'),
      need('fat', 'aceite-canola', 'aguacate-hass', 'aceite-oliva'),
      maybe('extra', ...SALSA),
    ],
  },
  {
    id: 'picadillo',
    title: 'Picadillo de {protein} con {carb}',
    at: ['lunch', 'dinner'],
    prep: 'cook',
    suits: ['mexican', 'flexible'],
    slots: [
      need('protein', 'res-molida-90-cocida', 'pavo-molido-cocido', 'pollo-molido-cocido', 'soya-texturizada-seca'),
      need('carb', 'arroz-blanco-cocido', 'papa-cocida-con-cascara', 'tortilla-maiz-comercial', 'arroz-integral-cocido'),
      need('vegetable', 'zanahoria', 'calabacita-cocida', 'ejote-cocido', 'jitomate'),
      need('fat', 'aceite-canola', 'aguacate-hass', 'aceite-oliva'),
    ],
  },
  {
    id: 'tacos',
    title: 'Tacos de {protein}',
    at: ['lunch', 'dinner'],
    prep: 'quick',
    suits: ['mexican', 'flexible'],
    slots: [
      need('protein', 'res-pulpa-bola-asada', 'pollo-pechuga-sin-piel-asada', 'res-arrachera-inside-asada', 'tilapia-cocida', 'camaron-cocido', 'pollo-muslo-sin-piel-asado', 'cerdo-filete-horneado'),
      need('carb', 'tortilla-maiz-comercial'),
      maybe('carb', 'frijol-negro-cocido'),
      need('vegetable', 'nopal-cocido', 'lechuga-romana', 'pepino', 'jitomate'),
      need('fat', 'aguacate-hass', 'aceite-canola'),
      maybe('extra', ...SALSA),
    ],
  },
  {
    id: 'pozole',
    title: 'Pozole de {protein}',
    at: ['lunch', 'dinner'],
    prep: 'cook',
    suits: ['mexican', 'high-carb'],
    slots: [
      need('protein', 'pollo-pechuga-sin-piel-cocida', 'cerdo-filete-horneado', 'pollo-muslo-sin-piel-asado', 'camaron-cocido'),
      need('carb', 'maiz-pozolero-lata'),
      maybe('carb', 'tostada-maiz'),
      need('vegetable', 'lechuga-romana', 'calabacita-cocida'),
      need('fat', 'aguacate-hass', 'aceite-canola'),
      maybe('extra', 'limon'),
    ],
  },
  {
    id: 'pescado-ensalada',
    title: '{protein} con {carb} y ensalada',
    at: ['lunch', 'dinner'],
    prep: 'quick',
    suits: ['mediterranean', 'dash', 'high-carb'],
    slots: [
      need('protein', ...FISH, 'atun-agua-lata'),
      need('carb', 'papa-cocida-con-cascara', 'garbanzo-cocido', 'arroz-integral-cocido', 'pan-arabe-integral', 'quinoa-cocida'),
      need('vegetable', ...GREENS, 'esparrago', 'brocoli-cocido'),
      need('vegetable', 'jitomate', 'pepino'),
      need('fat', 'aceite-oliva', 'aguacate-hass'),
    ],
  },
  {
    id: 'pasta',
    title: '{carb} con {protein} y {vegetable}',
    at: ['lunch', 'dinner'],
    prep: 'cook',
    suits: ['high-carb', 'mediterranean'],
    slots: [
      need('protein', 'pollo-pechuga-sin-piel-asada', 'res-molida-90-cocida', 'atun-agua-lata', 'pavo-molido-cocido', 'camaron-cocido', 'soya-texturizada-seca'),
      need('carb', 'pasta-integral-cocida', 'pasta-cocida'),
      need('vegetable', 'espinaca-cocida', 'calabacita-cocida', 'champinon', 'brocoli-cocido', 'jitomate'),
      need('fat', 'aceite-oliva', 'aceite-canola'),
    ],
  },
  {
    id: 'lentejas',
    title: 'Lentejas con {carb} y {vegetable}',
    at: ['lunch', 'dinner'],
    prep: 'cook',
    suits: ['mexican', 'mediterranean', 'dash'],
    slots: [
      need('protein', 'lenteja-cocida'),
      maybe('protein', 'soya-texturizada-seca', 'tofu-firme', 'tempeh', 'huevo-entero-crudo', 'pollo-pechuga-sin-piel-cocida', 'cerdo-filete-horneado'),
      need('carb', 'arroz-blanco-cocido', 'arroz-integral-cocido', 'tortilla-maiz-comercial', 'papa-cocida-con-cascara'),
      need('vegetable', 'zanahoria', 'espinaca-cocida', 'calabacita-cocida', 'jitomate'),
      need('fat', 'aceite-oliva', 'aguacate-hass', 'aceite-canola'),
    ],
  },
  {
    id: 'tazon-garbanzo',
    title: 'Tazón de garbanzos con {protein}',
    at: ['lunch', 'dinner'],
    prep: 'none',
    suits: ['mediterranean', 'dash'],
    slots: [
      need('protein', 'atun-agua-lata', 'pollo-pechuga-sin-piel-cocida', 'tofu-firme', 'huevo-entero-crudo', 'edamame-cocido', 'tempeh'),
      need('carb', 'garbanzo-cocido'),
      maybe('carb', 'quinoa-cocida', 'arroz-integral-cocido', 'pan-arabe-integral'),
      need('vegetable', 'pepino', 'jitomate', ...GREENS, 'pimiento-rojo'),
      need('fat', 'aceite-oliva', 'hummus', 'aguacate-hass', 'aceituna-negra'),
    ],
  },
  {
    id: 'garbanzos-verdura',
    title: 'Garbanzos con {vegetable} y {carb}',
    at: ['lunch', 'dinner'],
    prep: 'quick',
    suits: ['mediterranean', 'dash'],
    slots: [
      need('protein', 'garbanzo-cocido'),
      need('carb', 'arroz-integral-cocido', 'quinoa-cocida', 'papa-cocida-con-cascara', 'pan-arabe-integral', 'tortilla-maiz-comercial'),
      need('vegetable', 'espinaca-cocida', 'calabacita-cocida', 'jitomate', 'zanahoria', 'pimiento-rojo'),
      need('fat', 'aceite-oliva', 'aguacate-hass', 'aceite-canola'),
    ],
  },
  {
    id: 'ensalada',
    title: 'Ensalada de {protein}',
    at: ['lunch', 'dinner'],
    prep: 'none',
    suits: ['low-carb', 'keto', 'mediterranean'],
    slots: [
      need('protein', 'pollo-pechuga-sin-piel-asada', 'atun-agua-lata', 'salmon-silvestre-cocido', 'pavo-pechuga-asada', 'camaron-cocido', 'res-sirloin-magro-asado', 'huevo-entero-crudo', 'tofu-firme'),
      need('vegetable', ...GREENS),
      need('vegetable', 'pepino', 'jitomate', 'pimiento-rojo'),
      need('fat', 'aguacate-hass', 'aceite-oliva'),
      maybe('fat', 'nuez-castilla', 'almendra-tostada', 'pepita-calabaza', 'queso-fresco', 'aceituna-negra'),
      maybe('fat', ...MORE_FAT),
    ],
  },
  {
    id: 'carne-verduras',
    title: '{protein} con {vegetable}',
    at: ['lunch', 'dinner', 'breakfast'],
    prep: 'quick',
    suits: ['keto', 'low-carb'],
    slots: [
      need('protein', 'pollo-muslo-sin-piel-asado', 'res-arrachera-inside-asada', 'salmon-silvestre-cocido', 'res-molida-90-cocida', 'cerdo-chuleta-asada', 'tilapia-cocida', 'pollo-pechuga-sin-piel-asada', 'tofu-firme'),
      need('vegetable', 'nopal-cocido', 'calabacita-cocida', 'brocoli-cocido', 'coliflor', 'espinaca-cocida', 'esparrago'),
      need('fat', 'aguacate-hass', 'aceite-oliva', 'aceite-canola'),
      maybe('fat', 'queso-oaxaca', 'queso-fresco', 'nuez-castilla', 'pepita-calabaza'),
      maybe('extra', ...SALSA),
      maybe('fat', ...MORE_FAT),
    ],
  },
  {
    id: 'tofu-plato',
    title: '{protein} con {carb} y {vegetable}',
    at: ['lunch', 'dinner'],
    prep: 'quick',
    suits: ['flexible', 'high-carb', 'dash', 'structured'],
    slots: [
      need('protein', 'tofu-firme', 'tempeh', 'edamame-cocido'),
      need('carb', 'arroz-blanco-cocido', 'arroz-integral-cocido', 'quinoa-cocida', 'papa-cocida-con-cascara', 'camote-cocido'),
      need('vegetable', 'brocoli-cocido', 'ejote-cocido', 'zanahoria', 'champinon', 'calabacita-cocida'),
      need('fat', 'aceite-canola', 'ajonjoli', 'cacahuate-tostado-sin-sal', 'aceite-oliva'),
    ],
  },
  {
    id: 'tinga-soya',
    title: 'Tinga de soya con {carb}',
    at: ['lunch', 'dinner'],
    prep: 'cook',
    suits: ['mexican'],
    slots: [
      need('protein', 'soya-texturizada-seca'),
      need('carb', 'tostada-maiz', 'tortilla-maiz-comercial'),
      need('carb', 'frijol-negro-cocido'),
      need('vegetable', 'jitomate', 'lechuga-romana', 'nopal-cocido'),
      need('fat', 'aguacate-hass', 'aceite-canola'),
      maybe('extra', ...SALSA),
    ],
  },
  {
    id: 'tostadas',
    title: 'Tostadas de {protein}',
    at: ['dinner', 'lunch', 'snack'],
    prep: 'none',
    suits: ['mexican', 'flexible'],
    slots: [
      need('protein', 'atun-agua-lata', 'pollo-pechuga-sin-piel-cocida', 'camaron-cocido', 'sardina-tomate', 'huevo-entero-crudo'),
      need('carb', 'tostada-maiz'),
      need('vegetable', 'jitomate', 'lechuga-romana', 'pepino'),
      need('fat', 'aguacate-hass', 'mayonesa', 'aceite-oliva'),
      maybe('extra', 'limon', 'salsa-verde', 'salsa-roja'),
    ],
  },
  {
    id: 'sandwich',
    title: 'Sándwich de {protein}',
    at: ['breakfast', 'dinner', 'snack'],
    prep: 'none',
    suits: ['flexible', 'mediterranean', 'structured'],
    slots: [
      need('protein', 'pavo-pechuga-asada', 'pollo-pechuga-sin-piel-cocida', 'atun-agua-lata', 'jamon-pavo', 'huevo-entero-crudo', 'tofu-firme', 'tempeh'),
      need('carb', 'pan-integral', 'pan-arabe-integral'),
      need('vegetable', 'jitomate', ...GREENS, 'pepino'),
      need('fat', 'aguacate-hass', 'mayonesa', 'aceite-oliva', 'hummus'),
    ],
  },
  {
    id: 'burrito',
    title: 'Burrito de {protein}',
    at: ['lunch', 'dinner'],
    prep: 'none',
    suits: ['flexible', 'mexican', 'structured', 'high-carb'],
    slots: [
      need('protein', 'pollo-pechuga-sin-piel-cocida', 'res-molida-90-cocida', 'pavo-pechuga-asada', 'atun-agua-lata', 'huevo-entero-crudo', 'tofu-firme', 'soya-texturizada-seca'),
      need('carb', 'tortilla-harina-integral'),
      need('carb', 'frijol-negro-cocido', 'arroz-blanco-cocido'),
      need('vegetable', 'lechuga-romana', 'espinaca-cruda', 'jitomate', 'pimiento-rojo'),
      need('fat', 'aguacate-hass', 'aceite-canola'),
      maybe('extra', ...SALSA),
    ],
  },
  {
    id: 'tacos-frijoles',
    title: 'Tacos de {protein} con frijoles',
    at: ['lunch', 'dinner'],
    prep: 'none',
    suits: ['flexible', 'mexican', 'structured', 'high-carb'],
    slots: [
      need('protein', 'pollo-pechuga-sin-piel-cocida', 'res-molida-90-cocida', 'pavo-pechuga-asada', 'atun-agua-lata', 'huevo-entero-crudo', 'tofu-firme', 'soya-texturizada-seca'),
      need('carb', 'tortilla-maiz-comercial'),
      need('carb', 'frijol-negro-cocido'),
      need('vegetable', 'lechuga-romana', 'jitomate', 'nopal-cocido', 'pimiento-rojo'),
      need('fat', 'aguacate-hass', 'aceite-canola'),
      maybe('extra', ...SALSA),
    ],
  },
  {
    id: 'chilaquiles',
    title: 'Chilaquiles con {protein}',
    at: ['breakfast', 'dinner'],
    prep: 'quick',
    suits: ['mexican'],
    slots: [
      need('protein', 'pollo-pechuga-sin-piel-cocida', 'huevo-entero-crudo'),
      need('carb', 'tostada-maiz'),
      need('extra', 'salsa-verde', 'salsa-roja'),
      maybe('protein', 'queso-fresco', 'queso-mozzarella-light'),
      maybe('carb', 'frijol-negro-cocido'),
      maybe('fat', 'aguacate-hass', 'aceite-canola'),
      maybe('fruit', 'papaya', 'melon', 'pina', 'naranja'),
    ],
  },
  {
    id: 'papa-rellena',
    title: '{carb} con {protein} y {vegetable}',
    at: ['dinner', 'lunch'],
    prep: 'quick',
    suits: ['flexible', 'dash', 'high-carb'],
    slots: [
      need('protein', 'queso-cottage-2', 'atun-agua-lata', 'pavo-molido-cocido', 'pollo-pechuga-sin-piel-cocida', 'tofu-firme', 'soya-texturizada-seca'),
      need('carb', 'papa-cocida-con-cascara', 'camote-cocido'),
      need('vegetable', 'brocoli-cocido', 'espinaca-cocida', 'champinon', 'ejote-cocido'),
      need('fat', 'aceite-oliva', 'aguacate-hass', 'aceite-canola'),
    ],
  },

  // ------------------------------------------------------------ Colaciones
  {
    id: 'yogur-fruta',
    title: 'Yogur griego con {fruit}',
    at: ['snack'],
    prep: 'none',
    suits: ['flexible', 'dash', 'mediterranean', 'structured'],
    slots: [
      need('protein', 'yogur-griego-descremado', 'yogur-griego-bajo-grasa'),
      need('fruit', ...FRUIT),
      maybe('fat', ...NUTS),
    ],
  },
  {
    id: 'cottage-fruta',
    title: '{protein} con {fruit}',
    at: ['snack'],
    prep: 'none',
    suits: ['flexible', 'dash', 'low-carb'],
    slots: [
      need('protein', 'queso-cottage-2', 'queso-ricotta'),
      need('fruit', 'pina', 'papaya', 'melon', 'durazno', 'manzana', 'fresa', 'kiwi', 'pera'),
      maybe('fat', ...NUTS),
    ],
  },
  {
    id: 'licuado-proteina',
    title: 'Licuado de proteína con {fruit}',
    at: ['snack'],
    prep: 'none',
    suits: ['flexible', 'high-carb', 'structured'],
    slots: [
      need('protein', 'proteina-suero', 'proteina-soya'),
      need('extra', 'leche-descremada', 'leche-soya'),
      need('fruit', 'platano', 'fresa', 'mango', 'papaya'),
      maybe('carb', 'avena-hojuelas'),
      maybe('fat', 'crema-cacahuate', 'chia', 'almendra-tostada'),
    ],
  },
  {
    id: 'edamame-fruta',
    title: 'Edamame y {fruit}',
    at: ['snack'],
    prep: 'quick',
    suits: ['flexible', 'mediterranean', 'dash'],
    slots: [
      need('protein', 'edamame-cocido'),
      need('fruit', ...FRUIT),
      maybe('fat', 'cacahuate-tostado-sin-sal', 'pepita-calabaza', 'almendra-tostada'),
    ],
  },
  {
    id: 'fruta-nueces',
    title: '{fruit} con {fat}',
    at: ['snack'],
    prep: 'none',
    suits: ['mediterranean', 'dash', 'flexible'],
    slots: [
      need('fruit', ...FRUIT),
      need('fat', 'crema-cacahuate', ...NUTS),
      maybe('protein', 'leche-descremada', 'yogur-griego-descremado', 'leche-soya'),
    ],
  },
  {
    id: 'hummus-verdura',
    title: 'Hummus con {vegetable} y {carb}',
    at: ['snack'],
    prep: 'none',
    suits: ['mediterranean', 'dash'],
    slots: [
      maybe('protein', 'huevo-entero-crudo', 'edamame-cocido', 'garbanzo-cocido'),
      need('fat', 'hummus'),
      need('vegetable', 'zanahoria', 'pepino', 'jicama', 'pimiento-rojo'),
      need('carb', 'pan-arabe-integral', 'pan-integral', 'tostada-maiz'),
    ],
  },
  {
    id: 'atun-pepino',
    title: '{protein} con {vegetable}',
    at: ['snack'],
    prep: 'none',
    suits: ['keto', 'low-carb'],
    slots: [
      need('protein', 'atun-agua-lata', 'pavo-pechuga-asada', 'pollo-pechuga-sin-piel-cocida', 'huevo-entero-crudo', 'edamame-cocido'),
      need('vegetable', 'pepino', 'jicama', 'jitomate', 'pimiento-rojo'),
      need('fat', 'aguacate-hass', 'mayonesa', 'aceituna-negra', 'aceite-oliva'),
      maybe('fat', ...MORE_FAT),
    ],
  },
  {
    id: 'queso-nueces',
    title: '{protein} con {fat}',
    at: ['snack'],
    prep: 'none',
    suits: ['keto', 'low-carb'],
    slots: [
      need('protein', 'jamon-pavo', 'huevo-entero-crudo', 'pavo-pechuga-asada', 'tofu-firme'),
      maybe('fat', 'queso-mozzarella-light', 'queso-fresco', 'queso-oaxaca'),
      need('fat', 'nuez-castilla', 'almendra-tostada', 'pepita-calabaza', 'cacahuate-tostado-sin-sal'),
      maybe('vegetable', 'pepino', 'jicama', 'pimiento-rojo'),
      maybe('fat', ...MORE_FAT),
    ],
  },
];
