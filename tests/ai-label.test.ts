/** Foto de la etiqueta: de los renglones que copia el modelo a los valores del alimento. */
import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { readLabel, type Label } from '../lib/ai/label';
import { energyMismatch } from '../lib/foods/energy';

const read = (text: string) => readLabel(text)!;
const four = ({ values: { kcal, protein, carbs, fat } }: Label) => [kcal, protein, carbs, fat];

/** Como manda la NOM-051, con la porción al lado. */
const COOKIES = `porción | 3 galletas (30 g)
columnas | por 100 g | por porción
Contenido energético | 510 kcal (2134 kJ) | 153 kcal (640 kJ)
Proteínas | 6.0 g | 1.8 g
Grasas totales | 26 g | 7.8 g
Grasas saturadas | 12 g | 3.6 g
Grasas trans | 0 mg | 0 mg
Hidratos de carbono disponibles | 62 g | 18.6 g
Azúcares | 30 g | 9 g
Azúcares añadidos | 28 g | 8.4 g
Fibra dietética | 4.0 g | 1.2 g
Sodio | 650 mg | 195 mg
Contenido energético por envase | 765 kcal (3201 kJ) | -`;

describe('las etiquetas que hay', () => {
  test('mexicana: la columna de 100 g, sin confundir saturadas, añadidos ni el envase completo', () => {
    expect(read(COOKIES)).toEqual({
      serving_g: 100,
      liquid: false,
      values: { kcal: 510, protein: 6, carbs: 62, fat: 26 },
      micronutrients: { fiber_g: 4, sugar_g: 30, saturated_fat_g: 12, sodium_mg: 650 },
      portions: [{ label: '3 galletas', grams: 30 }],
      doubts: [],
    });
  });

  test('con las columnas al revés, el orden lo dice el encabezado', () => {
    const swapped = COOKIES.split('\n').map((line) => {
      const [name, a, b] = line.split(' | ');
      return b ? [name, b, a].join(' | ') : line;
    }).join('\n');
    expect(four(read(swapped))).toEqual([510, 6, 62, 26]);
    expect(read(swapped).serving_g).toBe(100);
  });

  test('bebida: por 100 ml y con comas decimales', () => {
    const milk = read(`porción | 1 vaso (240 ml)
columnas | Por 100 ml | Por porción de 240 ml
Energía | 46 kcal / 193 kJ | 110 kcal / 462 kJ
Proteína | 3,1 g | 7,4 g
Grasas (Lípidos) | 1,6 g | 3,8 g
de las cuales grasa saturada | 1,0 g | 2,4 g
Carbohidratos (Hidratos de carbono) | 4,8 g | 11,5 g
Azúcares totales | 4,8 g | 11,5 g
Fibra dietética | 0 g | 0 g
Sodio | 44 mg | 106 mg`);
    expect(milk).toMatchObject({ serving_g: 100, doubts: [], portions: [{ label: '1 vaso', grams: 240 }] });
    expect(four(milk)).toEqual([46, 3.1, 4.8, 1.6]);
  });

  test('importada de Estados Unidos: solo trae la porción, y los porcentajes no son gramos', () => {
    const cereal = read(`porción | 2/3 cup (55g)
columnas | Amount per serving | % Daily Value
Calories | 230 | -
Total Fat | 8g | 10%
Saturated Fat | 1g | 5%
Trans Fat | 0g | -
Sodium | 160mg | 7%
Total Carbohydrate | 37g | 13%
Dietary Fiber | 4g | 14%
Total Sugars | 12g | -
Includes Added Sugars | 10g | 20%
Protein | 3g | -`);
    expect(cereal).toEqual({
      serving_g: 55, liquid: false, values: { kcal: 230, protein: 3, carbs: 37, fat: 8 },
      micronutrients: { fiber_g: 4, sugar_g: 12, saturated_fat_g: 1, sodium_mg: 160 }, portions: [], doubts: [],
    });
  });

  test('europea: kJ primero, sal en vez de sodio y kJ con coma de millar', () => {
    const chocolate = read(`porción | ?
columnas | por 100 g
Energía | 2,252 kJ / 539 kcal
Grasas | 30.9 g
de las cuales saturadas | 10.6 g
Hidratos de carbono | 57.5 g
de los cuales azúcares | 56.3 g
Proteínas | 6.3 g
Sal | 0.107 g`);
    expect(four(chocolate)).toEqual([539, 6.3, 57.5, 30.9]);
    expect(chocolate).toMatchObject({ serving_g: 100, portions: [], doubts: [], micronutrients: { sodium_mg: 42.8, sugar_g: 56.3 } });
  });

  test('de una sola porción: la segunda columna es el envase', () => {
    const tuna = read(`porción | 1 lata (85 g)
columnas | Por 100 g | Por envase (85 g)
Contenido energético | 116 kcal (485 kJ) | 99 kcal (412 kJ)
Proteínas | 26 g | 22 g
Grasas totales | 1 g | 0.9 g
Hidratos de carbono disponibles | 0.5 g | 0.4 g
Sodio | 300 mg | 255 mg`);
    expect(tuna).toMatchObject({ serving_g: 100, doubts: [], portions: [{ label: '1 lata', grams: 85 }] });
  });

  test('con las unidades en el nombre y no en los números', () => {
    const bread = read(`porción | 2 rebanadas (54 g)
columnas | 100 g | Porción
Contenido energético kcal (kJ) | 250 (1046) | 135 (565)
Proteínas (g) | 9 | 4.9
Grasas totales (g) | 3.5 | 1.9
Hidratos de carbono disponibles (g) | 45.6 | 24.6
Sodio (mg) | 420 | 227`);
    expect(four(bread)).toEqual([250, 9, 45.6, 3.5]);
    expect(bread).toMatchObject({ doubts: [], micronutrients: { sodium_mg: 420 } });
  });

  test('con totales y disponibles, los disponibles: los totales traen la fibra', () => {
    const bran = read(`columnas | por 100 g
Energía | 300 kcal
Proteínas | 14 g
Grasas totales | 4 g
Carbohidratos totales | 72 g
Fibra dietética | 20 g
Carbohidratos disponibles | 52 g`);
    expect(four(bran)).toEqual([300, 14, 52, 4]);
  });

  test('«menos de 0.5 g» es nada, y lo que no se lee queda vacío', () => {
    const soda = read(`porción | 355 ml
columnas | por 100 ml | por porción
Contenido energético | 42 kcal (176 kJ) | 149 kcal (625 kJ)
Proteínas | <0.5 g | menos de 0.5 g
Grasas totales | 0 g | 0 g
Hidratos de carbono disponibles | ? | ?
Sodio | 4 mg | 14 mg`);
    expect(four(soda)).toEqual([42, 0, null, 0]);
    expect(soda.portions).toEqual([{ label: '1 porción', grams: 355 }]);
  });

  test('si el modelo solo leyó un lado, sale del otro', () => {
    const half = read(COOKIES.replace('6.0 g | 1.8 g', '? | 1.8 g').replace('510 kcal (2134 kJ)', '(2134 kJ)'));
    expect(four(half)).toEqual([510, 6, 62, 26]);
  });
});

