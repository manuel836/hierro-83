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

Segundo renglón, los encabezados de las columnas de números, en su orden:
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
    // «Menos de 0.5 g» es, para fines prácticos, nada.
    return Number.isFinite(value) ? [{ value: less && value <= 1 ? 0 : value, unit: unitOf(unit) }] : [];
  });
}

/** `mixed`: con leche o ya preparado; sus números no son los del producto. */
type Kind = 'hundred' | 'portion' | 'mixed' | 'percent' | 'other';
interface Column {
  at: number;
  kind: Kind;
  head: string;
}

/**
 * Los gramos de una porción: «1 taza (240 ml)», «30 g (3 galletas)», «2/3 cup (55g)». Si dice los dos,
 * «15.4 ml (14 g)», los de la unidad en que viene la tabla.
 */
function gramsIn(text: string, liquid = false): number | null {
  const found = amountsIn(text).filter(({ unit, value }) => (unit === 'g' || unit === 'ml') && value > 0 && value <= MAX_GRAMS);
  return (found.find(({ unit }) => unit === (liquid ? 'ml' : 'g')) ?? found[0])?.value ?? null;
}

function columnOf(cell: string, at: number): Column {
  const head = normalize(cell);
  const kindOf = (): Kind => {
    if (/%|\bvnr\b|\bidr\b|\bdv\b|daily value|valor(es)? nutri/.test(head)) return 'percent';
    if (/\bcon\b|\bwith\b|leche|milk|prepara/.test(head)) return 'mixed';
    if (/\b100\s*(g|gr|gramos|ml|mililitros)\b/.test(head)) return 'hundred';
    return /porci|serving|racion|taza|pieza|rebanad/.test(head) || isPack(head) || gramsIn(head) !== null ? 'portion' : 'other';
  };
  return { at, head, kind: kindOf() };
}

const isEnergy = (name: string) => /energ|calor|kcal|\bkj\b|joule/.test(name) && !/grasa|fat/.test(name);
/** «kJ» solo: sigue al renglón de arriba. */
const isUnit = (name: string) => /^\W*(kcal|kj|kilocal\w*|kilojoul\w*)\W*(\(?(kcal|kj)\)?)?\W*$/.test(name);
/** Lo del envase completo lleva su propio renglón, y no es ninguna de las columnas. */
const isPack = (text: string) => /envase|paquete|empaque|bolsa|\blata\b|botella|contenido total|container|package/.test(text);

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
  return unit === wanted ? one.value : wanted === 'mg' ? one.value * 1000 : one.value / 1000;
}

const round = (value: number, decimals = 2) => Math.round(value * 10 ** decimals) / 10 ** decimals;

