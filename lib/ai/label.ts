/**
 * Foto de una tabla nutrimental → valores del alimento. El modelo solo copia lo impreso; la app
 * decide qué columna es la de 100 g y qué renglón es cada cosa, y comprueba que cuadre: kcal contra
 * kJ, una columna contra la otra y las calorías contra los gramos (NOM-051). Puro.
 */
import { energyMismatch, tooHeavy } from '../foods/energy';
import { normalize, type FoodPortionDef } from '../foods/search';

// Sin cifras ni encabezados de ejemplo: los copiaba como si fueran de la foto.
export const LABEL_PROMPT = `Copias la información nutrimental de la foto de un producto, tal como está impresa. No calculas, no conviertes y no completas nada.

Escribe un renglón para cada cosa, con | entre sus partes:
porción | el tamaño de la porción, como esté impreso
columnas | el encabezado de cada columna de números, con | entre uno y otro
Y después, para cada nutrimento: su nombre | su número en cada columna, con | entre uno y otro

- Empieza por el contenido energético y sigue con todos los renglones en su orden, salvo vitaminas y minerales. El sodio sí va.
- Cada nombre va con el número que está a su misma altura, copiado exactamente, con sus decimales y su unidad.
- Si solo hay una columna de números, escribe un solo número en cada renglón.
- No copies las columnas de porcentajes.
- A veces no es una tabla sino texto corrido: ponlo igual, un renglón por nutrimento, y en «columnas» de cuánto es cada grupo de números.
- Si la porción, un encabezado o un número no se alcanza a leer, escribe ? en su lugar.
- Si la foto no trae información nutrimental, escribe solo: nada`;

export const LABEL_ASK =
  'La primera imagen es la foto completa; las demás son acercamientos de esa misma foto, que se enciman un poco. Es una sola tabla: cópiala una vez.';

export type LabelField = 'kcal' | 'protein' | 'carbs' | 'fat';
/** `serving`: de cuántos gramos son, si la tabla no lo dice claro. */
export type LabelDoubt = LabelField | 'serving';
const FIELDS: LabelField[] = ['kcal', 'protein', 'carbs', 'fat'];

export interface Label {
  /** De cuántos gramos son los valores; null si la tabla no lo deja claro. */
  serving_g: number | null;
  /** La tabla viene en mililitros: aquí cuentan como gramos. */
  liquid: boolean;
  /** null: no se leyó. */
  values: Record<LabelField, number | null>;
  micronutrients: Record<string, number>;
  portions: FoodPortionDef[];
  /** Lo que no cuadra: que la persona lo compare con su etiqueta. */
  doubts: LabelDoubt[];
}

const KJ_PER_KCAL = 4.184;
const SALT_PER_SODIUM = 2.5;
const MAX_GRAMS = 2000;

interface Amount {
  value: number;
  /** «1.250» y «1,250» como uno y cuarto, por si no eran miles. */
  decimal: number | null;
  /** kcal, kj, g, mg, ml, % o nada. */
  unit: string;
}

const UNITS = 'kcal|kilocalorias|calorias|calories|cal|kj|kilojoules|gramos|grs?|g|mg|miligramos|ml|mililitros|%';
const AMOUNT = new RegExp(`(<|menos de|menor a|less than)?\\s*(\\d[\\d.,]*(?: \\d{3})*)\\s*(?:(${UNITS})(?![a-z]))?`, 'g');

/** «1,046» son mil; «0,5» y «6,25», decimales. */
function toNumber(text: string): number {
  const clean = text.replace(/[.,]+$/, '').replace(/ /g, '');
  if (/^[1-9]\d{0,2}([.,]\d{3})+$/.test(clean)) return Number(clean.replace(/[.,]/g, ''));
  if (/,\d{3}\./.test(clean)) return Number(clean.replace(/,/g, ''));
  return Number(clean.replace(',', '.'));
}

const unitOf = (text: string | undefined): string => {
  if (!text) return '';
  if (/^(kcal|kiloc|cal)/.test(text)) return 'kcal';
  if (/^(kj|kiloj)/.test(text)) return 'kj';
  if (/^(mg|miligr)/.test(text)) return 'mg';
  if (/^(ml|milil)/.test(text)) return 'ml';
  return text === '%' ? '%' : 'g';
};

