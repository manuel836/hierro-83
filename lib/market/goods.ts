/**
 * Qué se compra para cada alimento del plan: cómo se llama en la tienda, cuánto
 * rinde (lo cocido pesa distinto que lo crudo; hay hueso y cáscara) y cómo
 * reconocerlo entre los precios de PROFECO. Sin `search`, nadie publica su
 * precio: sale de lo que la persona anote o de su ticket.
 */
export type Aisle =
  | 'carnes'
  | 'pescados'
  | 'lacteos'
  | 'verduras'
  | 'frutas'
  | 'tortilleria'
  | 'despensa'
  | 'suplementos';

export const AISLES: Record<Aisle, string> = {
  verduras: 'Verduras',
  frutas: 'Frutas',
  carnes: 'Carnes y aves',
  pescados: 'Pescados y mariscos',
  lacteos: 'Huevo y lácteos',
  tortilleria: 'Tortilla y pan',
  despensa: 'Despensa',
  suplementos: 'Suplementos',
};

export interface Good {
  id: string;
  name: string;
  aisle: Aisle;
  /** Gramos que se compran por cada gramo que se come, por alimento del plan. */
  foods: Record<string, number>;
  /** Cuando se compra por pieza: una, varias y gramos de una. */
  piece?: { one: string; many: string; grams: number };
  /** Se vende por litro: gramos que pesa un mililitro. */
  liquid?: number;
  /** Días que aguanta en casa sin congelar. */
  keeps: number;
  /** Se puede comprar de más y congelar. */
  freezes?: true;
  /** Lo que se busca en PROFECO, sin acentos: el inicio del tipo de producto. */
  search?: string;
  /** Sobre «TIPO, MARCA, PRESENTACIÓN» en minúsculas y sin acentos. */
  match?: RegExp;
  /** Imitaciones, versiones con azúcar o cortes que no son. */
  reject?: RegExp;
}

type Extra = Pick<Good, 'piece' | 'liquid' | 'freezes' | 'search' | 'match' | 'reject'>;
const list: Good[] = [];
const add = (
  aisle: Aisle,
  keeps: number,
  rows: [id: string, name: string, foods: Record<string, number>, extra?: Extra][],
) => {
  for (const [id, name, foods, extra] of rows) list.push({ id, name, aisle, keeps, foods, ...extra });
};
const piece = (one: string, many: string, grams: number) => ({ one, many, grams });