describe('formatos de productos reales', () => {
  const seen = (text: string) => {
    const label = read(text);
    return [label.serving_g, label.liquid, ...four(label), label.portions.map(({ label: name, grams }) => `${name} ${grams}`).join(), label.doubts.length];
  };

  test('kcal y kJ en renglones aparte, sin tomar los del envase', () => {
    // Leche: la energía del envase también trae sus kJ en otro renglón.
    expect(seen(`porción | 250 ml
columnas | Por 100 ml | Por porción de 250 ml
Contenido Energético por envase, kcal | 530 | -
kJ | 2 220 | -
Contenido Energético, kcal | 53 | 133
kJ | 222 | 555
Proteínas, g | 2 | 5
Grasas totales, g | 3 | 7,5
Hidratos de carbono disponibles, g | 4,5 | 11,3`)).toEqual([100, true, 53, 2, 4.5, 3, '1 porción 250', 0]);
    // Crema para café: el nombre va solo y los números debajo.
    expect(seen(`porción | 15 ml
columnas | Por 100 g | Por 15 ml
Contenido Energético | - | -
kJ | 880 | 151
kcal | 210 | 36
Proteínas, g | 0,8 | 0,14
Lípidos, g | 8,7 | 1,49
Hidratos de Carbono, g | 32 | 5,49`)[2]).toBe(210);
    expect(seen(`porción | 1 porción (30 g)
columnas | 1 PORCIÓN (30 g) | 1 PORCIÓN CON 1/2 TAZA DE LECHE DESCREMADA
Kilocalorías (kcal) | 112 | 152
Kilojoules (kJ) | 476 | 646
PROTEÍNAS (g) | 1 | 5
GRASAS (lípidos) (g) | 0 | 0
CARBOHIDRATOS DISPONIBLES (hidratos de carbono) (g) | 27 | 33`)).toEqual([30, false, 112, 1, 27, 0, '', 0]);
  });

  test('la columna con leche no se compara, pero dice cuánto es la porción', () => {
    expect(seen(`porción | ?
columnas | Por 100 g de cereal | Por 30 g de cereal con 125 ml de leche descremada
kJ | 1 545 | 654
kcal | 364 | 154
Proteínas, g | 6,7 | 6,4
Grasas totales, g | 2,7 | 0,94
Hidratos de carbono disponibles, g | 78,3 | 30,02`)).toEqual([100, false, 364, 6.7, 78.3, 2.7, '1 porción 30', 0]);
  });

  test('la leche abreviada en el encabezado tampoco es la porción', () => {
    expect(seen(`porción | Por 100 g de cereal | Por 30 g de cereal con 125 ml de leche descremada
columnas | 100 g | 30 g con 125 ml
kcal | 364 | 154
Proteínas, g | 6,7 | 6,4
Grasas totales, g | 2,7 | 0,94
Hidratos de carbono disponibles, g | 78,3 | 30,02`)).toEqual([100, false, 364, 6.7, 78.3, 2.7, '1 porción 30', 0]);
  });

  test('una columna de % VNR «por porción» no es la porción', () => {
    expect(seen(`porción | 250 ml
columnas | 250 ml | VNR por porción 250 ml
Contenido Energético, kJ | 557 | -
kcal | 133 | -
Proteínas, g | 13,5 | -
Lípidos (grasas), g | 5 | -
Hidratos de carbono (carbohidratos), g | 8,4 | -
Calcio, mg | 400 | 44%`)).toEqual([250, true, 133, 13.5, 8.4, 5, '', 0]);
  });

  test('aceite: 15.4 ml son 14 g, y la tabla viene en ml', () => {
    expect(seen(`porción | 15,4 ml (14 g)
columnas | Por 100 ml | Por porción 15,4 ml (14 g)
Contenido energético | 830 kcal (3 400 kJ) | 130 kcal (520 kJ)
Proteínas | 0 g | 0 g
Grasas totales | 92 g | 14 g
Grasas poliinsaturadas | 57 g | 9 g
Grasas monoinsaturadas (Omega 9) | 20 g | 3 g
Hidratos de carbono disponibles | 0 g | 0 g`)).toEqual([100, true, 830, 0, 0, 92, '1 porción 15.4', 0]);
  });

  test('pan: el tamaño viene junto a los 100 g, y dos rebanadas contra una', () => {
    expect(seen(`porción | 100 g | 55,5 g (2 rebanadas)
columnas | 100 g | 55,5 g (2 rebanadas)
Contenido energético | 229 kcal (972 kJ) | 127 kcal (537 kJ)
Grasas Totales (Lípidos) | 1,7 g | 0,9 g
Hidratos de carbono disponibles | 37,4 g | 20,7 g
Proteínas | 16,1 g | 8,9 g`)).toEqual([100, false, 229, 16.1, 37.4, 1.7, '2 rebanadas 55.5', 0]);
    const slices = (fat: string) => seen(`porción | 1 rebanada (42,5 g)
columnas | 1 rebanada (42,5 g) | 2 rebanadas (85 g) | % VNR
Contenido energético | 110 Cal 464 kJ | 219 Cal 927 kJ | -
Grasas (Lípidos) | ${fat} | 3 g | -
Carbohidratos disponibles | 18 g | 36 g | -
Proteínas | 5 g | 10 g | -`);
    expect(slices('1,5 g')).toEqual([42.5, false, 110, 5, 18, 1.5, '', 0]);
    expect(slices('15 g').at(-1)).toBe(1);
  });

  test('porcentajes sin su signo: siguen sin ser gramos', () => {
    const label = read(`porción | 30 g
columnas | 100 g | %VNR por porción
Energía | 510 kcal | 8
Proteínas | 6 g | 4
Grasas totales | 26 g | 12
Hidratos de carbono | 62 g | 6`);
    expect(label).toMatchObject({ serving_g: 100, doubts: [], portions: [{ label: '1 porción', grams: 30 }] });
    expect(four(label)).toEqual([510, 6, 62, 26]);
  });

  test('energía solo en kJ, o los dos en una celda con las unidades en el nombre', () => {
    const only = (row: string) => read(`columnas | 100 g\n${row}\nProteínas | 6 g\nGrasas | 26 g\nHidratos de carbono | 62 g`);
    expect(only('Energía | 2134 kJ')).toMatchObject({ values: { kcal: 510 }, doubts: [] });
    expect(only('Energía (kJ/kcal) | 2134/510')).toMatchObject({ values: { kcal: 510 }, doubts: [] });
    expect(only('Energía (kcal/kJ) | 510/2134')).toMatchObject({ values: { kcal: 510 }, doubts: [] });
  });

  test('un renglón parecido no toma el lugar del que falta, y los miligramos son miligramos', () => {
    const label = read(`columnas | 100 g
Energía | 510 kcal
Calorías de la grasa | 234
Proteínas | 900 mg
Grasas saturadas | 12 g
Grasas totales | ?
Azúcares añadidos | 28 g
Hidratos de carbono | 62 g
Sodio | 0.65 g`);
    expect(four(label)).toEqual([510, 0.9, 62, null]);
    expect(label.doubts).toEqual(['protein']);
    expect(label.micronutrients).toEqual({ saturated_fat_g: 12, sodium_mg: 650 });
  });

  /** Los cuatro de la etiqueta, y cuántas dudas. */
  const TWO = `Contenido energético | 510 kcal (2134 kJ) | 153 kcal (640 kJ)
Proteínas | 6.0 g | 1.8 g
Grasas totales | 26 g | 7.8 g
Hidratos de carbono disponibles | 62 g | 18.6 g`;
  const GOOD = [100, false, 510, 6, 62, 26, '1 porción 30', 0];

  test('un encabezado de más no recorre las columnas', () => {
    for (const head of ['Nutrimento | Por 100 g | Por porción', 'Información nutrimental | 100 g | Porción', '%VNR | Por 100 g | Por porción', 'Valor nutrimental | %VNR | Por 100 g | Por porción', 'Por 100 g | Por porción | % VNR', '? | Por 100 g | Por porción']) {
      expect(seen(`porción | 30 g\ncolumnas | ${head}\n${TWO}`), head).toEqual(GOOD);
    }
    // Una sola de números, como en Estados Unidos, con el % solo en algunos renglones.
    const cereal = seen(`porción | 2/3 cup (55g)
columnas | Nutrient | Amount per serving | % Daily Value
Calories | 230
Total Fat | 8g | 10%
Total Carbohydrate | 37g | 13%
Protein | 3g`);
    expect(cereal).toEqual([55, false, 230, 3, 37, 8, '', 0]);
    // El % que el encabezado no anuncia también sobra.
    expect(seen('porción | 55 g\ncolumnas | Per serving\nCalories | 230\nTotal Fat | 8g | 10%\nTotal Carbohydrate | 37g | 13%\nProtein | 3g')).toEqual(cereal);
  });

  test('con barras a los lados, y con las kcal y los kJ en celdas aparte', () => {
    const table = `porción | 30 g\ncolumnas | Por 100 g | Por porción\n${TWO}`;
    expect(seen(table.replace(/^.*$/gm, '| $& |'))).toEqual(GOOD);
    expect(seen(table.replace('510 kcal (2134 kJ) | 153 kcal (640 kJ)', '510 kcal | 2134 kJ | 153 kcal | 640 kJ'))).toEqual(GOOD);
    expect(seen(table.replace('510 kcal (2134 kJ) | 153 kcal (640 kJ)', '510 | 2134 | 153 | 640'))).toEqual(GOOD);
  });

  test('si no se sabe de qué columna es un número, se marca', () => {
    const table = `porción | 30 g\ncolumnas | Por 100 g | Por porción\n${TWO}`;
    // Falta una celda.
    expect(read(table.replace('6.0 g | 1.8 g', '1.8 g')).doubts).toContain('protein');
    // Falta una celda y el porcentaje viene sin su signo: 7 no son gramos.
    expect(read(`porción | ?\ncolumnas | Por 100 g | % VNR | Por porción\nEnergía | 50 kcal | 3 | 8 kcal\nProteínas | 7 | 0.5 g\nGrasas | 2 g | 4 | 0.3 g\nHidratos de carbono | 5 g | 2 | 0.8 g`).doubts).toEqual(['protein']);
    // Falta un encabezado: podrían ser los de la porción.
    expect(read(`porción | 240 ml\ncolumnas | Por porción\nEnergía | 46 kcal | 110 kcal\nProteínas | 3.1 g | 7.4 g\nGrasas | 1.6 g | 3.8 g\nCarbohidratos | 4.8 g | 11.5 g`).doubts).toHaveLength(4);
  });

  test('la leche que se agrega no es la porción', () => {
    const milk = 'Energía | 112 kcal | 152 kcal\nProteínas | 1 g | 5 g\nGrasas | 0 g | 0 g\nHidratos de carbono | 27 g | 33 g';
    expect(seen(`porción | ?\ncolumnas | Por porción | Con 125 ml de leche descremada\n${milk}`)[0]).toBeNull();
    expect(seen(`porción | 3/4 taza\ncolumnas | Por 100 g | Por 3/4 taza con 125 ml de leche\n${milk}`)[6]).toBe('');
    expect(seen(`porción | 30 g con 125 ml de leche\ncolumnas | Por porción | Con leche\n${milk}`)[0]).toBe(30);
  });

  test('el envase completo no pesa lo que la porción', () => {
    const soda = 'Energía | 252 kcal\nProteínas | 0 g\nGrasas | 0 g\nHidratos de carbono | 63 g';
    expect(seen(`porción | 240 ml\ncolumnas | Por envase\n${soda}`)[0]).toBeNull();
    expect(seen(`porción | 1 botella (600 ml)\ncolumnas | Por envase\n${soda}`).slice(0, 2)).toEqual([600, true]);
    expect(seen(`porción | 600 ml\ncolumnas | Por porción (1 envase)\n${soda}`)[0]).toBe(600);
    // La porción se ofrece aunque la otra columna sea la del envase.
    expect(seen(`porción | 200 ml\ncolumnas | Por 100 ml | Por envase\nEnergía | 42 kcal | 252 kcal\nProteínas | 0 g | 0 g\nGrasas | 0 g | 0 g\nHidratos de carbono | 10.5 g | 63 g`))
      .toEqual([100, true, 42, 0, 10.5, 0, '1 porción 200', 0]);
    // Una rebanada no pesa lo que las dos de la porción.
    expect(seen(`porción | 2 rebanadas (54 g)\ncolumnas | 1 rebanada | 2 rebanadas\nEnergía | 68 kcal | 135 kcal\nProteínas | 2.5 g | 4.9 g\nGrasas | 1 g | 1.9 g\nHidratos de carbono | 12.3 g | 24.6 g`)[0]).toBeNull();
  });

  test('el polvo, no lo ya preparado', () => {
    const powder = 'Energía | 40 kcal | 390 kcal\nProteínas | 0.3 g | 3 g\nGrasas | 0.2 g | 2 g\nHidratos de carbono | 9 g | 90 g';
    for (const head of ['Por 100 ml de producto reconstituido | Por 100 g', 'Per 100 ml as prepared | Per 100 g dry', 'Por 100 ml preparado con agua | Por 100 g sin preparar']) {
      expect(seen(`porción | 10 g\ncolumnas | ${head}\n${powder}`), head).toEqual([100, false, 390, 3, 90, 2, '1 porción 10', 0]);
    }
    // En ml y la porción en gramos: es polvo que se diluye, y no se ofrece como si fueran lo mismo.
    expect(seen(`porción | 10 g\ncolumnas | Por 100 ml\n${powder.replace(/ \| [^|]*$/gm, '')}`)).toEqual([100, true, 40, 0.3, 9, 0.2, '', 0]);
    // Si solo trae lo preparado, sus números no son los del producto.
    expect(read(`porción | 10 g\ncolumnas | Preparado con 200 ml de agua\n${powder.replace(/ \| [^|]*$/gm, '')}`)).toMatchObject({ serving_g: null, doubts: ['kcal', 'protein', 'carbs', 'fat'] });
  });

  test('tres decimales no son miles, y un sodio imposible no se guarda', () => {
    const one = (row: string) => read(`columnas | 100 g\nEnergía | 1,046 kJ\nProteínas | 9.125 g\nGrasas | 3,500 g\nHidratos de carbono | 45.600 g\n${row}`);
    expect(four(one('Sal | 1.250 g'))).toEqual([250, 9.13, 45.6, 3.5]);
    expect(one('Sal | 1.250 g').micronutrients).toEqual({ sodium_mg: 500 });
    expect(one('Sodio | 1,250 mg').micronutrients).toEqual({ sodium_mg: 1250 });
    expect(one('Sodio | 1250 g').micronutrients).toEqual({});
    expect(one('Fibra | 250 g').micronutrients).toEqual({});
  });

  test('«4 galletas de 7.5 g» no pesan 7.5', () => {
    const cookie = 'Energía | 30 kcal\nProteínas | 1 g\nGrasas | 0.5 g\nHidratos de carbono | 5 g';
    expect(seen(`porción | 4 galletas de 7.5 g c/u (30 g)\ncolumnas | Por porción\n${cookie}`)[0]).toBe(30);
    expect(seen(`porción | 30 g (4 galletas de 7.5 g)\ncolumnas | Por porción\n${cookie}`)[0]).toBe(30);
    expect(seen(`porción | 4 galletas de 7.5 g\ncolumnas | Por porción\n${cookie}`)[0]).toBeNull();
    expect(seen(`porción | 1 barra de 40 g\ncolumnas | Por porción\n${cookie}`)[0]).toBe(40);
    expect(seen(`porción | 4 galletas de 7.5 g c/u (30 g)\ncolumnas | Por 100 g | Por porción\n${TWO}`)[6]).toBe('4 galletas 30');
  });

  test('el encabezado en el renglón de la porción, que es donde el modelo suele ponerlo', () => {
    const table = `Contenido energético | 229 kcal (972 kJ) | 127 kcal (537 kJ)
Proteínas | 16,1 g | 8,9 g
Grasas Totales (Lípidos) | 1,7 g | 0,9 g
Hidratos de carbono disponibles | 37,4 g | 20,7 g`;
    const good = [100, false, 229, 16.1, 37.4, 1.7, '2 rebanadas 55.5', 0];
    for (const heads of ['229 kcal (972 kJ) | 127 kcal (537 kJ)', '1 | 2', '?', '', '55,5 g | 11']) {
      expect(seen(`porción | 100 g | 55,5 g (2 rebanadas)\ncolumnas | ${heads}\n${table}`), heads).toEqual(good);
    }
    // Sin el renglón de las columnas, y con el tamaño dentro de la tabla.
    expect(seen(`porción | 100 g | 55,5 g (2 rebanadas)\n${table}`)).toEqual(good);
    expect(seen(`porción | 100 g (2 rebanadas)\ncolumnas | 1 | 2\nTamaño de Porción | 100 g | 55,5 g (2 rebanadas)\n${table}`)).toEqual(good);
    expect(seen(`porción | 1 rebanada (42,5 g) | 2 rebanadas (85 g)\ncolumnas | 1 reb | 2 reb\n${table}`).slice(0, 3)).toEqual([42.5, false, 229]);
  });

  test('un encabezado que no se leyó sigue contando, y la porción puede ser de 100 g', () => {
    // Un renglón incompleto no basta para quitar la primera columna; su valor queda en blanco.
    const label = read('porción | ?\ncolumnas | ? | por 100 g\nEnergía | 8 kcal | 50 kcal\nProteínas | 0.5 g\nGrasas | 0.3 g | 2 g\nHidratos de carbono | 0.8 g | 5 g');
    expect(label).toMatchObject({ serving_g: 100, values: { kcal: 50, protein: null, carbs: 5, fat: 2 } });
    const twins = 'Energía | 80 kcal | 80 kcal\nProteínas | 20 g | 20 g\nGrasas | 0 g | 0 g\nHidratos de carbono | 0 g | 0 g';
    expect(seen(`porción | 100 g | 100 g\ncolumnas | ?\n${twins}`)).toEqual([100, false, 80, 20, 0, 0, '', 0]);
  });

  test('dos columnas y un solo tamaño: la proporción dice cuál es la de 100', () => {
    const table = (swap: boolean) => ['Energía|267 kcal|227 kcal', 'Proteínas|10,6 g|9 g', 'Grasas|4,9 g|4,2 g', 'Hidratos de carbono|45 g|38,3 g']
      .map((line) => { const [name, a, b] = line.split('|'); return [name, ...(swap ? [b, a] : [a, b])].join(' | '); }).join('\n');
    const good = [100, false, 267, 10.6, 45, 4.9, '2 rebanadas 85', 0];
    expect(seen(`porción | 85 g (2 rebanadas)\ncolumnas | 1 | 2\n${table(false)}`)).toEqual(good);
    expect(seen(`porción | 85 g (2 rebanadas)\ncolumnas | 1 | 2\n${table(true)}`)).toEqual(good);
    // Si no cuadra con ninguna, se pregunta; y con «100 g» a secas se toma la primera, por confirmar.
    expect(seen(`porción | 40 g\ncolumnas | 1 | 2\n${table(false)}`)[0]).toBeNull();
    expect(read(`porción | 100 g\ncolumnas | 1 | 2\n${table(false)}`)).toMatchObject({ serving_g: 100, portions: [], doubts: ['serving'] });
  });

  test('una sola columna sin encabezado es del tamaño impreso, por confirmar si no son 100', () => {
    const table = (cell: (text: string) => string) => [['Energía', '80 kcal (335 kJ)'], ['Proteínas', '20 g'], ['Grasas', '0 g'], ['Hidratos de carbono', '0 g']]
      .map(([name, text]) => `${name} | ${cell(text)}`).join('\n');
    // Con la columna vacía a la izquierda o a la derecha, o sin ella.
    for (const [heads, cell] of [['? | ?', (text: string) => `? | ${text}`], ['? | ?', (text: string) => `${text} | ?`], ['1', (text: string) => text], ['', (text: string) => text]] as const) {
      expect(read(`porción | Por: 100g\ncolumnas | ${heads}\n${table(cell)}`), heads).toMatchObject({ serving_g: 100, values: { kcal: 80, protein: 20 }, doubts: [] });
      expect(read(`porción | 240 ml\ncolumnas | ${heads}\n${table(cell)}`), heads).toMatchObject({ serving_g: 240, liquid: true, doubts: ['serving'] });
    }
    // Las kcal en una columna y los kJ en otra son la misma energía.
    expect(read('porción | 14,0 g\ncolumnas | ? | ?\nContenido Energético | 518,0 kJ | 126,0 kcal\nGrasas | 14,0 g | ?\nCarbohidratos | 0,0 g | ?\nProteínas | 0,0 g | ?'))
      .toMatchObject({ serving_g: 14, values: { kcal: 126, fat: 14 }, doubts: ['serving'] });
    // Si dice que es por porción pero no cuánto pesa, se pregunta.
    expect(read(`porción | Cantidad por porción\n${table((text) => text)}`).serving_g).toBeNull();
  });

  test('los kJ en un renglón sin nombre, y texto corrido en lugar del tamaño', () => {
    const table = 'Contenido energético | 551 kcal | 165 kcal\n(2 299 kJ) | (689 kJ)\nProteínas | 6,4 g | 1,9 g\nGrasas | 33 g | 9,9 g\nHidratos de carbono | 57 g | 17,1 g';
    expect(seen(`porción | (30 g)\ncolumnas | Por 100 g | Por PORCIÓN\n${table}`)).toEqual([100, false, 551, 6.4, 57, 33, '1 porción 30', 0]);
    expect(read(`porción | (30 g)\ncolumnas | Por 100 g | Por PORCIÓN\n${table.replace('2 299', '2 999')}`).doubts).toEqual(['kcal']);
    expect(read('porción | por envase: 505.5 kcal; Por 100 g: 67.4 kcal\ncolumnas | por envase | Por 100 g\nEnergía | 505.5 kcal | 67.4 kcal\nProteínas | 9 g | 9 g\nGrasas | 0.2 g | 0.2 g\nHidratos de carbono | 7.4 g | 7.4 g'))
      .toMatchObject({ serving_g: 100, values: { kcal: 67.4 }, doubts: [] });
    // Solo la energía trae las dos cantidades: vale la que cuadra con los gramos.
    const milk = (protein: string) => read(`porción | POR ENVASE 123.84 kcal (519.12 kJ); CANTIDAD POR 100 ml: CONTENIDO ENERGÉTICO 68.8 kcal (288.4 kJ)
columnas | 123.84 kcal (519.12 kJ) | 68.8 kcal (288.4 kJ)
Contenido energético | 123.84 kcal (519.12 kJ) | 68.8 kcal (288.4 kJ)
Proteínas | ${protein} | ?\nGrasas totales | 3.2 g | ?\nHidratos de carbono disponibles | 7 g | ?`);
    expect(milk('3 g')).toMatchObject({ serving_g: 100, liquid: true, values: { kcal: 68.8, protein: 3, carbs: 7, fat: 3.2 }, doubts: [] });
    expect(milk('?').doubts).toContain('kcal');
    // Cero es cero aunque solo se lea la columna del envase.
    expect(four(read('porción | ?\ncolumnas | por envase | por 100 ml\nEnergía | 0 kcal | 0 kcal\nProteínas | 0 g | ?\nGrasas | 0 g | ?\nHidratos de carbono | 0 g | ?'))).toEqual([0, 0, 0, 0]);
  });

  test('sin decir de cuánto es la porción, se pregunta', () => {
    expect(seen(`porción | ?
columnas | Cantidad por porción
Contenido energético | 84 kcal
Proteínas | 16.2 g
Grasas totales | 0.9 g
Carbohidratos disponibles | 2.7 g`)).toEqual([null, false, 84, 16.2, 2.7, 0.9, '', 0]);
  });
});