function amountsIn(cell: string): Amount[] {
  return [...normalize(cell).matchAll(AMOUNT)].flatMap(([, less, digits, unit]) => {
    const value = toNumber(digits);
    const decimal = /^[1-9]\d{0,2}[.,]\d{3}$/.test(digits.trim()) ? Number(digits.trim().replace(',', '.')) : null;
    // «Menos de 0.5 g» es, para fines prácticos, nada.
    return Number.isFinite(value) ? [{ value: less && value <= 1 ? 0 : value, decimal, unit: unitOf(unit) }] : [];
  });
}

/** `mixed`: con leche o ya preparado; sus números no son los del producto. `title`: el de los nombres. */
type Kind = 'hundred' | 'portion' | 'mixed' | 'percent' | 'title' | 'other';
interface Column {
  kind: Kind;
  head: string;
}
type Unit = 'g' | 'ml';

/** Desde aquí se habla de lo que se le agrega: «30 g de cereal | con 125 ml de leche». */
const EXTRAS = /(\bcon\b|\bwith\b|\bmas\b|\by\b|\band\b|\+)(?=.*(leche|milk|agua|water)|\s*\d[\d.,/]*\s*(ml|taza|cup)).*$/;
/** «4 galletas de 7.5 g»: lo de cada una, no lo de la porción. */
const EACH = /(^|[^\d/.,])(?:[2-9]|[1-9]\d)\s+[a-z]+(?:\s+[a-z]+)?\s+de\s+\d[\d.,]*\s*(?:grs?|gramos|g|ml|mililitros)\b(?:\s*(?:c\/u|cada\s+un[oa]))?/g;

/**
 * Los gramos de una porción: «1 taza (240 ml)», «30 g (3 galletas)», «2/3 cup (55g)». Con la tabla en
 * una unidad, solo en esa: «15.4 ml (14 g)». Sin tabla que lo diga, primero los gramos.
 */
function sizeIn(text: string, unit: Unit | null): number | null {
  const found = amountsIn(normalize(text).replace(EXTRAS, '').replace(EACH, '$1')).filter(
    (one) => (one.unit === 'g' || one.unit === 'ml') && one.value > 0 && one.value <= MAX_GRAMS,
  );
  return (found.find((one) => one.unit === (unit ?? 'g')) ?? (unit === null ? found[0] : undefined))?.value ?? null;
}

function columnOf(cell: string): Column {
  const head = normalize(cell);
  const kindOf = (): Kind => {
    if (/%|\bvnr\b|\bidr\b|\bdv\b|daily value|de referencia/.test(head)) return 'percent';
    const made = head.replace(/\b(sin|not) (prepar|dilu|reconstitu)\w*|unprepared/g, '');
    if (EXTRAS.test(head) || /prepar|reconstitu|rehidrat|dilui|disuelt|listo para/.test(made)) return 'mixed';
    if (/\b100\s*(g|gr|gramos|ml|mililitros)\b/.test(head)) return 'hundred';
    if (/porci|serving|racion|taza|pieza|rebanad/.test(head) || isPack(head) || sizeIn(head, null) !== null) return 'portion';
    return /nutri|informacion|declaracion|tabla|concepto|composicion|componente/.test(head) ? 'title' : 'other';
  };
  return { head, kind: kindOf() };
}

const isEnergy = (name: string) => /energ|calor|kcal|\bkj\b|joule/.test(name) && !/grasa|fat/.test(name);
/** «kJ» solo: sigue al renglón de arriba. */
const isUnit = (name: string) => /^\W*(kcal|kj|kilocal\w*|kilojoul\w*)\W*(\(?(kcal|kj)\)?)?\W*$/.test(name);
/** Lo del envase completo. Su energía lleva su propio renglón, y no es la de ninguna columna. */
const isPack = (text: string) => /envase|paquete|empaque|bolsa|\blata\b|botella|contenido total|container|package/.test(text);
/** «Por envase (2 porciones)» es el envase; «Por porción (1 envase)», la porción. */
const isWhole = (head: string) => isPack(head) && !/^(por |per )?(1 )?(porci|serving|racion)/.test(head);