/** «3 galletas (30 g)» → «3 galletas»; «30 g» → «1 porción». */
function portionName(text: string, pack: boolean): string {
  const rest = text
    .replace(new RegExp(`\\(?\\s*(?:aprox\\w*\\.?\\s*)?\\d[\\d.,]*\\s*(?:${UNITS})(?![a-záéíóú])\\s*(?:aprox\\w*\\.?)?\\s*\\)?`, 'gi'), ' ')
    .replace(/^[\s(:,;/-]+|[\s):,;/-]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const named = /^\d/.test(rest) && /[a-záéíóú]{3}/i.test(rest) && !/porci|serving/i.test(rest);
  return named ? Array.from(rest).slice(0, 60).join('') : pack ? '1 envase' : '1 porción';
}

/** Redondear a un decimal, o a enteros, mueve la cifra hasta la mitad de ese escalón. */
const step = (value: number) => (Number.isInteger(value) ? 0.5 : 0.05);

/** null si no era una tabla nutrimental. */
export function readLabel(text: string): Label | null {
  const rows = text
    .split('\n')
    .map((line) => line.split('|').map((part) => part.trim()))
    .filter((parts) => parts.length >= 2 && parts[0]);
  const named = rows.map(([name, ...cells]) => ({ name: normalize(name), cells }));
  const head = named.find(({ name }) => /^columna/.test(name));
  const size = named.find(({ name }) => /^(tamano (de |por )?(la )?)?(porcion|serving size)/.test(name) && !isPack(name));
  // La energía del envase y, si van aparte, sus kJ.
  const table = named.filter((row, i) => row !== head && row !== size && !isPack(row.name) && !(isUnit(row.name) && isPack(packAbove(i))));
  function packAbove(i: number): string {
    let at = i - 1;
    while (at > 0 && isUnit(named[at].name)) at -= 1;
    return named[at]?.name ?? '';
  }

  const columns = (head?.cells ?? []).map(columnOf);
  const hundred = columns.find(({ kind }) => kind === 'hundred');
  const liquid = /ml|mililitro/.test(hundred?.head ?? '');
  const portions = columns.filter(({ kind }) => kind === 'portion');
  const portion = portions.find((one) => !isPack(one.head)) ?? portions[0];
  // El tamaño puede venir en su renglón o en el encabezado, y junto a los 100 g.
  const printed = size?.cells.find((cell) => columnOf(cell, 0).kind !== 'hundred') ?? size?.cells[0] ?? '';
  const mixed = columns.find(({ kind }) => kind === 'mixed');
  const portionGrams = gramsIn(portion?.head ?? '', liquid) ?? gramsIn(printed, liquid) ?? gramsIn(mixed?.head ?? '', liquid);
  // Sin encabezado que se entienda se toma la primera columna, y la persona dice de cuánto es.
  const main: Column = hundred ?? portion ?? { at: 0, kind: 'other', head: '' };
  const mainGrams = main === hundred ? 100 : main === portion ? portionGrams : null;
  /** Otra columna del mismo producto, para comparar. */
  const other = main === hundred ? portion : portions.find((one) => one !== portion && gramsIn(one.head) !== null);
  const otherGrams = other && (other === portion ? portionGrams : gramsIn(other.head));

  const cellsOf = (test: (name: string) => boolean) => table.filter(({ name }) => test(name));
  const energy = cellsOf(isEnergy);
  /** Un nutrimento en una columna. Con varios renglones de hidratos, los disponibles. */
  const read = (field: keyof typeof MATCHES, { at }: { at: number }, unit: 'g' | 'mg' = 'g'): number | null => {
    const found = cellsOf(MATCHES[field]).filter(({ cells }) => amountsIn(cells[at] ?? '').length > 0);
    const row = found.find(({ name }) => /dispon|\bnet/.test(name)) ?? found[0];
    return row ? gramsOf(row.name, row.cells[at] ?? '', unit) : null;
  };
  const column = (one: { at: number }) => {
    // Las kcal y los kJ pueden venir en renglones aparte.
    const found = energy.map(({ name, cells }) => energyIn(name, cells[one.at] ?? ''));
    return {
      kcal: found.find(({ kcal }) => kcal !== null)?.kcal ?? null,
      kj: found.find(({ kj }) => kj !== null)?.kj ?? null,
      protein: read('protein', one), carbs: read('carbs', one), fat: read('fat', one),
    };
  };

  const first = column(main);
  const second = other && column(other);
  const scale = mainGrams && otherGrams ? mainGrams / otherGrams : null;
  const doubts = new Set<LabelField>();
  const values = {} as Label['values'];
  for (const field of FIELDS) {
    const seen = first[field] ?? (field === 'kcal' && first.kj !== null ? first.kj / KJ_PER_KCAL : null);
    const twin = second?.[field] ?? null;
    values[field] = seen ?? (twin !== null && scale ? twin * scale : null);
    // La misma cifra en las dos columnas, salvo por lo que se redondeó.
    if (seen !== null && twin !== null && scale) {
      const slack = Math.max(step(twin) + step(seen) / scale, 0.08 * twin) + (field === 'kcal' ? 2 : 0.1);
      if (Math.abs(seen / scale - twin) > slack) doubts.add(field);
    }
  }
  if (first.kcal !== null && first.kj !== null && Math.abs(first.kcal * KJ_PER_KCAL - first.kj) > Math.max(8, 0.05 * first.kj)) {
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
  const salt = read('salt', main);
  const extras: [string, number | null][] = [
    ['fiber_g', read('fiber', main)],
    ['sugar_g', read('sugar', main)],
    ['saturated_fat_g', read('saturated', main)],
    ['sodium_mg', read('sodium', main, 'mg') ?? (salt === null ? null : (salt / SALT_PER_SODIUM) * 1000)],
  ];
  for (const [key, value] of extras) if (value !== null) micronutrients[key] = round(value);

  return {
    serving_g: mainGrams,
    liquid: liquid || (main !== hundred && /\d\s*m(l|ililitros)\b/.test(normalize(portion?.head || printed)) && !/\d\s*g\b/.test(normalize(portion?.head || printed))),
    values: {
      kcal: kcal === null ? null : round(kcal, 1),
      protein: protein === null ? null : round(protein),
      carbs: carbs === null ? null : round(carbs),
      fat: fat === null ? null : round(fat),
    },
    micronutrients,
    portions:
      portionGrams && main === hundred && portionGrams !== 100
        ? [{ label: portionName(gramsIn(printed) === null ? (portion?.head ?? '') : printed, isPack(portion?.head ?? '')), grams: portionGrams }]
        : [],
    doubts: FIELDS.filter((field) => doubts.has(field)),
  };
}