// Carne: lo cocido pesa cerca de 75 % de lo crudo; con hueso, además, lo que pesa el hueso.
add('carnes', 2, [
  ['pechuga', 'Pechuga de pollo sin hueso ni piel', { 'pollo-pechuga-sin-piel-asada': 1.35, 'pollo-pechuga-sin-piel-cocida': 1.35, 'pollo-molido-cocido': 1.35 }, { freezes: true, search: 'pechuga', match: /^pechuga,.*(sin hueso|filete)/ }],
  ['muslo', 'Muslo de pollo sin piel', { 'pollo-muslo-sin-piel-asado': 1.9 }, { freezes: true, search: 'muslo', match: /^muslo,.*sin piel/ }],
  ['pavo-pechuga', 'Pechuga de pavo natural', { 'pavo-pechuga-asada': 1.35 }, { freezes: true }],
  ['pavo-molido', 'Pavo molido', { 'pavo-molido-cocido': 1.3 }, { freezes: true }],
  ['bistec', 'Bistec de res', { 'res-pulpa-bola-asada': 1.4 }, { freezes: true, search: 'bistec', match: /corte delgado|pulpa blanca/ }],
  ['molida', 'Carne molida de res 90/10', { 'res-molida-90-cocida': 1.35 }, { freezes: true, search: 'carne molida', match: /90.10/ }],
  ['chambarete', 'Chambarete de res con hueso', { 'res-chambarete-cocido': 2.2 }, { freezes: true, search: 'chambarete', match: /^chambarete con hueso/ }],
  ['arrachera', 'Arrachera natural', { 'res-arrachera-inside-asada': 1.4 }, { freezes: true }],
  ['sirloin', 'Sirloin', { 'res-sirloin-magro-asado': 1.4 }, { freezes: true }],
  ['cerdo-lomo', 'Lomo o filete de cerdo', { 'cerdo-filete-horneado': 1.35 }, { freezes: true, search: 'lomo', match: /^lomo/ }],
  ['cerdo-chuleta', 'Chuleta de cerdo natural', { 'cerdo-chuleta-asada': 1.75 }, { freezes: true, search: 'chuleta', match: /natural|de puerco/, reject: /ahumad|sirloin/ }],
]);
add('carnes', 7, [
  ['jamon-pavo', 'Jamón de pavo', { 'jamon-pavo': 1 }, { search: 'jamon', match: /pavo/, reject: /cerdo|pierna/ }],
]);
add('pescados', 1, [
  ['tilapia', 'Filete de tilapia', { 'tilapia-cocida': 1.25 }, { freezes: true, search: 'tilapia', match: /filete/ }],
  ['huachinango', 'Huachinango entero', { 'huachinango-cocido': 2.8 }, { freezes: true, search: 'huachinango', match: /golfo|pacifico/, reject: /filete/ }],
  ['salmon', 'Filete de salmón', { 'salmon-silvestre-cocido': 1.4 }, { freezes: true, search: 'salmon', match: /filete/ }],
  ['camaron', 'Camarón sin cabeza', { 'camaron-cocido': 1.5 }, { freezes: true, search: 'camaron', match: /sin cabeza/, reject: /seco|molido|polvo|gigante|u\// }],
]);
add('pescados', 700, [
  // La lata de 140 g trae unos 100 g sin el agua.
  ['atun', 'Atún en agua', { 'atun-agua-lata': 1.4 }, { search: 'atun', match: /en agua/, reject: /aceite|con \d+% de|ensalada|ahumado/ }],
  ['sardina', 'Sardina en tomate', { 'sardina-tomate': 1.5 }, { search: 'sardina', match: /en tomate/ }],
]);
add('lacteos', 28, [
  ['huevo', 'Huevo', { 'huevo-entero-crudo': 1, 'clara-huevo-cruda': 1.52 }, { piece: piece('huevo', 'huevos', 50), search: 'huevo', match: /paquete c(\/|on )\d+/ }],
]);
add('lacteos', 14, [
  ['yogur-griego', 'Yogur griego natural sin azúcar', { 'yogur-griego-descremado': 1, 'yogur-griego-bajo-grasa': 1 }, { search: 'yoghurt', match: /griego/, reject: /endulz|fresa|sabor|frut|bebible/ }],
  ['yogur-natural', 'Yogur natural sin azúcar', { 'yogur-natural-bajo-grasa': 1 }, { search: 'yoghurt', match: /natural/, reject: /griego|endulz|sabor|frut|vitalinea|bebible/ }],
  ['queso-fresco', 'Queso panela o fresco', { 'queso-fresco': 1 }, { search: 'queso panela', match: /queso (panela|fresco)/, reject: /imitacion/ }],
  ['queso-oaxaca', 'Queso Oaxaca', { 'queso-oaxaca': 1 }, { search: 'queso oaxaca', match: /queso oaxaca/, reject: /imitacion/ }],
  ['queso-mozzarella', 'Queso mozzarella bajo en grasa', { 'queso-mozzarella-light': 1 }],
  ['queso-cottage', 'Queso cottage', { 'queso-cottage-2': 1 }],
  ['requeson', 'Requesón', { 'queso-ricotta': 1 }],
  ['tofu', 'Tofu firme', { 'tofu-firme': 1 }],
  ['tempeh', 'Tempeh', { tempeh: 1 }, { freezes: true }],
  ['hummus', 'Hummus', { hummus: 1 }],
]);
add('lacteos', 60, [
  ['leche', 'Leche light o descremada', { 'leche-descremada': 1 }, { liquid: 1, search: 'leche ultrapasteurizada', match: /light|, descremada/, reject: /sabor|chocolate|\b(190|200|250) ml/ }],
  ['leche-soya', 'Bebida de soya sin azúcar', { 'leche-soya': 1 }, { liquid: 1 }],
]);
add('tortilleria', 5, [
  ['tortilla', 'Tortilla de maíz', { 'tortilla-maiz-comercial': 1 }, { freezes: true, search: 'tortilla de maiz', match: /^tortilla de maiz/ }],
  ['bolillo', 'Bolillo', { 'bolillo-frances': 1 }, { piece: piece('bolillo', 'bolillos', 70), search: 'pan blanco bolillo', match: /bolillo/ }],
  ['pan-integral', 'Pan de caja integral', { 'pan-integral': 1 }, { freezes: true, search: 'pan de caja', match: /integral/ }],
  ['pan-arabe', 'Pan árabe integral', { 'pan-arabe-integral': 1 }, { freezes: true }],
  ['tortilla-harina', 'Tortilla de harina integral', { 'tortilla-harina-integral': 1 }, { freezes: true, search: 'tortilla de harina de trigo', match: /tortilla de harina/ }],
  ['tostada', 'Tostadas horneadas', { 'tostada-maiz': 1 }, { search: 'tostadas de maiz', match: /horneadas/ }],
]);
// Lo seco crece al cocerse: el arroz casi tres veces, el frijol dos y media.
add('despensa', 365, [
  ['frijol-negro', 'Frijol negro', { 'frijol-negro-cocido': 0.42 }, { search: 'frijol', match: /^frijol,.*negro/ }],
  ['lenteja', 'Lenteja', { 'lenteja-cocida': 0.4 }, { search: 'lenteja', match: /^lenteja/ }],
  ['garbanzo', 'Garbanzo', { 'garbanzo-cocido': 0.42 }, { search: 'garbanzo', match: /^garbanzo/ }],
  ['arroz', 'Arroz blanco', { 'arroz-blanco-cocido': 0.36 }, { search: 'arroz', match: /^arroz,/, reject: /integral|quebrado|harina/ }],
  ['arroz-integral', 'Arroz integral', { 'arroz-integral-cocido': 0.38 }, { search: 'arroz', match: /^arroz,.*integral/ }],
  ['pasta', 'Pasta', { 'pasta-cocida': 0.45 }, { search: 'pasta para sopa', match: /spaghetti|codo|monito/ }],
  ['pasta-integral', 'Pasta integral', { 'pasta-integral-cocida': 0.45 }],
  ['quinoa', 'Quinoa', { 'quinoa-cocida': 0.36 }],
  ['avena', 'Avena en hojuelas', { 'avena-hojuelas': 1 }, { search: 'avena', match: /hojuela|bolsa 400 gr\.?$/, reject: /fresa|arandano|semola|barra/ }],
  ['granola', 'Granola', { 'granola-casera': 1 }, { search: 'granola', match: /^granola/ }],
  ['maiz-pozolero', 'Maíz pozolero precocido', { 'maiz-pozolero-lata': 1 }, { search: 'maiz pozolero', match: /bolsa/ }],
  ['soya', 'Soya texturizada', { 'soya-texturizada-seca': 1 }, { search: 'soya', match: /texturizada/ }],
  ['aceite-oliva', 'Aceite de oliva', { 'aceite-oliva': 1 }, { liquid: 0.92, search: 'aceite de oliva', match: /^aceite de oliva/, reject: /aerosol/ }],
  ['aceite', 'Aceite de canola', { 'aceite-canola': 1 }, { liquid: 0.92, search: 'aceite', match: /canola/, reject: /aerosol/ }],
  ['mayonesa', 'Mayonesa', { mayonesa: 1 }, { search: 'mayonesa', match: /^mayonesa/ }],
  ['cacahuate', 'Cacahuate tostado con cáscara', { 'cacahuate-tostado-sin-sal': 1.45 }, { search: 'cacahuates', match: /con cascara/ }],
  ['crema-cacahuate', 'Crema de cacahuate', { 'crema-cacahuate': 1 }, { search: 'crema de cacahuate', match: /^crema de cacahuate/ }],
  ['almendra', 'Almendra', { 'almendra-tostada': 1 }, { search: 'almendras', match: /^almendras/ }],
  ['nuez', 'Nuez', { 'nuez-castilla': 1 }, { search: 'nuez', match: /^nuez/, reject: /de castilla/ }],
  ['pistache', 'Pistache', { pistache: 1.9 }],
  ['pepita', 'Pepita de calabaza', { 'pepita-calabaza': 1 }],
  ['ajonjoli', 'Ajonjolí', { ajonjoli: 1 }, { search: 'ajonjoli', match: /^ajonjoli/ }],
  ['chia', 'Chía', { chia: 1 }, { search: 'chia', match: /^chia.*semilla/, reject: /stick/ }],
  ['aceituna', 'Aceitunas negras', { 'aceituna-negra': 1 }, { search: 'aceituna', match: /^aceituna/, reject: /rellena/ }],
  ['elote', 'Granos de elote congelados', { 'elote-cocido': 1 }, { search: 'granos de elote', match: /granos de elote/ }],
  ['edamame', 'Edamame congelado', { 'edamame-cocido': 1 }],
]);
add('suplementos', 365, [
  ['proteina', 'Proteína de suero en polvo', { 'proteina-suero': 1 }],
  ['proteina-soya', 'Proteína de soya en polvo', { 'proteina-soya': 1 }],
]);
// Verdura y fruta: lo que se come entre lo que pesa entera (cáscara, hueso, tallo).
add('verduras', 6, [
  ['jitomate', 'Jitomate saladette', { jitomate: 1.1, 'salsa-roja': 1.1 }, { search: 'jitomate', match: /saladette/, reject: /segunda|tercera/ }],
  ['nopal', 'Nopales limpios', { 'nopal-cocido': 1.2 }, { search: 'nopal', match: /^nopal/ }],
  ['calabacita', 'Calabacita', { 'calabacita-cocida': 1.1 }, { search: 'calabaza', match: /italiana/ }],
  ['chayote', 'Chayote', { 'chayote-cocido': 1.25 }, { search: 'chayote', match: /^chayote/ }],
  ['brocoli', 'Brócoli', { 'brocoli-cocido': 1.5 }, { search: 'brocoli', match: /^brocoli/ }],
  ['espinaca', 'Espinaca', { 'espinaca-cocida': 2.6, 'espinaca-cruda': 1.4 }, { piece: piece('manojo', 'manojos', 300), search: 'espinacas', match: /manojo/ }],
  ['quelites', 'Quelites', { 'quelite-cenizo-cocido': 2.4 }],
  ['lechuga', 'Lechuga', { 'lechuga-romana': 1.25 }, { piece: piece('pieza', 'piezas', 600), search: 'lechuga', match: /romana|orejona/ }],
  ['pepino', 'Pepino', { pepino: 1.1 }, { search: 'pepino', match: /^pepino/ }],
  ['zanahoria', 'Zanahoria', { zanahoria: 1.15 }, { search: 'zanahoria', match: /^zanahoria/ }],
  ['ejote', 'Ejotes', { 'ejote-cocido': 1.1 }, { search: 'ejote', match: /^ejote/ }],
  ['champinon', 'Champiñones', { champinon: 1.05 }, { search: 'champinones', match: /^champinones/ }],
  ['coliflor', 'Coliflor', { coliflor: 1.65 }, { piece: piece('pieza', 'piezas', 900), search: 'coliflor', match: /^coliflor/ }],
  ['pimiento', 'Pimiento morrón', { 'pimiento-rojo': 1.2 }, { search: 'pimiento', match: /morron/ }],
  ['esparrago', 'Espárragos', { esparrago: 1.5 }],
]);
add('verduras', 14, [
  ['papa', 'Papa blanca', { 'papa-cocida-con-cascara': 1 }, { search: 'papa', match: /^papa,.*(alfa|blanca)/ }],
  ['camote', 'Camote', { 'camote-cocido': 1.2 }],
  ['jicama', 'Jícama', { jicama: 1.1 }, { search: 'jicama', match: /^jicama/ }],
  ['limon', 'Limón', { limon: 1.2 }, { search: 'limon', match: /agrio|mexicano/ }],
  ['tomate', 'Tomate verde para salsa', { 'salsa-verde': 1.1 }, { search: 'tomate', match: /verde/ }],
]);
add('frutas', 5, [
  ['platano', 'Plátano', { platano: 1.55 }, { search: 'platano', match: /tabasco/ }],
  ['papaya', 'Papaya', { papaya: 1.6 }, { search: 'papaya', match: /maradol/ }],
  ['fresa', 'Fresas', { fresa: 1.06 }, { freezes: true, search: 'fresa', match: /^fresa/ }],
  ['mango', 'Mango', { mango: 1.5 }, { freezes: true, search: 'mango', match: /^mango/ }],
  ['guayaba', 'Guayaba', { guayaba: 1.25 }, { search: 'guayaba', match: /^guayaba/ }],
  ['pina', 'Piña', { pina: 1.95 }, { search: 'pina', match: /^pina,.*miel/ }],
  ['sandia', 'Sandía', { sandia: 1.9 }, { search: 'sandia', match: /^sandia/ }],
  ['melon', 'Melón chino', { melon: 1.85 }, { search: 'melon', match: /chino/ }],
  ['durazno', 'Durazno', { durazno: 1.05 }, { search: 'durazno', match: /^durazno/, reject: /lata|almibar/ }],
  ['uva', 'Uvas', { uva: 1.05 }, { search: 'uva', match: /^uva/ }],
  ['tuna', 'Tuna', { tuna: 1.7 }, { search: 'tuna', match: /tuna blanca/ }],
  ['aguacate', 'Aguacate Hass', { 'aguacate-hass': 1.35 }, { search: 'aguacate', match: /hass/ }],
]);
add('frutas', 14, [
  ['manzana', 'Manzana', { manzana: 1.1 }, { search: 'manzana', match: /^manzana/ }],
  ['pera', 'Pera', { pera: 1.1 }, { search: 'pera', match: /^pera/ }],
  ['naranja', 'Naranja', { naranja: 1.37 }, { search: 'naranja', match: /^naranja/ }],
  ['mandarina', 'Mandarina', { mandarina: 1.35 }, { search: 'mandarina', match: /^mandarina/ }],
  ['kiwi', 'Kiwi', { kiwi: 1.15 }, { search: 'kiwi', match: /^kiwi/ }],
]);

export const GOODS: readonly Good[] = list;
export const GOOD_BY_ID = new Map(GOODS.map((g) => [g.id, g]));
/** Alimento del plan → lo que se compra. */
export const GOOD_BY_FOOD = new Map(GOODS.flatMap((g) => Object.keys(g.foods).map((f) => [f, g] as const)));