const MATCHES: Record<Exclude<LabelField, 'kcal'> | 'fiber' | 'sugar' | 'saturated' | 'sodium' | 'salt', (name: string) => boolean> = {
  protein: (name) => /prote/.test(name),
  carbs: (name) => /hidratos|carboh|glucidos/.test(name),
  fat: (name) => /grasa|lipido|\bfats?\b/.test(name) && !/satur|trans|insat|mono|pol[iy]|calor/.test(name),
  fiber: (name) => /fibra|fib(er|re)/.test(name) && !/solub/.test(name),
  sugar: (name) => /azucar|sugar/.test(name) && !/anad|added|agreg|alcohol|sin /.test(name),
  saturated: (name) => /satur/.test(name) && !/insat|unsat|mono|pol[iy]/.test(name),
  sodium: (name) => /sodio|sodium/.test(name),
  salt: (name) => /^(sal|salt)\b/.test(name),
};

/** kcal y kJ de una celda, en el orden y con las unidades que traiga. */
function energyIn(name: string, cell: string): { kcal: number | null; kj: number | null } {
  const found = amountsIn(cell).filter(({ unit }) => unit !== '%');
  const kcal = found.find(({ unit }) => unit === 'kcal')?.value;
  const kj = found.find(({ unit }) => unit === 'kj')?.value;
  if (kcal !== undefined || kj !== undefined) return { kcal: kcal ?? null, kj: kj ?? null };
  const [first, second] = found.filter(({ unit }) => unit === '').map(({ value }) => value);
  if (first === undefined) return { kcal: null, kj: null };
  // Las unidades van en el nombre: «Energía kJ/kcal | 2134/510».
  const kjFirst = second !== undefined ? first > second : /kj/.test(name) && !/kcal|calor/.test(name);
  return kjFirst ? { kcal: second ?? null, kj: first } : { kcal: first, kj: second ?? null };
}

function gramsOf(name: string, cell: string, wanted: 'g' | 'mg'): number | null {
  const found = amountsIn(cell).filter(({ unit }) => unit === '' || unit === 'g' || unit === 'mg');
  const one = found.find(({ unit }) => unit !== '') ?? found[0];
  if (!one) return null;
  const unit = one.unit || (/\bmg\b/.test(name) ? 'mg' : /\bg\b/.test(name) ? 'g' : wanted);
  // En una tabla nada pesa mil gramos: ahí el separador es de decimales.
  const value = unit === 'g' && one.decimal !== null ? one.decimal : one.value;
  return unit === wanted ? value : wanted === 'mg' ? value * 1000 : value / 1000;
}

const round = (value: number, decimals = 2) => Math.round(value * 10 ** decimals) / 10 ** decimals;

