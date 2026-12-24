/**
 * Alimentos con los que se arman los menús: medida casera, cuánto se sirve y
 * con qué dieta o alergia choca. Los nutrientes no van aquí: salen de la
 * biblioteca (data/foods-usda.json) por slug.
 */
import type { Allergen, Diet, PoolFood, PoolGroup } from './types';

/** Medida casera [una, varias, gramos] o 'g' para servir de 10 en 10 gramos. */
type Unit = 'g' | [string, string, number];
/** Paso, mínimo y máximo por comida, en medidas (con 'g', en decenas). */
type Range = [number, number, number];

const list: PoolFood[] = [];

function group(
  id: PoolGroup,
  rows: [
    slug: string,
    name: string,
    unit: Unit,
    range: Range,
    diet: Diet,
    cost: PoolFood['cost'],
    allergens?: Allergen[],
    salty?: boolean,
  ][],
): void {
  for (const [slug, name, unit, [step, min, max], diet, cost, allergens, salty] of rows) {
    list.push({
      slug,
      group: id,
      name,
      unit:
        unit === 'g'
          ? { one: 'g', many: 'g', grams: 10 }
          : { one: unit[0], many: unit[1], grams: unit[2] },
      step,
      min,
      max,
      diet,
      allergens: allergens ?? [],
      cost,
      ...(salty && { salty }),
    });
  }
}

const cup = (grams: number): Unit => ['taza', 'tazas', grams];
const MEAT: Range = [1, 6, 28];

group('carnes', [
  ['pollo-pechuga-sin-piel-asada', 'Pechuga de pollo asada', 'g', MEAT, 'omnivore', 2],
  ['pollo-pechuga-sin-piel-cocida', 'Pechuga de pollo deshebrada', 'g', MEAT, 'omnivore', 2],
  ['pollo-muslo-sin-piel-asado', 'Muslo de pollo sin piel', 'g', MEAT, 'omnivore', 2],
  ['pollo-molido-cocido', 'Pollo molido', 'g', MEAT, 'omnivore', 2],
  ['pavo-pechuga-asada', 'Pechuga de pavo asada', 'g', MEAT, 'omnivore', 2],
  ['pavo-molido-cocido', 'Pavo molido', 'g', MEAT, 'omnivore', 2],
  ['res-pulpa-bola-asada', 'Bistec de res', 'g', MEAT, 'omnivore', 3],
  ['res-molida-90-cocida', 'Carne molida de res magra', 'g', MEAT, 'omnivore', 3],
  ['res-chambarete-cocido', 'Chambarete de res', 'g', MEAT, 'omnivore', 3],
  ['res-arrachera-inside-asada', 'Arrachera asada', 'g', MEAT, 'omnivore', 3],
  ['res-sirloin-magro-asado', 'Sirloin asado', 'g', MEAT, 'omnivore', 3],
  ['cerdo-filete-horneado', 'Filete de cerdo', 'g', MEAT, 'omnivore', 1],
  ['cerdo-chuleta-asada', 'Chuleta de cerdo', 'g', MEAT, 'omnivore', 1],
  ['jamon-pavo', 'Jamón de pavo', 'g', [1, 4, 12], 'omnivore', 2, [], true],
]);

group('pescados', [
  ['atun-agua-lata', 'Atún en agua', 'g', [1, 6, 20], 'pescatarian', 1, ['fish']],
  ['sardina-tomate', 'Sardina en tomate', 'g', [1, 6, 18], 'pescatarian', 1, ['fish'], true],
  ['tilapia-cocida', 'Tilapia', 'g', MEAT, 'pescatarian', 1, ['fish']],
  ['huachinango-cocido', 'Huachinango', 'g', MEAT, 'pescatarian', 3, ['fish']],
  ['salmon-silvestre-cocido', 'Salmón', 'g', MEAT, 'pescatarian', 3, ['fish']],
  ['camaron-cocido', 'Camarón', 'g', MEAT, 'pescatarian', 3, ['shellfish'], true],
]);

