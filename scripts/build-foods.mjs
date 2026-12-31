#!/usr/bin/env node
/**
 * Genera data/foods-usda.json con los valores de USDA FoodData Central
 * (dominio público, CC0). Aquí solo se elige qué alimento entra y cómo se
 * llama: nutrientes y gramos de porción salen del archivo de USDA.
 *
 *   Descargar y descomprimir en una carpeta fuera del repositorio:
 *   https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_json_2018-04.zip
 *   https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_foundation_food_json_2025-04-24.zip
 *   https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_survey_food_json_2024-10-31.zip
 *   node scripts/build-foods.mjs <carpeta con los .json>
 */
import fs from 'node:fs';
import path from 'node:path';

// [fdcId, slug, nombre, porciones]. Cada porción es [etiqueta, texto de la
// porción en USDA, factor]: los gramos son los de una unidad de esa porción
// por el factor (1 si no se indica).
const TAZA = ['1 taza', 'cup'];
const CDA = ['1 cucharada', 'tbsp'];
const CDTA = ['1 cucharadita', 'tsp'];

export const SELECTION = {
  'Carnes y aves': [
    [2727574, 'res-sirloin-crudo', 'Res, sirloin (top sirloin), crudo', []],
    [168634, 'res-sirloin-magro-asado', 'Res, sirloin magro, asado', []],
    [2646172, 'res-rib-eye-crudo', 'Res, rib eye, crudo', []],
    [169557, 'res-rib-eye-asado', 'Res, rib eye con grasa, asado', [['1 corte entero', 'steak (yield from 295 g raw meat)']]],
    [2646175, 'res-falda-crudo', 'Res, falda (flank steak), cruda', []],
    [168611, 'res-falda-asado', 'Res, falda (flank steak) magra, asada', [['1 corte entero', 'steak']]],
    [168744, 'res-arrachera-inside-asada', 'Res, arrachera (inside skirt) magra, asada', []],
    [168620, 'res-t-bone-asado', 'Res, T-bone magro, asado', [['1 pieza', 'steak']]],
    [171813, 'res-new-york-asado', 'Res, New York (top loin) magro, asado', []],
    [171811, 'res-filete-asado', 'Res, filete (tenderloin) magro, asado', []],
    [2646173, 'res-pulpa-bola-crudo', 'Res, pulpa (top round), cruda', []],
    [168649, 'res-pulpa-bola-asada', 'Res, pulpa (top round) magra, asada', [['1 corte entero', 'steak']]],
    [170633, 'res-cuete-horneado', 'Res, cuete (eye of round) magro, horneado', []],
    [170210, 'res-pecho-cocido', 'Res, pecho (brisket) magro, cocido a fuego lento', [['1 pieza', 'steak (yield from 418g raw meat)']]],
    [170215, 'res-diezmillo-cocido', 'Res, diezmillo (chuck) magro, cocido a fuego lento', []],
    [169442, 'res-chambarete-cocido', 'Res, chambarete magro, cocido', []],
    [2514744, 'res-molida-80-cruda', 'Res molida 80/20, cruda', []],
    [171799, 'res-molida-80-cocida', 'Res molida 80/20, dorada en sartén', []],
    [2514743, 'res-molida-90-cruda', 'Res molida 90/10, cruda', []],
    [171794, 'res-molida-90-cocida', 'Res molida 90/10, dorada en sartén', []],
    [168627, 'res-higado-frito', 'Hígado de res, frito en sartén', [['1 rebanada', 'slice']]],
    [170598, 'res-lengua-cocida', 'Lengua de res, cocida', []],
    [174769, 'res-panza-cocida', 'Panza de res (pancita), cocida', []],
    [170604, 'res-carne-seca', 'Carne de res seca salada', [['10 rebanadas', 'slices', 10]]],
    [168249, 'cerdo-filete-crudo', 'Cerdo, filete magro, crudo', []],
    [168250, 'cerdo-filete-horneado', 'Cerdo, filete magro, horneado', []],
    [168263, 'cerdo-chuleta-cruda', 'Cerdo, chuleta sin hueso magra, cruda', [['1 chuleta', 'chop']]],
    [168285, 'cerdo-chuleta-asada', 'Cerdo, chuleta sin hueso magra, a la plancha', [['1 chuleta', 'chop']]],
    [167820, 'cerdo-lomo-asado', 'Cerdo, lomo con grasa, asado', []],
    [167846, 'cerdo-espaldilla-horneada', 'Cerdo, espaldilla magra, horneada', [['1 taza en cubos', 'cup, diced']]],
    [167854, 'cerdo-costilla-cocida', 'Cerdo, costillas, cocidas a fuego lento', []],
    [167812, 'cerdo-panza-cruda', 'Cerdo, panza (tocino fresco), cruda', []],
    [167903, 'cerdo-molido-cocido', 'Cerdo molido, cocido', []],
    [168322, 'tocino-frito', 'Tocino, frito en sartén', [['1 rebanada', 'slice']]],
    [746781, 'chorizo-cocido', 'Chorizo de cerdo, frito', [['1 taza molido', 'cup ground']]],
    [173864, 'jamon-cerdo', 'Jamón de cerdo, rebanado', [['1 rebanada', 'slice']]],
    [168092, 'jamon-pavo', 'Jamón de pavo extra magro', [['1 taza en trozos', 'cup pieces']]],
    [173862, 'salchicha-res', 'Salchicha de res, sin calentar', [['1 pieza', 'hot dog']]],
    [171625, 'salchicha-pavo', 'Salchicha de pavo', [['1 pieza', 'frankfurter']]],
    [167961, 'chicharron', 'Chicharrón de cerdo', []],
    [171075, 'pollo-pechuga-con-piel-asada', 'Pechuga de pollo con piel, horneada', [['1/2 pechuga', 'breast, bone removed', 0.5]]],
    [171477, 'pollo-pechuga-sin-piel-asada', 'Pechuga de pollo sin piel, asada', [['1 taza picada', 'cup, chopped or diced']]],
    [171478, 'pollo-pechuga-sin-piel-cocida', 'Pechuga de pollo sin piel, cocida en agua', [['1 taza picada', 'cup, chopped or diced']]],
    [172388, 'pollo-muslo-sin-piel-asado', 'Muslo de pollo sin piel, horneado', [['1 pieza', 'thigh without skin']]],
    [172376, 'pollo-pierna-sin-piel-asada', 'Pierna de pollo (drumstick) sin piel, horneada', [['1 pieza', 'drumstick without skin']]],
    [172390, 'pollo-ala-cruda', 'Alitas de pollo con piel, crudas', [['1 pieza', 'piece']]],
    [171117, 'pollo-molido-cocido', 'Pollo molido, dorado en sartén', []],
    [171061, 'pollo-higado-cocido', 'Hígado de pollo, cocido', [['1 pieza', 'liver']]],
    [171098, 'pavo-pechuga-cruda', 'Pechuga de pavo sin piel, cruda', []],
    [171496, 'pavo-pechuga-asada', 'Pechuga de pavo sin piel, horneada', []],
    [171506, 'pavo-molido-cocido', 'Pavo molido, cocido', []],
    // Platillos y presentaciones de FNDDS.
    [2705864, 'carnitas', 'Carnitas de cerdo', [['1 taza', '1 cup']]],
    [2706089, 'milanesa-pollo', 'Milanesa de pollo empanizada', [['1 milanesa', '1 fillet']]],
    [2705842, 'milanesa-res', 'Milanesa de res empanizada', [['1 milanesa delgada', '1 thin'], ['1 milanesa', '1 regular']]],
    [2705876, 'milanesa-cerdo', 'Milanesa de cerdo empanizada', [['1 milanesa', '1 steak, any size']]],
    [2705937, 'pollo-rostizado', 'Pollo rostizado sin piel', [['1/2 pollo', '1/2 chicken (yield after cooking, bone removed)'], ['1/4 de pollo', '1/2 chicken (yield after cooking, bone removed)', 0.5], ['1 taza en trozos', '1 cup, cooked, diced']]],
    [2705936, 'pollo-rostizado-piel', 'Pollo rostizado con piel', [['1/2 pollo', '1/2 chicken (yield after cooking, bone removed)'], ['1/4 de pollo', '1/2 chicken (yield after cooking, bone removed)', 0.5], ['1 taza en trozos', '1 cup, cooked, diced']]],
    [2705978, 'pollo-frito', 'Pollo frito de restaurante, pechuga', [['1 pieza', '1 breast']]],
    [2706092, 'nuggets', 'Nuggets de pollo', [['1 nugget', '1 nugget']]],
    [2706070, 'alitas-salsa', 'Alitas con salsa picante', [['1 alita', '1 drummette']]],
    [2705893, 'costillas-bbq', 'Costillas con salsa BBQ', [['1 costilla', '1 rib (yield after cooking, bone removed)']]],
    [2706424, 'tinga', 'Pollo guisado en salsa de jitomate (tinga)', [['1 taza', '1 cup'], ['1 muslo con salsa', '1 chicken thigh with sauce'], ['1 pierna con salsa', '1 chicken drumstick with sauce']]],
    [2706439, 'pollo-mole', 'Pollo con mole', [['1 taza', '1 cup']]],
    [2706393, 'picadillo', 'Picadillo de res', [['1 taza', '1 cup']]],
    [2706479, 'picadillo-papa', 'Picadillo de res con papa', [['1 taza', '1 cup']]],
    [2706370, 'res-jitomate', 'Res guisada en salsa de jitomate', [['1 taza', '1 cup']]],
    [2706592, 'res-guisada', 'Res guisada con papa y verduras', [['1 taza', '1 cup']]],
    [2706519, 'cerdo-guisado', 'Cerdo guisado con papa y verduras', [['1 taza', '1 cup']]],
    [2706467, 'albondigas', 'Albóndigas en salsa', [['1 albóndiga', '1 meatball with sauce'], ['1 taza', '1 cup']]],
  ],
  'Pescados y mariscos': [
    [334194, 'atun-agua-lata', 'Atún claro en agua, enlatado y escurrido', []],
    [173708, 'atun-aceite-lata', 'Atún claro en aceite, enlatado y escurrido', []],
    [172006, 'atun-fresco-cocido', 'Atún aleta amarilla fresco, cocido', []],
    [175139, 'sardina-aceite', 'Sardina en aceite, enlatada y escurrida', [['1 lata', 'can (3.75 oz)']]],
    [175140, 'sardina-tomate', 'Sardina en salsa de tomate, enlatada y escurrida', [['1 sardina', 'sardine']]],
    [2684442, 'tilapia-cruda', 'Filete de tilapia, crudo', []],
    [175177, 'tilapia-cocida', 'Filete de tilapia, cocido', [['1 filete', 'fillet']]],
    [2684441, 'salmon-atlantico-crudo', 'Salmón del Atlántico de granja, crudo', []],
    [171998, 'salmon-silvestre-cocido', 'Salmón del Atlántico silvestre, cocido', [['1/2 filete', 'fillet', 0.5]]],
    [175166, 'bagre-cocido', 'Bagre de granja, cocido', [['1 filete', 'fillet']]],
    [173699, 'huachinango-cocido', 'Huachinango, cocido', [['1 filete', 'fillet']]],
    [2684443, 'camaron-crudo', 'Camarón de granja, crudo', []],
    [171971, 'camaron-cocido', 'Camarón, cocido', [['4 camarones grandes', 'large', 4]]],
    [174249, 'pulpo-cocido', 'Pulpo, cocido', []],
    [174223, 'calamar-crudo', 'Calamar, crudo', []],
    [174205, 'jaiba-cocida', 'Jaiba, cocida', [['1 taza', 'cup, flaked and pieces']]],
    // Platillos y presentaciones de FNDDS.
    [2706322, 'tilapia-empanizada', 'Filete de tilapia empanizado, frito', [['1 filete', '1 small/regular fillet']]],
    [2706364, 'camaron-empanizado', 'Camarones empanizados, fritos', [['1 camarón grande', '1 large/jumbo shrimp'], ['1 taza', '1 cup']]],
    [2706463, 'ceviche', 'Ceviche de pescado', [['1 taza', '1 cup']]],
    [2706449, 'coctel-camaron', 'Coctel de camarón', [['1 taza', '1 cup']]],
    [2706828, 'ensalada-atun', 'Ensalada de atún con mayonesa', [['1 taza', '1 cup']]],
  ],
  'Huevo y lácteos': [
    [171287, 'huevo-entero-crudo', 'Huevo entero, crudo', [['1 pieza mediana', 'medium'], ['1 pieza grande', 'large']]],
    [172183, 'clara-huevo-cruda', 'Clara de huevo, cruda', [['1 clara grande', 'large'], TAZA]],
    [2707170, 'clara-huevo-cocida', 'Clara de huevo, cocida o a la plancha sin grasa', [['1 clara', '1 egg white'], ['1 taza', '1 cup']]],
    [172184, 'yema-huevo-cruda', 'Yema de huevo, cruda', [['1 yema grande', 'large']]],
    [172187, 'huevo-revuelto', 'Huevo revuelto, preparado', [['1 huevo grande', 'large'], TAZA]],
    [172186, 'huevo-pochado', 'Huevo cocido o pochado', [['1 huevo grande', 'large']]],
    [746782, 'leche-entera', 'Leche entera (3.25% grasa)', [TAZA]],
    [746778, 'leche-semidescremada', 'Leche semidescremada (2% grasa)', [TAZA]],
    [746772, 'leche-light', 'Leche baja en grasa (1%)', [TAZA]],
    [746776, 'leche-descremada', 'Leche descremada', [TAZA]],
    [170879, 'leche-chocolate', 'Leche entera sabor chocolate', [TAZA]],
    [171276, 'leche-evaporada', 'Leche evaporada, enlatada', [['1/2 taza', 'cup', 0.5]]],
    [171275, 'leche-condensada', 'Leche condensada azucarada', [TAZA]],
    [170877, 'leche-polvo-descremada', 'Leche descremada en polvo', [['1/4 taza', 'cup', 0.25]]],
    [2259794, 'yogur-griego-entero', 'Yogur griego natural entero', []],
    [170894, 'yogur-griego-descremado', 'Yogur griego natural sin grasa', [['1 envase', 'container']]],
    [170903, 'yogur-griego-bajo-grasa', 'Yogur griego natural bajo en grasa', [['1 envase', 'container (7 oz)']]],
    [171284, 'yogur-natural-entero', 'Yogur natural entero', [['1 taza', 'cup (8 fl oz)']]],
    [170886, 'yogur-natural-bajo-grasa', 'Yogur natural bajo en grasa', [['1 taza', 'cup (8 fl oz)']]],
    [2647442, 'queso-fresco', 'Queso fresco', []],
    [173435, 'queso-cabra', 'Queso de cabra suave', [['1 onza', 'oz']]],
    [2647443, 'queso-cotija', 'Queso cotija', []],
    [2647441, 'queso-oaxaca', 'Queso Oaxaca', []],
    [328841, 'queso-cottage-2', 'Queso cottage 2% grasa', [TAZA]],
    [746766, 'queso-ricotta', 'Queso ricotta (tipo requesón), entero', [['1/2 taza', 'cup', 0.5]]],
    [328637, 'queso-cheddar', 'Queso cheddar', []],
    [329370, 'queso-mozzarella-light', 'Queso mozzarella semidescremado', [TAZA]],
    [325198, 'queso-amarillo', 'Queso amarillo tipo americano', [['1 rebanada', 'slice']]],
    [325036, 'queso-parmesano', 'Queso parmesano rallado', [['1 cucharada', 'tablespoon']]],
    [2346387, 'crema-acida', 'Crema ácida entera', []],
    // Platillos y presentaciones de FNDDS.
    [2707158, 'huevo-estrellado', 'Huevo estrellado, frito en aceite', [['1 pieza', '1 egg']]],
    [2707215, 'huevo-carne', 'Huevo revuelto con jamón, chorizo o machaca', [['1 huevo', '1 egg'], ['1 taza', '1 cup']]],
    [2707231, 'huevo-mexicana', 'Huevo a la mexicana', [['1 huevo', '1 egg'], ['1 taza', '1 cup']]],
    [2707191, 'huevos-rancheros', 'Huevos rancheros', [['1 huevo con tortilla', '1 egg'], ['1 taza', '1 cup']]],
    [2705442, 'yogur-bebible', 'Yogur para beber', [['1 botella', '1 bottle'], ['1 taza', '1 cup']]],
    [2705427, 'yogur-fruta', 'Yogur con fruta, bajo en grasa', [['1 envase', '1 container, NFS'], ['1 taza', '1 cup']]],
  ],
  Leguminosas: [
    [173735, 'frijol-negro-cocido', 'Frijoles negros, cocidos sin sal', [TAZA]],
    [2644285, 'frijol-negro-lata', 'Frijoles negros de lata, escurridos y enjuagados', []],
    [2644292, 'frijol-pinto-lata', 'Frijoles pintos de lata, escurridos y enjuagados', []],
    [173752, 'frijol-amarillo-cocido', 'Frijoles peruanos (amarillos), cocidos sin sal', [TAZA]],
    [173740, 'frijol-rojo-cocido', 'Frijoles rojos, cocidos sin sal', [TAZA]],
    [173746, 'frijol-blanco-cocido', 'Frijoles blancos (alubias), cocidos sin sal', [TAZA]],
    [172438, 'frijol-refrito-lata', 'Frijoles refritos de lata, estilo tradicional', [TAZA]],
    [172421, 'lenteja-cocida', 'Lentejas, cocidas sin sal', [TAZA, CDA]],
    [172420, 'lenteja-cruda', 'Lentejas, crudas (secas)', [TAZA]],
    [173757, 'garbanzo-cocido', 'Garbanzos, cocidos sin sal', [TAZA]],
    [173801, 'garbanzo-lata', 'Garbanzos de lata, escurridos y enjuagados', [['1 taza', 'cup drained, rinsed']]],
    [173753, 'haba-cocida', 'Habas secas, cocidas sin sal', [TAZA]],
    [174271, 'soya-cocida', 'Soya, cocida sin sal', [TAZA]],
    [172475, 'tofu-firme', 'Tofu firme, crudo', [['1/2 taza', 'cup', 0.5]]],
    [174289, 'hummus', 'Hummus comercial', [CDA]],
    // La soya texturizada es esta harina, prensada y seca.
    [174275, 'soya-texturizada-seca', 'Soya texturizada seca (harina de soya desgrasada)', []],
    [174276, 'proteina-soya', 'Proteína de soya aislada en polvo', [['1 medida (1 oz)', 'oz']]],
    [174272, 'tempeh', 'Tempeh', [TAZA]],
    [168411, 'edamame-cocido', 'Edamame, cocido', [TAZA]],
    // Platillos y presentaciones de FNDDS.
    [2707372, 'frijol-guisado', 'Frijoles guisados o refritos con aceite, caseros', [['1 taza', '1 cup']]],
    [2707407, 'frijoles-charros', 'Frijoles charros (con carne)', [['1 taza', '1 cup']]],
  ],
  'Cereales y tubérculos': [
    [168878, 'arroz-blanco-cocido', 'Arroz blanco de grano largo, cocido', [TAZA]],
    [168877, 'arroz-blanco-crudo', 'Arroz blanco de grano largo, crudo', [TAZA]],
    [169704, 'arroz-integral-cocido', 'Arroz integral de grano largo, cocido', [TAZA]],
    [167665, 'arroz-rojo', 'Arroz rojo a la mexicana (de restaurante)', [TAZA]],
    [173904, 'avena-hojuelas', 'Avena en hojuelas, cruda', [TAZA, ['1/3 taza', 'cup', 1 / 3]]],
    [173905, 'avena-cocida', 'Avena cocida en agua', [TAZA]],
    [169737, 'pasta-cocida', 'Pasta, cocida sin sal', [['1 taza de espagueti', 'cup spaghetti not packed']]],
    [169736, 'pasta-cruda', 'Pasta seca, cruda', [['1 taza de coditos', 'cup elbows']]],
    [168910, 'pasta-integral-cocida', 'Pasta integral, cocida', [['1 taza de espagueti', 'cup spaghetti not packed']]],
    [169732, 'fideo-huevo-cocido', 'Tallarines de huevo, cocidos', [TAZA]],
    [168917, 'quinoa-cocida', 'Quinoa, cocida', [TAZA]],
    [170683, 'amaranto-cocido', 'Amaranto en grano, cocido', [TAZA]],
    [2710835, 'harina-maiz-nixtamalizada', 'Harina de maíz nixtamalizado (masa harina), cruda', []],
    [170438, 'papa-cocida-con-cascara', 'Papa cocida con cáscara, pulpa sin sal', [['1 papa (6 cm)', 'potato (2-1/2" dia, sphere)']]],
    [170093, 'papa-horneada', 'Papa horneada con cáscara', [['1 papa mediana', 'potato medium']]],
    [170026, 'papa-cruda', 'Papa cruda con cáscara', []],
    [170493, 'papa-pure', 'Puré de papa casero con leche', [TAZA]],
    [170327, 'papas-fritas', 'Papas a la francesa (cadena de comida rápida)', [['1 porción mediana', 'medium serving']]],
    [168483, 'camote-horneado', 'Camote horneado, sin cáscara', [['1 pieza mediana', 'medium (2" dia, 5" long, raw)'], TAZA]],
    [168484, 'camote-cocido', 'Camote cocido en agua, sin cáscara', [['1 pieza mediana', 'medium']]],
    [169999, 'elote-cocido', 'Elote amarillo, cocido sin sal', [['1 taza de granos', 'cup cut']]],
    [169214, 'elote-lata', 'Granos de elote de lata, escurridos', [TAZA]],
    [169701, 'maiz-pozolero-lata', 'Maíz pozolero, de lata', [TAZA]],
    [168215, 'platano-macho-verde-crudo', 'Plátano macho verde, crudo', [['1 pieza', 'plantain']]],
    [2710817, 'platano-macho-maduro-crudo', 'Plátano macho maduro, crudo', []],
    [174648, 'cereal-hojuelas-maiz', 'Hojuelas de maíz (cereal)', [['1 taza', 'cup (1 NLEA serving)']]],
    [171646, 'granola-casera', 'Granola casera', [TAZA]],
    [167959, 'palomitas-naturales', 'Palomitas de maíz naturales (sin aceite)', [TAZA]],
    // Platillos y presentaciones de FNDDS.
    [2708831, 'espagueti-jitomate', 'Espagueti con salsa de jitomate', [['1 taza', '1 cup']]],
    [2708838, 'espagueti-carne', 'Espagueti con carne y jitomate (boloñesa)', [['1 taza', '1 cup']]],
    [2708856, 'pasta-crema', 'Pasta con crema', [['1 taza', '1 cup']]],
    [2708952, 'arroz-frito', 'Arroz frito estilo chino', [['1 taza', '1 cup']]],
    [2709532, 'ensalada-papa', 'Ensalada de papa con mayonesa', [['1 taza', '1 cup']]],
    [2708383, 'avena-leche', 'Avena cocida con leche', [['1 taza', '1 cup, cooked']]],
    [2709559, 'platano-frito', 'Plátano macho frito', [['1 rebanada', '1 slice'], ['1 taza', '1 cup']]],
    [2709918, 'elote-mantequilla', 'Elote con mantequilla', [['1 elote', '1 regular ear'], ['1 taza', '1 cup']]],
  ],
  'Tortillas y pan': [
    [175036, 'tortilla-maiz-comercial', 'Tortilla de maíz empacada', [['1 pieza', 'tortilla']]],
    [175037, 'tortilla-harina', 'Tortilla de harina de trigo', [['1 pieza', 'tortilla'], ['1 pieza grande (30 cm)', 'tortilla (approx 12" dia)']]],
    [174081, 'tortilla-harina-integral', 'Tortilla de harina integral', [['1 pieza', 'tortilla 1 serving']]],
    [167525, 'tostada-maiz', 'Tostada de maíz', [['1 pieza', 'piece']]],
    [167558, 'totopos', 'Totopos de maíz blanco con sal', []],
    [172795, 'bolillo-frances', 'Panecillo francés (tipo bolillo)', [['1 pieza', 'roll']]],
    [174924, 'pan-blanco', 'Pan de caja blanco', [['1 rebanada', 'slice']]],
    [172688, 'pan-integral', 'Pan de caja integral de trigo', [['1 rebanada', 'slice']]],
    [168013, 'pan-multigrano', 'Pan multigrano', [['1 rebanada', 'slice regular']]],
    [174916, 'pan-arabe-integral', 'Pan árabe integral', [
      ['1 pieza grande', 'pita, large (6-1/2" dia)'],
      ['1 pieza chica', 'pita, small  (4" dia)'],
    ]],
    [172796, 'pan-hamburguesa', 'Pan para hamburguesa o hot dog', [['1 pieza', 'roll 1 serving']]],
    [167935, 'pan-dulce', 'Pan dulce', [['1 rebanada', 'slice (average weight of 1 slice)']]],
    [174987, 'cuernito', 'Cuernito (croissant) de mantequilla', [['1 pieza mediana', 'croissant, medium']]],
    [167926, 'hot-cake', 'Hot cakes congelados, calentados', [['1 pieza', 'pancake']]],
    [172746, 'galletas-saladas', 'Galletas saladas', [['5 piezas', 'crackers', 5]]],
    [171867, 'galletas-marias', 'Galletas Marías', [['5 piezas', 'cookie', 5]]],
  ],
  Frutas: [
    [173944, 'platano', 'Plátano tabasco, crudo', [['1 pieza mediana', 'medium (7" to 7-7/8" long)']]],
    [2710834, 'mango-ataulfo', 'Mango ataúlfo, sin cáscara', []],
    [169910, 'mango', 'Mango, crudo', [['1 taza', 'cup pieces'], ['1 pieza sin hueso', 'fruit without refuse']]],
    [169926, 'papaya', 'Papaya, cruda', [['1 taza en cubos', 'cup 1" pieces'], ['1 pieza chica', 'fruit, small']]],
    [173044, 'guayaba', 'Guayaba, cruda', [['1 pieza', 'fruit, without refuse'], TAZA]],
    [169124, 'pina', 'Piña, cruda', [['1 taza en trozos', 'cup, chunks']]],
    [167765, 'sandia', 'Sandía, cruda', [['1 taza en cubos', 'cup, diced']]],
    [169092, 'melon', 'Melón chino (cantaloupe), crudo', [['1 rebanada grande', 'wedge, large (1/8 of large melon)']]],
    [171688, 'manzana', 'Manzana con cáscara, cruda', [['1 pieza mediana', 'medium (3" dia)']]],
    [169097, 'naranja', 'Naranja, cruda', [['1 pieza chica', 'small (2-3/8" dia)']]],
    [169105, 'mandarina', 'Mandarina, cruda', [['1 pieza mediana', 'medium (2-1/2" dia)']]],
    [168155, 'limon', 'Limón verde, crudo', [['1 pieza', 'fruit (2" dia)']]],
    [174683, 'uva', 'Uvas, crudas', [TAZA, ['10 piezas', 'grapes', 10]]],
    [167762, 'fresa', 'Fresas, crudas', [['1 taza rebanadas', 'cup, sliced'], ['1 pieza mediana', 'medium (1-1/4" dia)']]],
    [171711, 'mora-azul', 'Moras azules (arándano azul, blueberry), crudas', [TAZA, ['10 piezas', 'berries', 10]]],
    [167755, 'frambuesa', 'Frambuesas, crudas', [TAZA, ['10 piezas', 'raspberries', 10]]],
    [173946, 'zarzamora', 'Zarzamoras, crudas', [TAZA]],
    [171719, 'cereza', 'Cerezas, crudas', [['1 taza sin hueso', 'cup, without pits'], ['10 piezas', 'cherry', 10]]],
    [169118, 'pera', 'Pera, cruda', [['1 pieza mediana', 'medium']]],
    [169928, 'durazno', 'Durazno, crudo', [['1 pieza chica', 'small (2-1/2" dia)']]],
    [168153, 'kiwi', 'Kiwi verde, crudo', [['1 pieza', 'fruit (2" dia)']]],
    [167750, 'tuna', 'Tuna (fruta del nopal), cruda', [['1 pieza', 'fruit without refuse']]],
    [167760, 'mamey', 'Mamey, crudo', [['1 taza en trozos', 'cup 1" pieces']]],
    [167763, 'tamarindo', 'Tamarindo, pulpa', [['1 taza de pulpa', 'cup, pulp']]],
    [170169, 'coco-fresco', 'Coco fresco, pulpa', [['1 taza rallado', 'cup, shredded']]],
    [168165, 'pasas', 'Pasas', [['1 cajita (14 g)', 'miniature box (.5 oz)']]],
  ],
  Verduras: [
    [169388, 'nopal-cocido', 'Nopales, cocidos sin sal', [TAZA, ['1 penca', 'pad']]],
    [168571, 'nopal-crudo', 'Nopales, crudos', [['1 taza rebanados', 'cup, sliced']]],
    [170457, 'jitomate', 'Jitomate rojo, crudo', [['1 pieza mediana', 'medium whole (2-3/5" dia)']]],
    [168566, 'tomate-verde', 'Tomate verde (tomatillo), crudo', [['1 pieza mediana', 'medium']]],
    [170054, 'salsa-tomate-lata', 'Puré de tomate (salsa de tomate) de lata', [TAZA]],
    [170000, 'cebolla', 'Cebolla, cruda', [['1 taza picada', 'cup, chopped'], ['1 pieza mediana', 'medium (2-1/2" dia)']]],
    [1104647, 'ajo', 'Ajo, crudo', []],
    [168576, 'chile-jalapeno', 'Chile jalapeño, crudo', [['1 pieza', 'pepper']]],
    [170080, 'chile-jalapeno-lata', 'Chiles jalapeños de lata', [['1 pieza', 'pepper']]],
    [169395, 'chile-serrano', 'Chile serrano, crudo', [['1 pieza', 'pepper']]],
    [169396, 'chile-ancho', 'Chile ancho, seco', [['1 pieza', 'pepper']]],
    [168579, 'chile-pasilla', 'Chile pasilla, seco', [['1 pieza', 'pepper']]],
    [170427, 'pimiento-verde', 'Pimiento morrón verde, crudo', [['1 taza picado', 'cup, chopped']]],
    [170108, 'pimiento-rojo', 'Pimiento morrón rojo, crudo', []],
    [169291, 'calabacita', 'Calabacita, cruda', [['1 pieza mediana', 'medium']]],
    [169292, 'calabacita-cocida', 'Calabacita, cocida sin sal', [['1 taza rebanada', 'cup, sliced']]],
    [170402, 'chayote-crudo', 'Chayote, crudo', [['1 pieza', 'chayote (5-3/4")']]],
    [170403, 'chayote-cocido', 'Chayote, cocido sin sal', [['1 taza en trozos', 'cup (1" pieces)']]],
    [170073, 'jicama', 'Jícama, cruda', [['1 taza rebanadas', 'cup slices']]],
    [169270, 'flor-calabaza', 'Flor de calabaza, cruda', [TAZA]],
    [169274, 'verdolaga', 'Verdolagas, crudas', [TAZA]],
    [169997, 'cilantro', 'Cilantro, crudo', [['1/4 taza', 'cup', 0.25]]],
    [2346388, 'lechuga-bola', 'Lechuga bola (iceberg), cruda', []],
    [2346389, 'lechuga-romana', 'Lechuga romana, cruda', []],
    [168409, 'pepino', 'Pepino con cáscara, crudo', [['1/2 taza rebanadas', 'cup slices', 0.5]]],
    [2258586, 'zanahoria', 'Zanahoria, cruda', []],
    [747447, 'brocoli-crudo', 'Brócoli, crudo', [['1 taza picado', 'cup chopped']]],
    [169967, 'brocoli-cocido', 'Brócoli, cocido sin sal', [['1/2 taza picado', 'cup, chopped', 0.5]]],
    [2685573, 'coliflor', 'Coliflor, cruda', []],
    [2346407, 'col-verde', 'Col (repollo) verde, cruda', []],
    [168462, 'espinaca-cruda', 'Espinaca, cruda', [TAZA]],
    [168463, 'espinaca-cocida', 'Espinaca, cocida sin sal', [TAZA]],
    [169991, 'acelga', 'Acelga, cruda', [TAZA, ['1 hoja', 'leaf']]],
    [169245, 'quelite-cenizo-cocido', 'Quelite cenizo, cocido sin sal', [['1 taza picado', 'cup, chopped']]],
    [169202, 'quintonil-cocido', 'Quintonil (hoja de amaranto), cocido sin sal', [TAZA]],
    [169398, 'epazote', 'Epazote, crudo', [['1 rama', 'sprig']]],
    [169141, 'ejote-cocido', 'Ejotes, cocidos sin sal', [TAZA]],
    [170420, 'chicharo-cocido', 'Chícharo verde, cocido sin sal', [TAZA]],
    [169251, 'champinon', 'Champiñones, crudos', [['1 taza rebanados', 'cup, pieces or slices']]],
    [2685576, 'betabel', 'Betabel, crudo', []],
    [2346405, 'apio', 'Apio, crudo', []],
    [168389, 'esparrago', 'Espárragos, crudos', [TAZA]],
    [168448, 'calabaza-castilla', 'Calabaza de Castilla, cruda', [['1 taza en cubos', 'cup (1" cubes)']]],
  ],
  'Grasas y semillas': [
    [171705, 'aguacate', 'Aguacate, crudo', [['1 taza rebanado', 'cup, sliced']]],
    [171706, 'aguacate-hass', 'Aguacate tipo Hass (California)', [['1 pieza sin cáscara ni hueso', 'fruit, without skin and seed']]],
    [172430, 'cacahuate-crudo', 'Cacahuate crudo', [TAZA]],
    [173806, 'cacahuate-tostado-sin-sal', 'Cacahuate tostado sin sal', [TAZA]],
    [174262, 'cacahuate-tostado-salado', 'Cacahuate tostado con sal', []],
    [172470, 'crema-cacahuate', 'Crema de cacahuate suave sin sal', [['2 cucharadas', 'tbsp', 2]]],
    [2346393, 'almendra-cruda', 'Almendra entera, cruda', []],
    [323294, 'almendra-tostada', 'Almendra tostada en seco con sal', [['1 taza', 'cup whole']]],
    [170187, 'nuez-castilla', 'Nuez de Castilla', [['1 taza picada', 'cup, chopped']]],
    [2515374, 'nuez-india', 'Nuez de la India, cruda', []],
    [2515379, 'pistache', 'Pistache, crudo', []],
    [170556, 'pepita-calabaza', 'Pepitas de calabaza peladas, secas', [TAZA]],
    [170562, 'semilla-girasol', 'Semillas de girasol peladas, secas', [TAZA]],
    [170150, 'ajonjoli', 'Ajonjolí entero, seco', [CDA]],
    [170554, 'chia', 'Semillas de chía, secas', []],
    [169414, 'linaza', 'Linaza', [['1 cucharada molida', 'tbsp, ground']]],
    [171413, 'aceite-oliva', 'Aceite de oliva', [['1 cucharada', 'tablespoon'], CDTA]],
    [172336, 'aceite-canola', 'Aceite de canola', [CDA, CDTA]],
    [171029, 'aceite-maiz', 'Aceite de maíz', [CDA, CDTA]],
    [173573, 'aceite-aguacate', 'Aceite de aguacate', [CDA, CDTA]],
    [330458, 'aceite-coco', 'Aceite de coco', [['1 cucharada', 'tablespoon liquid oil']]],
    [171401, 'manteca-cerdo', 'Manteca de cerdo', [CDA]],
    [173410, 'mantequilla', 'Mantequilla con sal', [CDA]],
    [171009, 'mayonesa', 'Mayonesa', [CDA]],
    [169094, 'aceituna-negra', 'Aceitunas negras de lata', [['1 pieza grande', 'large']]],
  ],
  Bebidas: [
    [171890, 'cafe-americano', 'Café preparado, sin azúcar', [['1 taza', 'cup (8 fl oz)']]],
    [173647, 'agua', 'Agua natural', [['1 taza', 'serving 8 fl oz']]],
    [174852, 'refresco-cola', 'Refresco de cola', [['1 lata (355 ml)', 'can or bottle (12 fl oz)']]],
    [175099, 'refresco-cola-light', 'Refresco de cola sin azúcar', []],
    [174854, 'refresco-naranja', 'Refresco de naranja', [['1 lata (355 ml)', 'can or bottle (12 fl oz)']]],
    [173660, 'bebida-deportiva', 'Bebida deportiva (Gatorade)', [['1 botella', 'bottle']]],
    [171937, 'bebida-energetica', 'Bebida energética (Rockstar)', [['1 lata', 'can']]],
    [171941, 'agua-horchata', 'Agua de horchata', [TAZA]],
    [169098, 'jugo-naranja', 'Jugo de naranja natural', [TAZA]],
    [167771, 'jugo-manzana', 'Jugo de manzana embotellado', [TAZA]],
    [170174, 'agua-coco', 'Agua de coco', [TAZA]],
    [168156, 'jugo-limon', 'Jugo de limón verde', [['1 limón', 'lime yields']]],
    [1999630, 'leche-soya', 'Bebida de soya sin azúcar', []],
    [174832, 'leche-almendra', 'Bebida de almendra sin azúcar', [TAZA]],
    [168746, 'cerveza', 'Cerveza regular', [['1 lata', 'can']]],
    [168749, 'cerveza-light', 'Cerveza light', [['1 lata o botella (355 ml)', 'can or bottle (12 fl oz)']]],
    [173190, 'vino-tinto', 'Vino tinto de mesa', [['1 copa', 'serving (5 fl oz)']]],
    [174815, 'destilado', 'Destilado 40° (ron, vodka, ginebra, whisky)', [['1 caballito (44 ml)', 'jigger (1.5 fl oz)']]],
    [173180, 'proteina-suero', 'Proteína de suero en polvo', [['1 medida (1/3 taza)', 'cup', 0.33]]],
    // Platillos y presentaciones de FNDDS.
    [2710384, 'cafe-leche', 'Café con leche', [['1 taza', '1 cup (8 fl oz)']]],
    [2710386, 'latte', 'Café latte', [['1 vaso chico', '1 small'], ['1 vaso mediano', '1 medium']]],
    [2710472, 'capuchino', 'Capuchino', [['1 vaso chico', '1 small'], ['1 vaso mediano', '1 medium']]],
    [2710401, 'frappe', 'Frappé de café con crema batida', [['1 vaso chico', '1 small'], ['1 vaso mediano', '1 medium']]],
    [2710490, 'te', 'Té sin azúcar', [['1 taza', '1 cup']]],
    [2710527, 'te-embotellado', 'Té helado embotellado, con azúcar', [['1 botella', '1 can or bottle (20 fl oz)'], ['1 vaso', '1 fl oz (NFS)', 8]]],
    [2710570, 'agua-fresca', 'Agua fresca de fruta, con azúcar', [['1 vaso', '1 fl oz (NFS)', 8]]],
    [2705512, 'licuado', 'Licuado de fruta con leche', [['1 vaso', '1 fl oz', 12], ['1 taza', '1 cup']]],
    [2705515, 'licuado-proteina', 'Licuado de fruta con leche y proteína', [['1 vaso', '1 fl oz', 12], ['1 taza', '1 cup']]],
    [2710607, 'atole', 'Atole', [['1 taza', '1 cup']]],
    [2710608, 'champurrado', 'Champurrado (atole de chocolate)', [['1 taza', '1 cup']]],
    [2710605, 'atole-avena', 'Atole de avena', [['1 taza', '1 cup']]],
    [2705472, 'chocolate-caliente', 'Chocolate caliente', [['1 taza', '1 cup']]],
    [2705504, 'malteada', 'Malteada', [['1 vaso', '1 milkshake (10 fl oz)']]],
    [2710641, 'michelada', 'Michelada', [['1 vaso', '1 drink']]],
    [2710638, 'margarita', 'Margarita', [['1 copa', '1 drink']]],
    [2710726, 'bebida-proteina', 'Bebida de proteína lista para tomar', [['1 botella chica', '1 bottle (14 fl oz) Myoplex'], ['1 taza', '1 cup']]],
  ],
  Dulces: [
    [746784, 'azucar', 'Azúcar blanca', [['1 cucharadita', 'teaspoon'], TAZA]],
    [168833, 'azucar-morena', 'Azúcar morena', [['1 cucharadita', 'tsp packed']]],
    [169640, 'miel', 'Miel de abeja', [CDA]],
    [169661, 'jarabe-maple', 'Jarabe de maple', [CDA]],
    [167587, 'chocolate-leche', 'Chocolate con leche', [['1 barra (44 g)', 'bar (1.55 oz)']]],
    [170273, 'chocolate-amargo', 'Chocolate amargo (70-85% cacao)', []],
    [169593, 'cocoa', 'Cocoa en polvo sin azúcar', [CDA]],
    [168000, 'crema-avellana', 'Crema de avellana con chocolate', [['2 cucharadas', 'serving 2 TBSP']]],
    [167575, 'helado-vainilla', 'Helado de vainilla', [['1/2 taza', 'serving 1/2 cup']]],
    [167574, 'flan', 'Flan casero', [['1/2 taza', 'cup', 0.5]]],
    [169596, 'gelatina', 'Gelatina preparada', [['1/2 taza', 'cup', 0.5]]],
    [168063, 'arroz-con-leche', 'Arroz con leche', [TAZA]],
    [167542, 'barra-granola', 'Barra de granola', [['1 pieza', 'bar (1 oz)']]],
    [167937, 'panque', 'Panqué casero empacado', [['1 rebanada', 'slice']]],
    [169677, 'papas-bolsa', 'Papas fritas de bolsa con sal', []],
    // Platillos y presentaciones de FNDDS.
    [2708072, 'dona', 'Dona', [['1 pieza', '1 doughnut']]],
    [2708070, 'churro', 'Churro', [['1 pieza', '1 regular']]],
    [2707889, 'tres-leches', 'Pastel de tres leches', [['1 rebanada', '1 piece/slice, any size']]],
    [2707866, 'pastel-chocolate', 'Pastel de chocolate', [['1 rebanada', '1 regular or small piece/slice, 1 layer cake']]],
    [2707904, 'brownie', 'Brownie', [['1 pieza', '1 medium']]],
    [2707910, 'galleta-chispas', 'Galleta con chispas de chocolate', [['1 pieza', '1 medium'], ['1 pieza chica', '1 small']]],
    [2707970, 'galleta-mantequilla', 'Galleta de mantequilla', [['1 pieza chica', '1 2-1/4" dia (include Snickerdoodles)']]],
    [2710319, 'paleta-hielo', 'Paleta de hielo', [['1 pieza', '1 single stick']]],
    [2705645, 'cono-helado', 'Cono de helado', [['1 cono', '1 cone']]],
    [2708331, 'pan-frances', 'Pan francés', [['1 rebanada', '1 slice, any size']]],
    [2708341, 'crepa', 'Crepa', [['1 pieza', '1 crepe, any size']]],
  ],
  Preparados: [
    [168067, 'tamal-cerdo', 'Tamal de cerdo', [['1 pieza', 'piece']]],
    [167664, 'tamal-elote', 'Tamal de elote', [['1 pieza', 'piece']]],
    [169856, 'tamal-queso', 'Tamal de queso (de restaurante)', [['1 pieza', 'tamale']]],
    [167658, 'taco-res', 'Taco suave de res molida con queso y lechuga', [['1 pieza', 'taco']]],
    [169035, 'quesadilla', 'Quesadilla de queso (de restaurante)', [['1 pieza grande', 'quesadilla 8-10 inch diameter']]],
    [169855, 'enchilada-queso', 'Enchiladas de queso (de restaurante)', []],
    [167666, 'frijol-refrito-restaurante', 'Frijoles refritos de restaurante mexicano', [TAZA]],
    [168064, 'arroz-frijol-negro', 'Arroz con frijoles negros', [TAZA]],
    [168069, 'sopa-panza', 'Sopa de panza (tipo menudo)', [TAZA]],
    [167660, 'empanada-res', 'Empanada de res', [['1 pieza', 'piece']]],
    [174524, 'salsa-roja', 'Salsa roja envasada', [['2 cucharadas', 'tbsp', 2]]],
    [171824, 'salsa-verde', 'Salsa verde envasada', [['2 cucharadas', 'Tbsp', 2]]],
    [174527, 'salsa-picante', 'Salsa picante embotellada', [CDTA]],
    [168556, 'catsup', 'Catsup', [CDA]],
    [172234, 'mostaza', 'Mostaza', [['1 cucharadita', 'tsp or 1 packet']]],
    [170317, 'pizza-queso', 'Pizza de queso congelada, horneada', []],
    // Platillos y presentaciones de FNDDS.
    // El taco de taquería pesa entre el chico y el mediano de USDA: dos
    // tortillas de 12 g, unos 35 g de carne, cebolla y salsa.
    [2708530, 'taco-carne', 'Taco de carne (pastor, bistec, suadero)', [['1 taco de taquería', '1 miniature', 1.5], ['1 taco mediano', '1 small/regular'], ['1 taco grande', '1 large']]],
    [2708519, 'taco-pollo', 'Taco de pollo con queso', [['1 taco', '1 small/regular'], ['1 taco chico', '1 miniature']]],
    [2708529, 'taco-pescado', 'Taco de pescado empanizado', [['1 taco', '1 small/regular']]],
    [2708532, 'taco-frijol', 'Taco de frijoles', [['1 taco de taquería', '1 miniature', 1.5], ['1 taco mediano', '1 small/regular']]],
    [2708524, 'gringa', 'Gringa (cerdo y queso en tortilla de harina)', [['1 pieza', '1 large'], ['1 pieza chica', '1 small/regular']]],
    [2708600, 'flauta-res', 'Taco dorado o flauta de res', [['1 taco dorado', '1 small/regular taquito'], ['1 flauta', '1 flauta, any size']]],
    [2708601, 'flauta-pollo', 'Taco dorado o flauta de pollo', [['1 taco dorado', '1 small/regular taquito'], ['1 flauta', '1 flauta, any size']]],
    [2708599, 'flauta-queso', 'Taco dorado o flauta de queso', [['1 taco dorado', '1 small/regular taquito'], ['1 flauta', '1 flauta, any size']]],
    [2708593, 'quesadilla-pollo', 'Quesadilla de pollo con queso', [['1 pieza doblada', '1 half circle'], ['1 de dos tortillas', '1 full circle']]],
    [2708592, 'quesadilla-carne', 'Quesadilla de carne con queso', [['1 pieza doblada', '1 half circle'], ['1 de dos tortillas', '1 full circle']]],
    [2708594, 'quesadilla-verdura', 'Quesadilla de champiñones, flor o rajas con queso', [['1 pieza doblada', '1 half circle'], ['1 de dos tortillas', '1 full circle']]],
    [2708586, 'gordita-carne', 'Gordita o sope de carne con frijoles', [['1 pieza', '1 item, any size']]],
    [2708584, 'gordita-frijol', 'Gordita o sope de frijoles', [['1 pieza', '1 item, any size']]],
    [2708583, 'gordita-queso', 'Gordita o sope de queso', [['1 pieza', '1 item, any size']]],
    [2708552, 'burrito-carne', 'Burrito de carne con frijoles', [['1 pieza', '1 small/regular'], ['1 pieza chica', '1 miniature'], ['1 pieza grande', '1 large']]],
    [2708547, 'burrito-frijol', 'Burrito de frijoles', [['1 pieza', '1 small/regular'], ['1 pieza chica', '1 miniature']]],
    [2707343, 'burrito-huevo', 'Burrito de huevo', [['1 pieza', '1 item, any size']]],
    [2708568, 'enchilada-pollo', 'Enchiladas de pollo', [['1 enchilada', '1 enchilada, any size']]],
    [2708573, 'tamal-pollo', 'Tamal de pollo', [['1 tamal', '1 item, any size']]],
    [2708574, 'tamal-rajas', 'Tamal de rajas o verduras, sin carne', [['1 tamal', '1 item, any size']]],
    [2708038, 'tamal-dulce', 'Tamal de dulce', [['1 tamal', '1 tamale', 4]]],
    [2708505, 'chilaquiles', 'Chilaquiles con queso y huevo', [['1 plato', '1 cup', 1.5], ['1 taza', '1 cup']]],
    [2710043, 'chile-relleno-queso', 'Chile relleno de queso', [['1 chile', '1 chili']]],
    [2710044, 'chile-relleno-carne', 'Chile relleno de carne y queso', [['1 chile', '1 chili']]],
    [2707129, 'pozole', 'Pozole de pollo', [['1 plato', '1 cup', 2], ['1 taza', '1 cup']]],
    [2707128, 'caldo-res', 'Caldo de res con verduras', [['1 plato', '1 cup', 2], ['1 taza', '1 cup']]],
    [2707135, 'caldo-pollo', 'Caldo de pollo con verduras', [['1 plato', '1 cup', 2], ['1 taza', '1 cup']]],
    [2709161, 'sopa-fideo', 'Sopa de fideo', [['1 plato', '1 cup', 1.5], ['1 taza', '1 cup']]],
    [2707462, 'sopa-lenteja', 'Sopa de lentejas', [['1 plato', '1 cup', 1.5], ['1 taza', '1 cup']]],
    [2710111, 'sopa-verdura', 'Sopa de verduras', [['1 plato', '1 cup', 1.5], ['1 taza', '1 cup']]],
    [2710109, 'crema-verdura', 'Crema de verduras', [['1 plato', '1 cup', 1.5], ['1 taza', '1 cup']]],
    [2709152, 'sopa-instantanea', 'Sopa instantánea de fideos', [['1 envase', '1 individual container'], ['1 taza', '1 cup']]],
    [2706965, 'sandwich-jamon', 'Sándwich de jamón y queso', [['1 sándwich', '1 regular']]],
    [2707000, 'sandwich-pollo', 'Sándwich de pollo empanizado', [['1 sándwich', '1 sandwich, any size']]],
    [2706969, 'torta-jamon', 'Torta de jamón y queso', [['1 torta', '1 regular or 6" submarine']]],
    [2706973, 'torta-cubana', 'Torta de cerdo, jamón y queso (cubana)', [['1 torta', '1 sandwich, any size', 1.5]]],
    [2706888, 'hamburguesa-queso', 'Hamburguesa con queso', [['1 pieza', '1 cheeseburger']]],
    [2707056, 'hot-dog', 'Hot dog con pan', [['1 pieza', '1 sandwich']]],
    [2708616, 'pizza-queso-restaurante', 'Pizza de queso, de restaurante', [['1 rebanada', '1 piece, NFS'], ['1 rebanada chica', '1 piece, small pizza']]],
    [2708640, 'pizza-pepperoni', 'Pizza de pepperoni, de restaurante', [['1 rebanada', '1 piece, NFS'], ['1 rebanada chica', '1 piece, small pizza']]],
    [2708651, 'pizza-carnes', 'Pizza de carnes, de restaurante', [['1 rebanada', '1 piece, NFS'], ['1 rebanada chica', '1 piece, small pizza']]],
    [2708753, 'lasana', 'Lasaña con carne', [['1 rebanada', '1 piece (1/6 of 8" square, approx 2-1/2" x 4")']]],
    [2708961, 'sushi', 'Sushi en rollo (California)', [['1 pieza', '1 piece'], ['1 rollo de 8 piezas', '1 piece', 8]]],
    [2708577, 'nachos', 'Nachos con queso', [['1 orden', '1 order']]],
    [2709307, 'guacamole', 'Guacamole', [['1 cucharada', '1 tablespoon']]],
    [2709737, 'pico-gallo', 'Pico de gallo', [['1 cucharada', '1 cup', 0.0625], ['1 taza', '1 cup']]],
    [2707151, 'mole', 'Mole, solo la salsa', [['1 cucharada', '1 tablespoon']]],
    [2708101, 'barra-cereal', 'Barra de cereal', [['1 barra', '1 bar']]],
    [2708124, 'barra-proteina', 'Barra de proteína', [['1 barra', '1 bar']]],
  ],
};

