/** Números y cantidades como se escriben en México. Puro. */

/** 1204469 → «1,204,469»; 82.5 → «82.5». Redondea a `decimals`. */
export function num(value: number, decimals = 2): string {
  return value.toLocaleString('es-MX', { maximumFractionDigits: decimals });
}

/** «P 24.9 g · C 34.7 g · G 18.2 g»; una cifra nunca se separa de su letra. */
export function macros(
  m: { proteinG: number; carbsG: number; fatG: number },
  decimals = 1,
): string {
  return [`P ${num(m.proteinG, decimals)} g`, `C ${num(m.carbsG, decimals)} g`, `G ${num(m.fatG, decimals)} g`]
    .map((part) => part.replaceAll(' ', '\u00a0'))
    .join(' · ');
}

/** count(1, 'serie', 'series') → «1 serie». */
export function count(n: number, one: string, many: string): string {
  return `${num(n)} ${n === 1 ? one : many}`;
}

/**
 * Número escrito a mano: «12.50», «12,50» o «1,250». La coma es de miles solo si
 * separa de tres en tres. NaN si no es un número.
 */
export function parseNumber(text: string): number {
  const clean = text.trim();
  if (clean === '') return NaN;
  const thousands = /^[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(clean);
  return Number(thousands ? clean.replaceAll(',', '') : clean.replace(',', '.'));
}