group('lacteos', [
  ['huevo-entero-crudo', 'Huevo', ['huevo', 'huevos', 50], [1, 1, 4], 'vegetarian', 1, ['egg']],
  ['clara-huevo-cruda', 'Clara de huevo', ['clara', 'claras', 33], [1, 1, 4], 'vegetarian', 1, ['egg']],
  ['yogur-griego-descremado', 'Yogur griego sin grasa', ['envase (170 g)', 'envases (170 g)', 170], [0.5, 0.5, 1.5], 'vegetarian', 2, ['milk', 'lactose']],
  ['yogur-griego-bajo-grasa', 'Yogur griego bajo en grasa', ['envase (200 g)', 'envases (200 g)', 200], [0.5, 0.5, 1.5], 'vegetarian', 2, ['milk', 'lactose']],
  ['yogur-natural-bajo-grasa', 'Yogur natural bajo en grasa', cup(245), [0.5, 0.5, 1.5], 'vegetarian', 1, ['milk', 'lactose']],
  ['leche-descremada', 'Leche descremada', cup(246), [0.5, 0.5, 2], 'vegetarian', 1, ['milk', 'lactose']],
  ['queso-cottage-2', 'Queso cottage', cup(220), [0.25, 0.25, 1.5], 'vegetarian', 2, ['milk', 'lactose']],
  ['queso-ricotta', 'Requesón', 'g', [1, 3, 15], 'vegetarian', 1, ['milk', 'lactose']],
  ['queso-fresco', 'Queso fresco', 'g', [1, 2, 6], 'vegetarian', 2, ['milk', 'lactose'], true],
  ['queso-oaxaca', 'Queso Oaxaca', 'g', [1, 2, 6], 'vegetarian', 2, ['milk', 'lactose'], true],
  ['queso-mozzarella-light', 'Queso mozzarella bajo en grasa', 'g', [1, 2, 6], 'vegetarian', 2, ['milk', 'lactose'], true],
  ['proteina-suero', 'Proteína de suero en polvo', ['medida', 'medidas', 32], [0.5, 0.5, 1.5], 'vegetarian', 3, ['milk', 'lactose']],
]);

group('leguminosas', [
  ['frijol-negro-cocido', 'Frijoles negros de la olla', cup(172), [0.25, 0.25, 1.5], 'vegan', 1],
  ['lenteja-cocida', 'Lentejas cocidas', cup(198), [0.25, 0.5, 2], 'vegan', 1],
  ['garbanzo-cocido', 'Garbanzos cocidos', cup(164), [0.25, 0.25, 1.5], 'vegan', 1],
  ['tofu-firme', 'Tofu firme', 'g', [1, 8, 30], 'vegan', 2, ['soy']],
  ['tempeh', 'Tempeh', 'g', [1, 6, 22], 'vegan', 3, ['soy']],
  ['edamame-cocido', 'Edamame', cup(155), [0.5, 0.5, 2], 'vegan', 2, ['soy']],
  ['soya-texturizada-seca', 'Soya texturizada', 'g', [1, 2, 9], 'vegan', 1, ['soy']],
  ['proteina-soya', 'Proteína de soya en polvo', ['medida', 'medidas', 28.4], [0.5, 0.5, 2], 'vegan', 2, ['soy'], true],
  ['hummus', 'Hummus', ['cucharada', 'cucharadas', 15], [1, 2, 6], 'vegan', 2],
]);