// Medidas caseras tomadas de otro alimento de USDA, para los que no traen la
// suya o traen solo la de Estados Unidos (un «steak» de 277 g no es un bistec).
// slug: [fdcId de donde sale el peso, porciones].
const TIRAS = ['1 taza en tiras', '1 cup'];
const DESHEBRADA = ['1 taza deshebrada', '1 cup'];
const BISTEC = ['1 bistec delgado', '1 thin'];
const puno = (text) => ['1 puño', text];

export const BORROWED = {
  // Al final: «con zarzamoras» es un puño, no una.
  'zarzamora': [2709273, [['1 pieza', '1 blackberry']], 'last'],
  'res-sirloin-magro-asado': [2705824, [BISTEC, TIRAS]],
  'res-arrachera-inside-asada': [2705824, [BISTEC, TIRAS]],
  'res-falda-asado': [2705824, [BISTEC, TIRAS]],
  'res-pulpa-bola-asada': [2705824, [BISTEC, TIRAS]],
  'res-new-york-asado': [2705824, [['1 corte mediano', '1 regular'], TIRAS]],
  'res-filete-asado': [2705824, [['1 corte mediano', '1 regular'], TIRAS]],
  'res-cuete-horneado': [2705848, [['1 rebanada', '1 regular/thin slice'], ['1 taza', '1 cup']]],
  'res-pecho-cocido': [2705848, [DESHEBRADA]],
  'res-diezmillo-cocido': [2705848, [DESHEBRADA]],
  'res-chambarete-cocido': [2705848, [DESHEBRADA]],
  'res-molida-80-cocida': [2705854, [['1 taza', '1 cup']]],
  'res-molida-90-cocida': [2705854, [['1 taza', '1 cup']]],
  'res-panza-cocida': [2706162, [['1 taza', '1 cup']]],
  'cerdo-filete-horneado': [2705882, [['1 rebanada', '1 regular/thin slice'], ['1 taza', '1 cup']]],
  'cerdo-lomo-asado': [2705882, [['1 rebanada', '1 regular/thin slice'], ['1 taza', '1 cup']]],
  'cerdo-costilla-cocida': [2705893, [['1 costilla', '1 rib (yield after cooking, bone removed)']]],
  'cerdo-molido-cocido': [2705854, [['1 taza', '1 cup']]],
  chicharron: [2705902, [['1 taza', '1 cup'], ['1 bolsa chica', '1 small single serving bag']]],
  'jamon-pavo': [2706206, [['1 rebanada', '1 slice, NFS']]],
  'pollo-pechuga-sin-piel-asada': [2705956, [['1 pechuga mediana', '1 medium breast']]],
  'pollo-pechuga-sin-piel-cocida': [2705956, [['1 pechuga mediana', '1 medium breast']]],
  'pollo-molido-cocido': [2705854, [['1 taza', '1 cup']]],
  'pavo-molido-cocido': [2705854, [['1 taza', '1 cup']]],
  'pavo-pechuga-asada': [2706105, [['1 rebanada', '1 medium slice'], ['1 taza', '1 cup, cooked, diced']]],
  // La lata mexicana de 140 g deja unos 100 g de atún escurrido.
  'atun-agua-lata': [2706311, [['1 lata (140 g)', '1 standard can', 0.87]]],
  'atun-aceite-lata': [2706311, [['1 lata (140 g)', '1 standard can', 0.87]]],
  'atun-fresco-cocido': [2706322, [['1 filete', '1 small/regular fillet']]],
  'camaron-cocido': [2706363, [['1 taza', '1 cup']]],
  'pulpo-cocido': [2706331, [['1 taza', '1 cup']]],
  'yogur-griego-entero': [2705422, [['1 envase', '1 container, NFS'], ['1 taza', '1 cup']]],
  'queso-fresco': [2705745, [['1 rebanada', '1 oz'], ['1 taza desmoronado', '1 cup']]],
  'queso-oaxaca': [2705744, [['1 puño deshebrado', '1 cup, shredded', 0.25], ['1 taza deshebrado', '1 cup, shredded']]],
  'queso-cotija': [2705743, [['1 cucharada', '1 cup, crumbled', 0.0625]]],
  'queso-cheddar': [2705709, [['1 rebanada', '1 slice'], ['1 taza rallado', '1 cup, shredded']]],
  'crema-acida': [2705614, [['1 cucharada', '1 tablespoon']]],
  'frijol-negro-lata': [2707363, [['1 taza', '1 cup']]],
  'frijol-pinto-lata': [2707363, [['1 taza', '1 cup']]],
  'papa-cruda': [2709395, [['1 papa mediana', '1 medium']]],
  'platano-macho-maduro-crudo': [2709560, [['1 pieza', '1 whole']]],
  totopos: [2708202, [['1 taza', '1 cup'], ['1 bolsa chica', '1 small single serving bag']]],
  'mango-ataulfo': [2709242, [['1 taza', '1 cup']]],
  ajo: [2709786, [['1 diente', '1 clove']]],
  'pimiento-rojo': [2709801, [['1 pieza', '1 regular'], ['1 taza', '1 cup']]],
  'lechuga-bola': [2709789, [['1 taza', '1 cup'], ['1 hoja', '1 leaf']]],
  'lechuga-romana': [2709590, [['1 taza', '1 cup'], ['1 hoja', '1 leaf']]],
  zanahoria: [2709660, [['1 pieza', '1 regular carrot'], ['1 taza', '1 cup']]],
  coliflor: [2709777, [['1 taza', '1 cup']]],
  'col-verde': [2709773, [['1 taza', '1 cup']]],
  betabel: [2709770, [['1 pieza', '1 whole'], ['1 taza', '1 cup']]],
  apio: [2709778, [['1 tallo', '1 stalk'], ['1 taza', '1 cup']]],
  'cacahuate-tostado-salado': [2707515, [puno('1 oz, without shell, NS as to form')]],
  'cacahuate-tostado-sin-sal': [2707515, [puno('1 oz, without shell, NS as to form')]],
  'almendra-cruda': [2707486, [puno('1 oz'), ['1 taza', '1 cup']]],
  'almendra-tostada': [2707486, [puno('1 oz')]],
  'nuez-castilla': [2707486, [puno('1 oz')]],
  'nuez-india': [2707494, [puno('1 oz'), ['1 taza', '1 cup']]],
  pistache: [2707527, [puno('1 oz, without shell')]],
  'pepita-calabaza': [2707486, [puno('1 oz')]],
  chia: [2707590, [['1 cucharada', '1 cup', 0.0625]]],
  'refresco-cola-light': [2710542, [['1 lata (355 ml)', '1 can (12 fl oz)'], ['1 botella (600 ml)', '1 bottle (20 fl oz)']]],
  'leche-soya': [2705405, [['1 taza', '1 cup']]],
  'chocolate-amargo': [2710336, [['1 barra', '1 pouch/regular size'], ['1 cuadrito', '1 piece']]],
  'papas-bolsa': [2709421, [['1 bolsa chica', '1 small single serving bag'], ['1 bolsa mediana', '1 medium single serving bag'], ['1 taza', '1 cup']]],
  'enchilada-queso': [2708569, [['1 enchilada', '1 enchilada, any size']]],
  'pizza-queso': [2708612, [['1 rebanada', '1 piece, NFS']]],
};