/** «3 galletas (30 g)» → «3 galletas»; «30 g» → «1 porción». */
function portionName(text: string, pack: boolean): string {
  const rest = text
    .replace(/\s+de\s+\d[\d.,]*\s*(?:grs?|gramos|g|ml|mililitros)\b(?:\s*(?:c\/u|cada\s+un[oa]))?/gi, ' ')
    .replace(new RegExp(`\\(?\\s*(?:aprox\\w*\\.?\\s*)?\\d[\\d.,]*\\s*(?:${UNITS})(?![a-záéíóú])\\s*(?:aprox\\w*\\.?)?\\s*\\)?`, 'gi'), ' ')
    .replace(/^[\s(:,;/-]+|[\s):,;/-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const named = /^\d/.test(rest) && /[a-záéíóú]{3}/i.test(rest) && !/porci|serving/i.test(rest);
  return named ? Array.from(rest).slice(0, 60).join('') : pack ? '1 envase' : '1 porción';
}

/** Redondear a un decimal, o a enteros, mueve la cifra hasta la mitad de ese escalón. */
const step = (value: number) => (Number.isInteger(value) ? 0.5 : 0.05);

const isPercent = (cell: string) => {
  const found = amountsIn(cell);
  return found.length > 0 && found.every(({ unit }) => unit === '%');
};
const isMeasure = (cell: string) => amountsIn(cell).some(({ unit }) => unit !== '%' && unit !== '');

/** Todas las cifras con unidad, o ninguna: la que no la trae entre las que sí es un porcentaje sin su signo. */
const isEven = (cells: string[]) => {
  const units = cells.flatMap((cell) => amountsIn(cell).slice(0, 1)).filter(({ value }) => value > 0).map(({ unit }) => unit !== '');
  return new Set(units).size < 2;
};

/** De qué columna es cada celda; null si no se sabe. El encabezado puede traer de más, o el renglón. */
function align(columns: Column[], cells: string[]): Map<Column, string> | null {
  const layouts = [columns, columns.filter(({ kind }) => kind !== 'percent')];
  for (const values of [cells, cells.filter((cell) => !isPercent(cell)), cells.filter(hasData)]) {
    const layout = layouts.find(
      (list) =>
        list.length === values.length &&
        list.every(({ kind }, i) => (kind === 'percent' ? !isMeasure(values[i]) : !isPercent(values[i]))) &&
        (list.length === columns.length || isEven(values.filter((_, i) => list[i].kind !== 'percent'))),
    );
    if (layout) return new Map(layout.map((column, i) => [column, values[i]]));
  }
  return null;
}

/** Las kcal y los kJ en celdas aparte se juntan: «510 kcal | 2134 kJ | 153 kcal | 640 kJ». */
function joinEnergy(cells: string[]): string[] {
  const joined: string[] = [];
  for (let i = 0; i < cells.length; i += 1) {
    const [one, two] = [amountsIn(cells[i]), amountsIn(cells[i + 1] ?? '')];
    const units = [one[0]?.unit, two[0]?.unit].sort().join();
    const ratio = one.length === 1 && two.length === 1 ? Math.max(one[0].value, two[0].value) / Math.min(one[0].value, two[0].value) : 0;
    // La misma energía en las dos unidades.
    if ((units === 'kcal,kj' || units === ',') && Math.abs(ratio - KJ_PER_KCAL) < 0.4) {
      joined.push(`${cells[i]} / ${cells[i + 1]}`);
      i += 1;
    } else joined.push(cells[i]);
  }
  return joined;
}

const hasData = (cell: string) => amountsIn(cell).some(({ unit }) => unit !== '%');

/**
 * ¿Hay algo imposible? Con los cuatro, las calorías contra los gramos; si falta alguno, que lo que falta
 * alcance para las calorías y quepa en lo que pesa.
 */
function cannotBe(values: Label['values'], grams: number | null): boolean {
  const { kcal, protein, carbs, fat } = values;
  const known = { protein: protein ?? 0, carbs: carbs ?? 0, fat: fat ?? 0 };
  if (grams !== null && tooHeavy(known, grams)) return true;
  if (kcal === null) return false;
  if (protein !== null && carbs !== null && fat !== null) return energyMismatch({ kcal, ...known }) !== null;
  const rest = kcal - 4 * known.protein - 4 * known.carbs - 9 * known.fat;
  const slack = Math.max(25, 0.2 * kcal);
  const room = Math.max(0, (grams ?? Infinity) - known.protein - known.carbs - known.fat);
  return rest < -slack || rest - slack > room * (fat === null ? 9 : 4);
}

type TableRow = { name: string; cells: string[] };

/**
 * De cuánto es cada columna. Si su renglón no lo dice, el modelo suele ponerlo en el de la porción:
 * «porción | 100 g | 85 g (2 rebanadas)». `assumed`: se dedujo, y hay que confirmarlo.
 */
function headsOf(cells: string[], sizes: string[], vital: TableRow[]): { columns: Column[]; assumed: boolean } {
  let columns = cells.map(columnOf).filter(({ kind }) => kind !== 'title');
  // Uno de más al principio, si la mayoría de los renglones no lo trae: era el de los nombres.
  const short = vital.filter((row) => row.cells.length < columns.length).length;
  if (columns[0]?.kind === 'other' && columns.length > 1 && 2 * short > vital.length) columns = columns.slice(1);
  // La energía puede traer de más la del envase: mandan los demás renglones.
  const widthOf = (list: TableRow[]) => Math.max(0, ...list.map((row) => row.cells.filter(hasData).length));
  const width = widthOf(vital.filter(({ name }) => !isEnergy(name))) || widthOf(vital);
  const printed = sizes.map(columnOf);
  const sized = (list: Column[]) => list.filter((one) => sizeIn(one.head, null) !== null).length;
  // Con uno que no se leyó, puede que no estén en su orden.
  const partial = printed.some(({ kind }) => kind === 'other');
  if (width > 1 && printed.length === width && sized(printed) > sized(columns)) return { columns: printed, assumed: partial };
  if (columns.some(({ kind }) => kind !== 'other' && kind !== 'percent')) return { columns, assumed: false };
  if (printed.length === width) return { columns: printed, assumed: partial || (width === 1 && printed[0].kind !== 'hundred') };
  if (width === 1) return { columns: printed.slice(0, 1), assumed: printed.length > 0 };
  if (width !== 2 || printed.length !== 1) return { columns, assumed: false };

  // Dos columnas y un solo tamaño: la proporción entre ellas dice cuál es la de 100.
  const grams = sizeIn(sizes[0], null);
  const [first, second] = [columnOf('por 100 ' + (/ml|mililitro/.test(printed[0].head) ? 'ml' : 'g')), { kind: 'portion' as const, head: 'por porcion' }];
  if (grams === 100) return { columns: [first, second], assumed: true };
  const shares = vital.flatMap(({ cells: [a = '', b = ''] }) => {
    const [x, y] = [amountsIn(a)[0]?.value, amountsIn(b)[0]?.value];
    return x && y ? [y / x] : [];
  });
  const share = shares.sort((x, y) => x - y)[Math.floor(shares.length / 2)];
  const is = (value: number) => grams !== null && Math.abs(value / (grams / 100) - 1) < 0.06;
  if (shares.length >= 3 && is(share)) return { columns: [first, second], assumed: false };
  if (shares.length >= 3 && is(1 / share)) return { columns: [second, first], assumed: false };
  return { columns, assumed: false };
}

/** null si no era una tabla nutrimental. */
export function readLabel(text: string): Label | null {
  const named = text.split('\n').flatMap((line) => {
    // A veces la escribe con una barra a cada lado.
    const [name, ...cells] = line.trim().replace(/^\|(.*?)\|?$/, '$1').split('|').map((part) => part.trim());
    return name && cells.length > 0 ? [{ name: normalize(name).replace(/^[^a-z0-9(]+/, ''), cells }] : [];
  });
  const head = named.find(({ name }) => /^columna/.test(name));
  // La tabla puede traer el suyo, uno por columna: vale el más completo.
  const sized = (cells: string[]) => cells.filter((cell) => sizeIn(cell, null) !== null).length;
  const isSize = ({ name }: TableRow) => /^(tamano (de |por )?(la )?)?(porcion|serving size)/.test(name) && !isPack(name);
  const size = named.filter(isSize).sort((a, b) => sized(b.cells) - sized(a.cells))[0];
  function packAbove(i: number): string {
    let at = i - 1;
    while (at > 0 && isUnit(named[at].name)) at -= 1;
    return named[at]?.name ?? '';
  }
  const table = named
    // La energía del envase y, si van aparte, sus kJ.
    .filter((row, i) => row !== head && !isSize(row) && !isPack(row.name) && !(isUnit(row.name) && isPack(packAbove(i))))
    .map(({ name, cells }) => {
      // «(1 696 kJ) | (509 kJ)»: los kJ en su propio renglón, sin nombre.
      const list = /^\(?\d[\d.,\s]*(kj|kcal)\)?$/.test(name) ? [name, ...cells] : [...cells];
      return { name: list.length > cells.length ? 'kj' : name, cells: isEnergy(name) ? joinEnergy(list) : list };
    });
  const isVital = (name: string) => isEnergy(name) || MATCHES.protein(name) || MATCHES.carbs(name) || MATCHES.fat(name);
  const vital = table.filter(({ name }) => isVital(name));
  // El tamaño, a veces uno por columna.
  const sizes = (size?.cells ?? []).filter((cell) => cell !== '');
  const { columns, assumed } = headsOf((head?.cells ?? []).filter((cell) => cell !== ''), sizes, vital);
  const numbers = columns.filter(({ kind }) => kind !== 'percent');
  const rows = table.map(({ name, cells }) => {
    const list = [...cells];
    while (list.length > columns.length && list.at(-1) === '') list.pop();
    return { name, cells: list, at: align(columns, list) };
  });
  type Row = (typeof rows)[number];

  const hundred = columns.find(({ kind }) => kind === 'hundred');
  const unit: Unit | null = hundred ? (/ml|mililitro/.test(hundred.head) ? 'ml' : 'g') : null;
  const mixed = columns.find(({ kind }) => kind === 'mixed');
  const portions = columns.filter(({ kind }) => kind === 'portion');
  const single = portions.filter((one) => !isWhole(one.head));
  const portion = single[0] ?? portions[0];
  // El tamaño puede venir en su renglón o en el encabezado, y junto a los 100 g.
  const printed = sizes.find((cell) => columnOf(cell).kind !== 'hundred') ?? sizes[0] ?? '';
  // Junto a una columna de 100, un «100 g» impreso es el de ella.
  const printedSize = sizeIn(printed, unit);
  const printedGrams = hundred && printedSize === 100 ? null : printedSize;
  const mixedGrams = mixed ? sizeIn(mixed.head, unit) : null;
  /** De cuántos gramos son los números de una columna; null si no lo dice. */
  const gramsOfColumn = (column: Column): number | null => {
    const own = sizeIn(column.head, unit);
    if (own !== null) return own;
    // El tamaño impreso es el de la porción: no el del envase, ni el de una columna entre varias.
    if (isWhole(column.head) ? !isPack(normalize(printed)) : single.length > 1 && !/porci|serving|racion/.test(column.head)) return null;
    return printedGrams ?? mixedGrams;
  };

  // Sin encabezado que se entienda se toma la primera, y la persona dice de cuánto es.
  const main = hundred ?? portion ?? columns.find(({ kind }) => kind === 'other') ?? mixed ?? null;
  const mainGrams = main === null ? null : main === hundred ? 100 : main === portion ? gramsOfColumn(portion) : null;
  /** Otra columna del mismo producto, para comparar. */
  const other = hundred ? portion : portions.find((one) => one !== portion && sizeIn(one.head, unit) !== null);
  const otherGrams = other ? gramsOfColumn(other) : null;

  const cellOf = (row: Row, column: Column | null): string => {
    if (column === null) return row.cells[0] ?? '';
    return (row.at ? row.at.get(column) : row.cells.filter((cell) => !isPercent(cell))[numbers.indexOf(column)]) ?? '';
  };
  const isSure = (row: Row, column: Column | null) =>
    column === null ? row.cells.filter((cell) => !isPercent(cell)).length <= 1 : row.at !== null;
  /** El renglón de un nutrimento en una columna. Con varios de hidratos, los disponibles. */
  const rowOf = (field: keyof typeof MATCHES, column: Column | null): Row | undefined => {
    const found = rows.filter((row) => MATCHES[field](row.name) && amountsIn(cellOf(row, column)).length > 0);
    return found.find(({ name }) => /dispon|\bnet/.test(name)) ?? found[0];
  };
  const read = (field: keyof typeof MATCHES, column: Column | null, wanted: 'g' | 'mg' = 'g') => {
    const row = rowOf(field, column);
    const cell = row ? cellOf(row, column) : '';
    return { value: row ? gramsOf(row.name, cell, wanted) : null, sure: !row || isSure(row, column), milli: /\d\s*mg\b/i.test(cell) };
  };
  const readColumn = (column: Column | null) => {
    // Las kcal y los kJ pueden venir en renglones aparte.
    const found = rows
      .filter(({ name }) => isEnergy(name))
      .map((row) => ({ ...energyIn(row.name, cellOf(row, column)), sure: isSure(row, column) }));
    const kcal = found.find((one) => one.kcal !== null);
    const kj = found.find((one) => one.kj !== null);
    return {
      kj: kj?.kj ?? null,
      kcal: { value: kcal?.kcal ?? null, sure: (kcal ?? kj)?.sure ?? true, milli: false },
      protein: read('protein', column),
      carbs: read('carbs', column),
      fat: read('fat', column),
    };
  };

  const first = readColumn(main);
  if (!first.kcal.sure) {
    // Varias energías y no se sabe cuál es: si los gramos cuadran con una sola, esa.
    const [p, c, f] = [first.protein.value, first.carbs.value, first.fat.value];
    const found = rows.filter(({ name }) => isEnergy(name)).flatMap((row) => row.cells.map((cell) => energyIn(row.name, cell)));
    const fits = found.filter(({ kcal }) => kcal !== null && p !== null && c !== null && f !== null && Math.abs(4 * p + 4 * c + 9 * f - kcal) <= Math.max(3, 0.06 * kcal));
    if (fits.length === 1) [first.kcal, first.kj] = [{ value: fits[0].kcal, sure: true, milli: false }, fits[0].kj];
  }
  const second = other && readColumn(other);
  const scale = mainGrams && otherGrams ? mainGrams / otherGrams : null;
  // Los números del producto ya preparado no son los suyos; y con dos encabezados iguales y números distintos, uno está mal.
  const repeated = columns.some((one, i) => one.kind !== 'other' && columns.slice(0, i).some(
    (two) => two.head === one.head && rows.some(({ name, at }) => isVital(name) && at?.get(one) !== at?.get(two)),
  ));
  // Si la mitad de los renglones no empata con el encabezado, el que está mal es el encabezado.
  const lost = 2 * rows.filter((row) => isVital(row.name) && !isSure(row, main)).length;
  const unclear = repeated || (lost > 0 && lost >= vital.length) || (main !== null && main === mixed);
  const doubts = new Set<LabelDoubt>(unclear ? FIELDS : []);
  if (assumed && mainGrams !== null) doubts.add('serving');
  const values = {} as Label['values'];
  for (const field of FIELDS) {
    const seen = first[field].value ?? (field === 'kcal' && first.kj !== null ? first.kj / KJ_PER_KCAL : null);
    const twin = second && second[field].sure ? second[field].value : null;
    // Cero es cero, sea de cuánto sea la columna.
    values[field] = seen ?? (twin === 0 ? 0 : twin !== null && scale ? twin * scale : null);
    if (seen !== null && !first[field].sure) doubts.add(field);
    // Vienen en gramos: en miligramos, es el número de otro renglón.
    if (field !== 'kcal' && seen !== null && seen > 0 && first[field].milli) doubts.add(field);
    // La misma cifra en las dos columnas, salvo por lo que se redondeó.
    if (seen !== null && twin !== null && scale) {
      const slack = Math.max(step(twin) + step(seen) / scale, 0.08 * twin) + (field === 'kcal' ? 2 : 0.1);
      if (Math.abs(seen / scale - twin) > slack) doubts.add(field);
    }
  }
  const { value: seenKcal } = first.kcal;
  if (seenKcal !== null && first.kj !== null && Math.abs(seenKcal * KJ_PER_KCAL - first.kj) > Math.max(8, 0.05 * first.kj)) {
    doubts.add('kcal');
  }
  if (FIELDS.every((field) => values[field] === null)) return null;

  const { kcal, protein, carbs, fat } = values;
  // Una parte no puede ser más que su total: señal de que los renglones se recorrieron.
  const [part, sweet] = [read('saturated', main).value, read('sugar', main).value];
  if (part !== null && fat !== null && part > fat + 0.5) doubts.add('fat');
  if (sweet !== null && carbs !== null && sweet > carbs + 0.5) doubts.add('carbs');
  // Si ya se sabe cuál está mal, no se culpa a los demás.
  if (FIELDS.every((field) => !doubts.has(field)) && cannotBe({ kcal, protein, carbs, fat }, mainGrams)) FIELDS.forEach((field) => doubts.add(field));

  const micronutrients: Record<string, number> = {};
  /** No se enseñan en el formulario: lo que no se sabe o no cabe en lo que pesa, no se guarda. */
  const keep = (key: string, { value, sure }: { value: number | null; sure: boolean }, most: number) => {
    if (value !== null && sure && value <= most * (mainGrams ?? 100)) micronutrients[key] = round(value);
  };
  const salt = read('salt', main);
  const sodium = read('sodium', main, 'mg');
  keep('fiber_g', read('fiber', main), 1);
  keep('sugar_g', read('sugar', main), 1);
  keep('saturated_fat_g', read('saturated', main), 1);
  // La sal pura trae 393 mg de sodio por gramo.
  keep('sodium_mg', sodium.value === null && salt.value !== null ? { ...salt, value: (salt.value / SALT_PER_SODIUM) * 1000 } : sodium, 400);

  const offered = hundred ? (printedGrams ?? (portion ? gramsOfColumn(portion) : null) ?? mixedGrams) : null;
  /** De donde salió el tamaño, por si está en mililitros. */
  const source = portion && sizeIn(portion.head, unit) !== null ? portion.head : normalize(printed);
  return {
    serving_g: mainGrams,
    liquid: unit === 'ml' || (!hundred && /\d\s*m(l|ililitros)\b/.test(source) && !/\d\s*g\b/.test(source)),
    values: {
      kcal: kcal === null ? null : round(kcal, 1),
      protein: protein === null ? null : round(protein),
      carbs: carbs === null ? null : round(carbs),
      fat: fat === null ? null : round(fat),
    },
    micronutrients,
    portions:
      offered !== null && offered !== 100
        ? [{ label: portionName(printedGrams === null ? (portion ?? mixed)?.head ?? '' : printed, printedGrams === null && isWhole(portion?.head ?? '')), grams: offered }]
        : [],
    doubts: [...FIELDS, 'serving' as const].filter((field) => doubts.has(field)),
  };
}