group('cereales', [
  ['tortilla-maiz-comercial', 'Tortilla de maíz', ['tortilla', 'tortillas', 24], [1, 2, 8], 'vegan', 1],
  ['tostada-maiz', 'Tostada de maíz', ['tostada', 'tostadas', 12.3], [1, 2, 5], 'vegan', 2],
  ['tortilla-harina-integral', 'Tortilla de harina integral', ['tortilla', 'tortillas', 41], [1, 1, 4], 'vegan', 2, ['gluten'], true],
  ['arroz-blanco-cocido', 'Arroz blanco cocido', cup(158), [0.25, 0.25, 3], 'vegan', 1],
  ['arroz-integral-cocido', 'Arroz integral cocido', cup(202), [0.25, 0.25, 3], 'vegan', 1],
  ['quinoa-cocida', 'Quinoa cocida', cup(185), [0.25, 0.25, 2], 'vegan', 3],
  ['pasta-cocida', 'Pasta cocida', cup(124), [0.25, 0.5, 3], 'vegan', 1, ['gluten']],
  ['pasta-integral-cocida', 'Pasta integral cocida', cup(117), [0.25, 0.5, 3], 'vegan', 2, ['gluten']],
  ['papa-cocida-con-cascara', 'Papa cocida', ['papa mediana', 'papas medianas', 136], [0.5, 0.5, 4], 'vegan', 1],
  ['camote-cocido', 'Camote cocido', ['camote mediano', 'camotes medianos', 151], [0.5, 0.5, 3], 'vegan', 1],
  ['elote-cocido', 'Granos de elote', cup(149), [0.25, 0.25, 2], 'vegan', 1],
  ['maiz-pozolero-lata', 'Maíz pozolero', cup(165), [0.5, 0.5, 3], 'vegan', 2],
  ['avena-hojuelas', 'Avena en hojuelas', cup(81), [0.25, 0.25, 1.5], 'vegan', 1, ['gluten']],
  ['granola-casera', 'Granola', 'g', [1, 2, 6], 'vegetarian', 2, ['gluten', 'tree-nut']],
  ['pan-integral', 'Pan integral', ['rebanada', 'rebanadas', 32], [1, 1, 4], 'vegetarian', 1, ['gluten']],
  ['pan-arabe-integral', 'Pan árabe integral', ['pieza chica', 'piezas chicas', 28], [1, 1, 4], 'vegan', 2, ['gluten']],
  ['bolillo-frances', 'Bolillo', ['bolillo', 'bolillos', 70], [0.5, 0.5, 2], 'vegan', 1, ['gluten'], true],
]);

group('frutas', [
  ['platano', 'Plátano', ['plátano', 'plátanos', 118], [0.5, 0.5, 2], 'vegan', 1],
  ['papaya', 'Papaya', cup(145), [0.5, 0.5, 2], 'vegan', 1],
  ['manzana', 'Manzana', ['manzana', 'manzanas', 182], [0.5, 0.5, 1.5], 'vegan', 1],
  ['fresa', 'Fresas', cup(166), [0.5, 0.5, 2], 'vegan', 2],
  ['mango', 'Mango', cup(165), [0.5, 0.5, 1.5], 'vegan', 1],
  ['guayaba', 'Guayaba', ['guayaba', 'guayabas', 55], [1, 1, 4], 'vegan', 1],
  ['pina', 'Piña', cup(165), [0.5, 0.5, 2], 'vegan', 1],
  ['sandia', 'Sandía', cup(152), [0.5, 0.5, 3], 'vegan', 1],
  ['melon', 'Melón', ['rebanada', 'rebanadas', 102], [1, 1, 3], 'vegan', 1],
  ['naranja', 'Naranja', ['naranja', 'naranjas', 96], [1, 1, 3], 'vegan', 1],
  ['mandarina', 'Mandarina', ['mandarina', 'mandarinas', 88], [1, 1, 3], 'vegan', 1],
  ['pera', 'Pera', ['pera', 'peras', 178], [0.5, 0.5, 1.5], 'vegan', 1],
  ['durazno', 'Durazno', ['durazno', 'duraznos', 130], [1, 1, 2], 'vegan', 2],
  ['uva', 'Uvas', cup(151), [0.5, 0.5, 1.5], 'vegan', 2],
  ['kiwi', 'Kiwi', ['kiwi', 'kiwis', 69], [1, 1, 3], 'vegan', 2],
  ['tuna', 'Tuna (fruta)', ['tuna', 'tunas', 103], [1, 1, 3], 'vegan', 1],
]);