describe('lo que no cuadra se marca', () => {
  test('un decimal perdido en una columna', () => {
    expect(read(COOKIES.replace('6.0 g | 1.8 g', '60 g | 1.8 g')).doubts).toEqual(['protein']);
    expect(read(COOKIES.replace('26 g | 7.8 g', '26 g | 78 g')).doubts).toEqual(['fat']);
    expect(read(COOKIES.replace('510 kcal (2134 kJ)', '570 kcal (2134 kJ)')).doubts).toEqual(['kcal']);
  });

  test('con una sola columna, las calorías contra los gramos', () => {
    const one = (protein: string) => read(`columnas | por 100 g
Energía | 380 kcal
Proteínas | ${protein}
Grasas | 5 g
Carbohidratos | 60 g`);
    expect(one('24 g').doubts).toEqual([]);
    // No se sabe cuál está mal: se marcan todas.
    expect(one('2.4 g').doubts).toEqual(['kcal', 'protein', 'carbs', 'fat']);
    // No caben 134 g en 100.
    expect(one('74 g').doubts).toHaveLength(4);
  });

  test('las kcal contra los kJ, y los gramos contra lo que pesa', () => {
    const one = (energy: string, protein: string) =>
      read(`columnas | 100 g\nEnergía | ${energy}\nProteínas | ${protein}\nGrasas | 5 g\nHidratos de carbono | 85 g`).doubts;
    expect(one('405 kcal (1695 kJ)', '5 g')).toEqual([]);
    // Un dígito cambiado que los gramos no alcanzan a notar.
    expect(one('465 kcal (1695 kJ)', '5 g')).toEqual(['kcal']);
    // 105 g de nutrimentos en 100 g ya se perdona por redondeo; 115 no, aunque las calorías cuadren.
    expect(one('445 kcal', '15 g')).toEqual([]);
    expect(one('485 kcal', '25 g')).toEqual(['kcal', 'protein', 'carbs', 'fat']);
  });

  test('renglones recorridos: una parte mayor que su total, miligramos, o calorías que no alcanzan', () => {
    const table = (rows: string) => read(`porción | 15 g\ncolumnas | Por porción\nEnergía | 111.8 kcal\n${rows}`).doubts;
    expect(table('Proteínas | 0.2 g\nGrasas | 12.2 g\nGrasa saturada | 2 g\nHidratos de carbono | 0.3 g\nAzúcares | 0.3 g')).toEqual([]);
    expect(table('Proteínas | 0.2 g\nGrasas | 12.2 g\nHidratos de carbono | 12 mg\nAzúcares | 0.3 g')).toEqual(['carbs']);
    expect(table('Proteínas | 0.2 g\nGrasas | 12.2 g\nHidratos de carbono | 0.3 g\nAzúcares | 2 g')).toEqual(['carbs']);
    expect(table('Proteínas | ?\nGrasas | 0.2 g\nGrasa saturada | 12.2 g\nHidratos de carbono | 2 g')).toEqual(['fat']);
    // Falta la proteína, y para esas calorías harían falta 20 g en 15.
    expect(table('Proteínas | ?\nGrasas | 0.2 g\nHidratos de carbono | 2 g')).toHaveLength(4);
    // Falta la grasa y sí caben: nada que decir, solo queda en blanco.
    expect(table('Proteínas | 0.2 g\nGrasas | ?\nHidratos de carbono | 0.3 g')).toEqual([]);
  });

  test('sin encabezado que se entienda, no inventa de cuántos gramos son', () => {
    const label = read(`Calorías | 120
Proteína | 24 g
Grasa | 1.5 g
Carbohidratos | 3 g`);
    expect(label).toMatchObject({ serving_g: null, portions: [], doubts: [] });
    expect(four(label)).toEqual([120, 24, 3, 1.5]);
    // Con porción, pero sin decir cuánto pesa, tampoco.
    expect(read('porción | 1 pieza\ncolumnas | por porción\nCalorías | 120\nProteína | 24 g\nGrasa | 1.5 g\nCarbohidratos | 3 g').serving_g).toBeNull();
  });

  test('lo que no es una tabla nutrimental, nada', () => {
    for (const text of ['nada', '', 'Ingredientes: harina, azúcar', 'porción | ?\ncolumnas | ?', 'hola | mundo']) expect(readLabel(text), text).toBeNull();
  });
});

