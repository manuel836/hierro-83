/**
 * Foto de una tabla nutrimental → valores del alimento. El modelo solo copia lo impreso; la app
 * decide qué columna es la de 100 g y qué renglón es cada cosa, y comprueba que cuadre: kcal contra
 * kJ, una columna contra la otra y las calorías contra los gramos (NOM-051). Puro.
 */
import { energyMismatch, tooHeavy } from '../foods/energy';
import { normalize, type FoodPortionDef } from '../foods/search';

export const LABEL_PROMPT = `Copias la tabla nutrimental de la foto de un producto, renglón por renglón, sin calcular ni convertir nada.

Primer renglón, lo que diga del tamaño de la porción, tal cual está impreso:
porción | 3 galletas (30 g)

Segundo renglón, los encabezados de las columnas de números, en su orden, sin el de los nombres:
columnas | por 100 g | por porción

Después, un renglón por cada renglón de la tabla, con todas sus columnas:
Contenido energético | 510 kcal (2134 kJ) | 153 kcal (640 kJ)
Proteínas | 6.0 g | 1.8 g

- Copia cada nombre y cada número exactamente como está impreso, con sus decimales y su unidad.
- A veces no es una tabla sino texto corrido: ponlo igual, un renglón por cada nutrimento, y en «columnas» de cuánto es cada número.
- Si una columna es de porcentajes, su encabezado es %.
- Si no dice el tamaño de la porción o un número no se alcanza a leer, escribe ? en su lugar. No lo inventes.
- No copies vitaminas ni minerales, salvo el sodio.
- Si la foto no trae una tabla nutrimental, escribe: nada`;

export const LABEL_ASK = 'Copia esta tabla nutrimental.';

