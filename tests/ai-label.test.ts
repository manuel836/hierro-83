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
    expect(label.micronutrients).toEqual({ saturated_fat_g: 12, sodium_mg: 650 });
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
    portionFirst: fc.boolean(), comma: fc.boolean(), kjFirst: fc.boolean(), both: fc.boolean(), pack: fc.boolean(),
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
      const cells = (print: (share: number) => string) => {
        const both = [print(1), print(grams / 100)];
        return (how.both ? (how.portionFirst ? both.reverse() : both) : both.slice(0, 1)).join(' | ');
      };
      const portionHead = how.pack ? 'por envase' : 'por porción';
      const heads = how.both ? (how.portionFirst ? [portionHead, 'por 100 g'] : ['por 100 g', portionHead]) : ['por 100 g'];
      const label = read([
        `porción | ${grams} g`, `columnas | ${heads.join(' | ')}`,
        `${how.energy} | ${cells((share) => energy(kcal * share))}`,
        `${how.protein} | ${cells((share) => `${show(protein * share)} g`)}`,
        `${how.fat} | ${cells((share) => `${show(fat * share)} g`)}`,
        `Grasas saturadas | ${cells(() => '0 g')}`,
        `${how.carbs} | ${cells((share) => `${show(carbs * share)} g`)}`,
      ].join('\n'));
      expect(four(label)).toEqual([kcal, protein, carbs, fat]);
      expect(label.serving_g).toBe(100);
      expect(label.doubts).toEqual([]);
      expect(label.portions.map((one) => one.grams)).toEqual(grams === 100 ? [] : [grams]);
    }),
    { numRuns: 1500 },
  );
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