test('etiquetas inventadas: como salgan impresas, se leen los mismos valores y sin dudas', async () => {
  const tenths = (max: number) => fc.integer({ min: 0, max: max * 10 }).map((n) => n / 10);
  const food = fc.record({ protein: tenths(35), carbs: tenths(45), fat: tenths(20), grams: fc.integer({ min: 15, max: 400 }) });
  const style = fc.record({
    portionFirst: fc.boolean(), comma: fc.boolean(), kjFirst: fc.boolean(), both: fc.boolean(), pack: fc.boolean(), pipes: fc.boolean(),
    // Lo que al modelo se le puede escapar en los encabezados y en los renglones.
    title: fc.constantFrom('', 'Nutrimento', 'Información nutrimental', 'Valor nutrimental'), percent: fc.constantFrom('', 'head', 'cells', 'all'), percentFirst: fc.boolean(),
    /** Dónde quedó de cuánto es cada columna; en su renglón, lo que el modelo pone en su lugar. */
    place: fc.constantFrom('columnas', 'porción'), filler: fc.constantFrom('?', '1 | 2', '', '229 kcal (972 kJ) | 127 kcal (537 kJ)'),
    protein: fc.constantFrom('Proteínas', 'Proteína', 'Protein', 'PROTEÍNAS (g)'),
    carbs: fc.constantFrom('Hidratos de carbono disponibles', 'Carbohidratos disponibles', 'Total Carbohydrate', 'Carbohidratos'),
    fat: fc.constantFrom('Grasas totales', 'Grasa total', 'Total Fat', 'Lípidos (Grasas)', 'Grasas'),
    energy: fc.constantFrom('Contenido energético', 'Energía', 'Calorías', 'Calories'),
  });
  await fc.assert(
    fc.property(food, style, ({ protein, carbs, fat, grams }, how) => {
      const kcal = Math.round(4 * protein + 4 * carbs + 9 * fat);
      const show = (value: number) => {
        const text = String(Math.round(value * 10) / 10);
        return how.comma ? text.replace('.', ',') : text;
      };
      const energy = (value: number) => {
        const [k, j] = [`${Math.round(value)} kcal`, `${Math.round(value * 4.184)} kJ`];
        return how.kjFirst ? `${j} / ${k}` : `${k} (${j})`;
      };
      const beside = (list: string[], percent: string | false) => (percent ? (how.percentFirst ? [percent, ...list] : [...list, percent]) : list).join(' | ');
      const cells = (print: (share: number) => string) => {
        const both = [print(1), print(grams / 100)];
        return beside(how.both ? (how.portionFirst ? both.reverse() : both) : both.slice(0, 1), /cells|all/.test(how.percent) && '7 %');
      };
      const portionHead = how.pack ? 'por envase' : 'por porción';
      const heads = how.both ? (how.portionFirst ? [portionHead, 'por 100 g'] : ['por 100 g', portionHead]) : ['por 100 g'];
      const sizes = how.both ? (how.portionFirst ? [`${grams} g`, '100 g'] : ['100 g', `${grams} g`]) : ['100 g'];
      const top = how.place === 'porción' && !how.pack
        ? [`porción | ${sizes.join(' | ')}`, `columnas | ${how.filler}`]
        : [`porción | ${grams} g`, `columnas | ${how.title && `${how.title} | `}${beside(heads, /head|all/.test(how.percent) && '% VNR')}`];
      const table = [
        ...top,
        `${how.energy} | ${cells((share) => energy(kcal * share))}`,
        `${how.protein} | ${cells((share) => `${show(protein * share)} g`)}`,
        `${how.fat} | ${cells((share) => `${show(fat * share)} g`)}`,
        `Grasas saturadas | ${cells(() => '0 g')}`,
        `${how.carbs} | ${cells((share) => `${show(carbs * share)} g`)}`,
      ];
      const label = read(table.map((line) => (how.pipes ? `| ${line} |` : line)).join('\n'));
      expect(four(label)).toEqual([kcal, protein, carbs, fat]);
      expect(label.serving_g).toBe(100);
      expect(label.doubts).toEqual([]);
      // Con una sola columna y el tamaño en su lugar, el de la porción ya no viene en ningún lado.
      const lost = how.place === 'porción' && !how.pack && !how.both;
      expect(label.portions.map((one) => one.grams)).toEqual(grams === 100 || lost ? [] : [grams]);
    }),
    { numRuns: 3000 },
  );
});