group('verduras', [
  ['nopal-cocido', 'Nopales', cup(149), [0.5, 0.5, 2], 'vegan', 1],
  ['jitomate', 'Jitomate', ['jitomate', 'jitomates', 123], [0.5, 0.5, 2], 'vegan', 1],
  ['calabacita-cocida', 'Calabacita', cup(180), [0.5, 0.5, 1.5], 'vegan', 1],
  ['chayote-cocido', 'Chayote', cup(160), [0.5, 0.5, 1.5], 'vegan', 1],
  ['brocoli-cocido', 'Brócoli', cup(156), [0.5, 0.5, 2], 'vegan', 2],
  ['espinaca-cocida', 'Espinaca cocida', cup(180), [0.5, 0.5, 1], 'vegan', 2],
  ['espinaca-cruda', 'Espinaca cruda', cup(30), [1, 1, 3], 'vegan', 1],
  ['quelite-cenizo-cocido', 'Quelites', cup(180), [0.5, 0.5, 1], 'vegan', 1],
  ['lechuga-romana', 'Lechuga', 'g', [1, 5, 15], 'vegan', 1],
  ['pepino', 'Pepino', cup(104), [0.5, 0.5, 2], 'vegan', 1],
  ['zanahoria', 'Zanahoria', 'g', [1, 5, 15], 'vegan', 1],
  ['ejote-cocido', 'Ejotes', cup(125), [0.5, 0.5, 1.5], 'vegan', 1],
  ['champinon', 'Champiñones', cup(70), [0.5, 1, 2.5], 'vegan', 2],
  ['coliflor', 'Coliflor', 'g', [1, 8, 20], 'vegan', 2],
  ['jicama', 'Jícama', cup(120), [0.5, 0.5, 2], 'vegan', 1],
  ['pimiento-rojo', 'Pimiento rojo', 'g', [1, 5, 15], 'vegan', 2],
  ['esparrago', 'Espárragos', cup(134), [0.5, 0.5, 1.5], 'vegan', 3],
]);

group('grasas', [
  ['aguacate-hass', 'Aguacate', ['aguacate', 'aguacates', 136], [0.25, 0.25, 1.5], 'vegan', 2],
  ['aceite-oliva', 'Aceite de oliva', ['cucharadita', 'cucharaditas', 4.5], [1, 1, 6], 'vegan', 2],
  ['aceite-canola', 'Aceite vegetal', ['cucharadita', 'cucharaditas', 4.5], [1, 1, 6], 'vegan', 1],
  ['cacahuate-tostado-sin-sal', 'Cacahuates', 'g', [1, 1, 6], 'vegan', 1, ['peanut']],
  ['crema-cacahuate', 'Crema de cacahuate', ['cucharada', 'cucharadas', 16], [0.5, 0.5, 3], 'vegan', 2, ['peanut']],
  ['almendra-tostada', 'Almendras', 'g', [1, 1, 6], 'vegan', 3, ['tree-nut']],
  ['nuez-castilla', 'Nueces', 'g', [1, 1, 6], 'vegan', 3, ['tree-nut']],
  ['pistache', 'Pistaches', 'g', [1, 1, 6], 'vegan', 3, ['tree-nut']],
  ['pepita-calabaza', 'Pepitas de calabaza', 'g', [1, 1, 6], 'vegan', 2],
  ['ajonjoli', 'Ajonjolí', ['cucharada', 'cucharadas', 9], [0.5, 0.5, 2], 'vegan', 1],
  ['chia', 'Chía', 'g', [1, 1, 3], 'vegan', 2],
  ['aceituna-negra', 'Aceitunas negras', ['aceituna', 'aceitunas', 4.4], [2, 4, 16], 'vegan', 2, [], true],
  ['mayonesa', 'Mayonesa', ['cucharada', 'cucharadas', 13.8], [0.5, 0.5, 2], 'vegetarian', 1, ['egg'], true],
]);

group('extras', [
  ['salsa-verde', 'Salsa verde', ['cucharada', 'cucharadas', 15], [1, 2, 2], 'vegan', 1, [], true],
  ['salsa-roja', 'Salsa roja', ['cucharada', 'cucharadas', 18], [1, 2, 2], 'vegan', 1, [], true],
  ['limon', 'Limón', ['limón', 'limones', 67], [1, 1, 1], 'vegan', 1],
  ['leche-soya', 'Leche de soya sin azúcar', cup(243), [0.5, 0.5, 2], 'vegan', 2, ['soy']],
]);

export const POOL: readonly PoolFood[] = list;
export const POOL_BY_SLUG: ReadonlyMap<string, PoolFood> = new Map(
  list.map((food) => [food.slug, food]),
);