export type LabelField = 'kcal' | 'protein' | 'carbs' | 'fat';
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
  doubts: LabelField[];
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
const EXTRAS = /(\bcon\b|\bwith\b|\bmas\b|\by\b|\band\b|\+)(?=.*(leche|milk|agua|water)).*$/;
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
  const lists = columns[0]?.kind === 'other' ? [columns, columns.slice(1)] : [columns];
  const layouts = lists.flatMap((list) => [list, list.filter(({ kind }) => kind !== 'percent')]);
  for (const values of [cells, cells.filter((cell) => !isPercent(cell))]) {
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
function joinEnergy(cells: string[], columns: number): string[] {
  if (cells.length !== 2 * columns) return cells;
  const pairs = Array.from({ length: columns }, (_, i) => cells.slice(2 * i, 2 * i + 2));
  const same = pairs.every(([a, b]) => {
    const [one, two] = [amountsIn(a)[0], amountsIn(b)[0]];
    if (!one || !two) return false;
    if (one.unit !== '' || two.unit !== '') return [one.unit, two.unit].sort().join() === 'kcal,kj';
    const ratio = Math.max(one.value, two.value) / Math.min(one.value, two.value);
    return Math.abs(ratio - KJ_PER_KCAL) < 0.4;
  });
  return same ? pairs.map((pair) => pair.join(' / ')) : cells;
}

/** null si no era una tabla nutrimental. */
export function readLabel(text: string): Label | null {
  const named = text.split('\n').flatMap((line) => {
    // A veces la escribe con una barra a cada lado.
    const [name, ...cells] = line.trim().replace(/^\|(.*?)\|?$/, '$1').split('|').map((part) => part.trim());
    return name && cells.length > 0 ? [{ name: normalize(name).replace(/^[^a-z0-9(]+/, ''), cells }] : [];
  });
  const head = named.find(({ name }) => /^columna/.test(name));
  const size = named.find(({ name }) => /^(tamano (de |por )?(la )?)?(porcion|serving size)/.test(name) && !isPack(name));
  const columns = (head?.cells ?? []).filter((cell) => cell !== '').map(columnOf).filter(({ kind }) => kind !== 'title');
  const numbers = columns.filter(({ kind }) => kind !== 'percent');

  const rows = named
    // La energía del envase y, si van aparte, sus kJ.
    .filter((row, i) => row !== head && row !== size && !isPack(row.name) && !(isUnit(row.name) && isPack(packAbove(i))))
    .map(({ name, cells }) => {
      const list = [...cells];
      while (list.length > columns.length && list.at(-1) === '') list.pop();
      const joined = isEnergy(name) ? joinEnergy(list, numbers.length || 1) : list;
      return { name, cells: joined, at: align(columns, joined) };
    });
  type Row = (typeof rows)[number];
  function packAbove(i: number): string {
    let at = i - 1;
    while (at > 0 && isUnit(named[at].name)) at -= 1;
    return named[at]?.name ?? '';
  }

  const hundred = columns.find(({ kind }) => kind === 'hundred');
  const unit: Unit | null = hundred ? (/ml|mililitro/.test(hundred.head) ? 'ml' : 'g') : null;
  const mixed = columns.find(({ kind }) => kind === 'mixed');
  const portions = columns.filter(({ kind }) => kind === 'portion');
  const single = portions.filter((one) => !isWhole(one.head));
  const portion = single[0] ?? portions[0];
  // El tamaño puede venir en su renglón o en el encabezado, y junto a los 100 g.
  const printed = size?.cells.find((cell) => columnOf(cell).kind !== 'hundred') ?? size?.cells[0] ?? '';
  const printedGrams = sizeIn(printed, unit);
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
    return { value: row ? gramsOf(row.name, cellOf(row, column), wanted) : null, sure: !row || isSure(row, column) };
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
      kcal: { value: kcal?.kcal ?? null, sure: (kcal ?? kj)?.sure ?? true },
      protein: read('protein', column),
      carbs: read('carbs', column),
      fat: read('fat', column),
    };
  };

  const first = readColumn(main);
  const second = other && readColumn(other);
  const scale = mainGrams && otherGrams ? mainGrams / otherGrams : null;
  // Los números del producto ya preparado no son los suyos; y con dos encabezados iguales, uno está mal.
  const repeated = new Set(columns.map((column) => column.head)).size < columns.length;
  // Si la mitad de los renglones no empata con el encabezado, el que está mal es el encabezado.
  const vital = rows.filter(({ name }) => isEnergy(name) || MATCHES.protein(name) || MATCHES.carbs(name) || MATCHES.fat(name));
  const lost = 2 * vital.filter((row) => !isSure(row, main)).length;
  const unclear = repeated || (lost > 0 && lost >= vital.length) || (main !== null && main === mixed);
  const doubts = new Set<LabelField>(unclear ? FIELDS : []);
  const values = {} as Label['values'];
  for (const field of FIELDS) {
    const seen = first[field].value ?? (field === 'kcal' && first.kj !== null ? first.kj / KJ_PER_KCAL : null);
    const twin = second && second[field].sure ? second[field].value : null;
    values[field] = seen ?? (twin !== null && scale ? twin * scale : null);
    if (seen !== null && !first[field].sure) doubts.add(field);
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
  if (kcal !== null && protein !== null && carbs !== null && fat !== null) {
    const wrong = energyMismatch({ kcal, protein, carbs, fat }) !== null || (mainGrams !== null && tooHeavy({ protein, carbs, fat }, mainGrams));
    // Si ya se sabe cuál está mal, no se culpa a los demás.
    if (wrong && doubts.size === 0) FIELDS.forEach((field) => doubts.add(field));
  }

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
  const sized = portion && sizeIn(portion.head, unit) !== null ? portion.head : normalize(printed);
  return {
    serving_g: mainGrams,
    liquid: unit === 'ml' || (!hundred && /\d\s*m(l|ililitros)\b/.test(sized) && !/\d\s*g\b/.test(sized)),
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
    doubts: FIELDS.filter((field) => doubts.has(field)),
  };
}