const round = (value) => Math.round(value * 10) / 10;

const portionKey = (portion) => {
  // FNDDS (platillos) trae la porción ya escrita: «1 cup».
  if (portion.portionDescription) return portion.portionDescription;
  const unit = portion.measureUnit?.name;
  return [unit === 'undetermined' ? '' : unit, portion.modifier]
    .filter(Boolean)
    .join(' ')
    .trim();
};

function weigh(slug, [label, text, factor = 1], food) {
  const matches = (food.foodPortions ?? []).filter((p) => portionKey(p) === text);
  // Con varias medidas iguales, la que USDA pesó en esta misma cantidad.
  const match = matches.find((p) => (p.amount ?? p.value) === factor) ?? matches[0];
  if (!match) {
    const available = (food.foodPortions ?? []).map(portionKey).join(' | ');
    throw new Error(`${slug}: no hay porción «${text}». Hay: ${available}`);
  }
  return { label, grams: round((match.gramWeight / (match.amount ?? match.value ?? 1)) * factor) };
}

export function toFood([fdcId, slug, name, portions], category, food) {
  const amounts = new Map(
    food.foodNutrients
      .filter((row) => row.amount !== undefined)
      .map((row) => [row.nutrient.id, row.amount]),
  );
  const required = (label, ...ids) => {
    const id = ids.find((candidate) => amounts.has(candidate));
    if (id === undefined) throw new Error(`${slug}: USDA no trae ${label}`);
    return amounts.get(id);
  };
  return {
    slug,
    name,
    category,
    serving_g: 100,
    kcal: required('energía', 1008, 2047, 2048),
    protein_g: required('proteína', 1003),
    carbs_g: required('carbohidratos', 1005),
    fat_g: required('grasa', 1004),
    micronutrients: {
      fiber_g: amounts.get(1079) ?? null,
      sugar_g: amounts.get(2000) ?? null,
      sodium_mg: amounts.get(1093) ?? null,
    },
    portions: portions.map((portion) => weigh(slug, portion, food)),
    fdcId,
    fdcDescription: food.description,
  };
}