export const GROUP_LABELS: Record<PoolGroup, string> = {
  carnes: 'Carnes y aves',
  pescados: 'Pescados y mariscos',
  lacteos: 'Huevo y lácteos',
  leguminosas: 'Leguminosas y soya',
  cereales: 'Tortilla, arroz y otros cereales',
  frutas: 'Frutas',
  verduras: 'Verduras',
  grasas: 'Aguacate, aceites y semillas',
  extras: 'Salsas y otros',
};

type HandUnit = PoolFood['unit'];
const palm = (grams: number): HandUnit => ({ one: 'palma', many: 'palmas', grams });
const fist = (grams: number): HandUnit => ({ one: 'puño', many: 'puños', grams });
const thumb = (grams: number): HandUnit => ({ one: 'pulgar', many: 'pulgares', grams });

const BY_HAND: Partial<Record<PoolGroup, HandUnit>> = {
  carnes: palm(100),
  pescados: palm(100),
  lacteos: palm(100),
  leguminosas: palm(100),
  cereales: fist(60),
  verduras: fist(120),
  grasas: thumb(10),
};
const BY_HAND_FOOD: Record<string, HandUnit> = {
  // En seco; ya hidratada crece unas tres veces.
  'soya-texturizada-seca': palm(35),
  'lechuga-romana': fist(50),
};

/** Medida con la mano de lo que se sirve en gramos, para quien no quiere báscula. */
export const handUnit = (food: PoolFood): HandUnit =>
  food.unit.one === 'g' ? (BY_HAND_FOOD[food.slug] ?? BY_HAND[food.group] ?? food.unit) : food.unit;

/** Cómo se dice en el nombre de un platillo, si cambia: «tacos de bistec». */
const IN_TITLE: Record<string, string> = {
  'pollo-pechuga-sin-piel-asada': 'pechuga de pollo',
  'pollo-pechuga-sin-piel-cocida': 'pollo deshebrado',
  'pollo-muslo-sin-piel-asado': 'muslo de pollo',
  'pavo-pechuga-asada': 'pechuga de pavo',
  'res-pulpa-bola-asada': 'bistec',
  'res-molida-90-cocida': 'carne molida',
  'res-arrachera-inside-asada': 'arrachera',
  'res-sirloin-magro-asado': 'sirloin',
  'atun-agua-lata': 'atún',
  'sardina-tomate': 'sardina',
  'yogur-griego-descremado': 'yogur griego',
  'yogur-griego-bajo-grasa': 'yogur griego',
  'yogur-natural-bajo-grasa': 'yogur natural',
  'soya-texturizada-seca': 'soya',
  'tofu-firme': 'tofu',
  'tortilla-maiz-comercial': 'tortillas de maíz',
  'tortilla-harina-integral': 'tortillas de harina',
  'tostada-maiz': 'tostadas',
  'arroz-blanco-cocido': 'arroz blanco',
  'arroz-integral-cocido': 'arroz integral',
  'quinoa-cocida': 'quinoa',
  'pasta-cocida': 'pasta',
  'pasta-integral-cocida': 'pasta integral',
  'papa-cocida-con-cascara': 'papa',
  'camote-cocido': 'camote',
  'elote-cocido': 'elote',
  'pan-arabe-integral': 'pan árabe',
  'espinaca-cocida': 'espinaca',
  'espinaca-cruda': 'espinaca',
};

/** Nombre para títulos, en minúscula. */
export const titleName = (food: Pick<PoolFood, 'slug' | 'name'>): string =>
  IN_TITLE[food.slug] ?? food.name.charAt(0).toLowerCase() + food.name.slice(1);

/** De la más amplia a la más estricta: cada una permite lo de las siguientes. */
const DIET_RANK: Record<Diet, number> = {
  omnivore: 0,
  pescatarian: 1,
  vegetarian: 2,
  vegan: 3,
};

/** ¿Lo puede comer alguien con esta dieta y estas alergias? */
export function fits(food: PoolFood, diet: Diet, allergens: readonly Allergen[]): boolean {
  return (
    DIET_RANK[food.diet] >= DIET_RANK[diet] &&
    !food.allergens.some((allergen) => allergens.includes(allergen))
  );
}