test('una tabla mal copiada: o acierta, o avisa, pero nunca se equivoca callada', async () => {
  const spot = fc.option(fc.nat(9), { nil: null });
  const damage = fc.record({
    // Un encabezado que falta o se repite; una celda de un renglón o una columna entera que no se copió.
    dropHead: spot, twiceHead: spot, dropCell: fc.option(fc.tuple(fc.nat(3), fc.nat(9)), { nil: null }), dropColumn: spot, swapHeads: fc.boolean(), noSize: fc.boolean(),
  });
  const food = fc.record({
    // Con algo de cada cosa: en ceros no hay error que notar.
    protein: fc.integer({ min: 3, max: 30 }), carbs: fc.integer({ min: 5, max: 45 }), fat: fc.integer({ min: 2, max: 20 }), grams: fc.integer({ min: 15, max: 60 }),
  });
  const heads = fc.constantFrom<string[]>(['por 100 g', 'por porción'], ['por porción', 'por 100 g'], ['por 100 g'], ['Nutrimento', 'por 100 g', 'por porción'], ['por 100 g', '% VNR', 'por porción'], ['por 100 g', 'por porción', '% VNR'], ['por porción', 'por envase']);
  let [right, warned] = [0, 0];
  await fc.assert(
    fc.property(food, heads, damage, fc.boolean(), fc.constantFrom(null, '?', '1 | 2', ''), ({ protein, carbs, fat, grams }, printed, hurt, sign, filler) => {
      // Lo que ninguna cuenta puede notar, y por eso la foto queda junto a los números: que diga «por 100 g» y
      // copie entera la otra columna, o que cambie de lugar dos encabezados sin decir cuánto pesa la porción.
      fc.pre(hurt.dropColumn === null || (hurt.dropHead === null && printed.length === 1));
      fc.pre(!hurt.swapHeads || (!hurt.noSize && !printed.includes('por envase')));
      const kcal = 4 * protein + 4 * carbs + 9 * fat;
      const without = <T,>(list: T[], at: number | null) => (at === null ? list : list.filter((_, i) => i !== at % list.length));
      const share = (head: string) => (/100/.test(head) ? 1 : /envase/.test(head) ? (3 * grams) / 100 : grams / 100);
      const columns = printed.filter((head) => head !== 'Nutrimento');
      const row = (name: string, value: number, unit: string, index: number) => {
        const cells = columns.map((head) => (/%/.test(head) ? `7${sign ? ' %' : ''}` : `${Math.round(value * share(head) * 10) / 10} ${unit}`));
        return [name, ...without(hurt.dropCell?.[0] === index ? without(cells, hurt.dropCell[1]) : cells, hurt.dropColumn)].join(' | ');
      };
      let top = without(printed, hurt.dropHead);
      if (hurt.twiceHead !== null && top.length > 0) top = [top[hurt.twiceHead % top.length], ...top];
      if (hurt.swapHeads) top = [...top].reverse();
      // `filler`: el encabezado quedó en el renglón de la porción, y en el suyo, eso.
      const moved = filler !== null && !printed.includes('por envase');
      // Queda «100 g» y se copió solo la otra columna: tampoco se puede notar.
      fc.pre(!moved || hurt.dropColumn === null || top.length !== 1);
      const sizes = top.filter((name) => /100|porción/.test(name)).map((name) => (/100/.test(name) ? '100 g' : hurt.noSize ? '?' : `${grams} g`));
      const label = readLabel([
        moved ? `porción | ${sizes.join(' | ')}` : `porción | ${hurt.noSize ? '?' : `${grams} g`}`, `columnas | ${moved ? filler : top.join(' | ')}`,
        row('Energía', kcal, 'kcal', 0), row('Proteínas', protein, 'g', 1), row('Grasas', fat, 'g', 2), row('Hidratos de carbono', carbs, 'g', 3),
      ].join('\n'));
      if (!label) return;
      const per = (label.serving_g ?? 0) / 100;
      // Lo que la persona anotaría, por gramo, con la holgura del redondeo.
      const same = ([['kcal', kcal], ['protein', protein], ['carbs', carbs], ['fat', fat]] as const).every(([key, value]) => {
        const got = label.values[key];
        return got === null || Math.abs(got - value * per) <= Math.max(0.6, 0.12 * value * per);
      });
      if (label.serving_g !== null && same) right += 1;
      else if (label.serving_g === null || label.doubts.length > 0) warned += 1;
      else throw new Error(`mal y sin avisar: ${JSON.stringify(label)}`);
    }),
    { numRuns: 4000 },
  );
  expect(right).toBeGreaterThan(500);
  expect(warned).toBeGreaterThan(500);
});

test('las calorías contra los gramos: nota kJ, decimales y porciones mezcladas, y perdona lo normal', () => {
  const check = (kcal: number, protein: number, carbs: number, fat: number) => energyMismatch({ kcal, protein, carbs, fat });
  expect(check(510, 6, 62, 26)).toBeNull();
  // Fibra contada en los carbohidratos, redondeos y casi cero.
  expect(check(343, 21.6, 62.4, 1.4)).toBeNull();
  expect(check(0, 0, 0.5, 0)).toBeNull();
  // 2134 kJ escritos como kcal, 60 g de proteína en vez de 6, y las kcal de la porción con los gramos de 100.
  expect(check(2134, 6, 62, 26)).toBe(506);
  expect(check(510, 60, 62, 26)).toBe(722);
  expect(check(153, 6, 62, 26)).toBe(506);
});