export function buildFoods(usda) {
  const byId = new Map(usda.map((food) => [food.fdcId, food]));
  const errors = [];
  const rows = [];
  for (const [category, entries] of Object.entries(SELECTION)) {
    for (const entry of entries) {
      try {
        const food = byId.get(entry[0]);
        if (!food) throw new Error(`${entry[1]}: no existe el fdcId ${entry[0]}`);
        const row = toFood(entry, category, food);
        const [sourceId, borrowed, place] = BORROWED[row.slug] ?? [];
        // La medida prestada va primero, salvo que se diga: es la que se usa al hablar.
        if (borrowed) {
          const source = byId.get(sourceId);
          if (!source) throw new Error(`${row.slug}: no existe el fdcId ${sourceId}`);
          row.portions[place === 'last' ? 'push' : 'unshift'](...borrowed.map((portion) => weigh(row.slug, portion, source)));
        }
        rows.push(row);
      } catch (error) {
        errors.push(error.message);
      }
    }
  }
  const slugs = new Set(rows.map((row) => row.slug));
  for (const slug of Object.keys(BORROWED)) {
    if (!slugs.has(slug)) errors.push(`${slug}: pide medidas prestadas y no está en SELECTION`);
  }
  if (errors.length) throw new Error(errors.join('\n'));
  return rows;
}

if (process.argv[1] === import.meta.filename) {
  const source = process.argv[2];
  if (!source) {
    console.error('Uso: node scripts/build-foods.mjs <carpeta con los JSON de USDA>');
    process.exit(1);
  }
  const usda = fs
    .readdirSync(source, { recursive: true })
    .filter((file) => file.endsWith('.json'))
    .sort()
    .flatMap((file) =>
      Object.values(JSON.parse(fs.readFileSync(path.join(source, file), 'utf8'))).flat(),
    );
  const rows = buildFoods(usda);
  const target = path.join(import.meta.dirname, '../data/foods-usda.json');
  fs.writeFileSync(target, `[\n${rows.map((row) => JSON.stringify(row)).join(',\n')}\n]\n`);
  console.log(`Alimentos: ${rows.length}`);
}
